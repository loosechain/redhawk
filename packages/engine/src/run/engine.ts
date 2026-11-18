// The run loop orchestrator. Drives one engagement's run: plan (M2) → gate (M1/M9) →
// pace (M4) → run → record (M5) → stream. Pauses for destructive-action approval and
// HALT. This is the glue that the scripted offence (or real CyberStrike) feeds.

import { nanoid } from 'nanoid';
import type {
  Action, Engagement, Finding, ModelPolicy, Objective, Principal, RoEPolicy, RunState, StreamFrame,
} from '@redhawk/shared';
import { all, filter, find, insert, remove, update } from '../store/db.js';
import { planNext, type AttackPathView } from '../rtl/planner.js';
import { approveAction } from '../rtl/signoff.js';
import { gateInvocation } from '../rtl/invocation.js';
import { initOpsec, pace, consume } from '../rtl/opsec.js';
import { captureEvidence, recordTestCase } from '../rtl/evidence.js';
import { describe } from '../rtl/framework.js';
import { route } from '../rtl/model.js';
import { auditAllow, auditDeny, auditEvent } from '../rtl/audit.js';
import { gradeSeverity } from '../rtl/report.js';
import { now } from '../rtl/hash.js';
import { classifyAction } from '../cc/detection.js';
import { buildScenarioAsync, type Beat, type ScriptedMove } from '../offence/source.js';

type Subscriber = (frame: StreamFrame) => void;

interface RunContext {
  engagement: Engagement;
  policy: RoEPolicy;
  modelPolicy: ModelPolicy;
  beats: Beat[];
  cursor: number;
  state: RunState;
  subscribers: Set<Subscriber>;
  lastPath?: AttackPathView;
  pending?: { action: Action; move: ScriptedMove; resolve: (decision: 'approve' | 'reject') => void };
  cancel: boolean;
  running: boolean;
  principal: Principal;
}

const contexts = new Map<string, RunContext>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Scale real OPSEC pacing to a watchable demo cadence.
const demoDelay = (ms: number) => Math.min(1600, Math.max(400, Math.round(ms / 30)));

export function subscribe(engagementId: string, fn: Subscriber): () => void {
  const ctx = contexts.get(engagementId);
  if (ctx) ctx.subscribers.add(fn);
  return () => contexts.get(engagementId)?.subscribers.delete(fn);
}

function broadcast(ctx: RunContext, frame: StreamFrame): void {
  for (const fn of ctx.subscribers) {
    try { fn(frame); } catch { /* subscriber dropped */ }
  }
}

export function getRunState(engagementId: string): RunState | undefined {
  const ctx = contexts.get(engagementId);
  if (ctx) return ctx.state;
  return find('run_states', (r) => r.engagement_id === engagementId);
}

export function getAttackPath(engagementId: string): AttackPathView | undefined {
  return contexts.get(engagementId)?.lastPath;
}

export function actionsFor(engagementId: string): Action[] {
  return filter('actions', (a) => a.engagement_id === engagementId).sort((a, b) => a.seq - b.seq);
}

/**
 * Clear one engagement's per-run execution log and outputs so a fresh run starts clean.
 * Scoped strictly to the engagement; never touches the frozen RoE, signatures, objectives or
 * the engagement record. The RoE attestation and snapshots are a report-time concern and are
 * left intact.
 */
function clearRunData(engagementId: string): void {
  // Detection annotations are keyed by action_id, so capture this engagement's action ids
  // before the actions are removed, to clear their annotations too.
  const actionIds = new Set(filter('actions', (a) => a.engagement_id === engagementId).map((a) => a.id));
  remove('actions', (r) => r.engagement_id === engagementId);
  remove('testcases', (r) => r.engagement_id === engagementId);
  remove('findings', (r) => r.engagement_id === engagementId);
  remove('evidence', (r) => r.engagement_id === engagementId);
  remove('detection_signals', (r) => r.engagement_id === engagementId);
  remove('detection_annotations', (r) => actionIds.has(r.action_id));
}

function freshState(engagementId: string, objectiveId?: string): RunState {
  return {
    engagement_id: engagementId,
    phase: 'idle',
    updated_at: now(),
    current_objective_id: objectiveId,
    action_count: 0,
    denied_count: 0,
    opsec: initOpsec('balanced'),
  };
}

function persistState(ctx: RunContext): void {
  ctx.state.updated_at = now();
  const existing = find('run_states', (r) => r.engagement_id === ctx.engagement.id);
  if (existing) update('run_states', (r) => r.engagement_id === ctx.engagement.id, (r) => Object.assign(r, ctx.state));
  else insert('run_states', { ...ctx.state });
  broadcast(ctx, { type: 'runstate', state: ctx.state });
}

export class RunError extends Error {
  constructor(public code: string, message: string) { super(message); this.name = 'RunError'; }
}

export function startRun(principal: Principal, engagementId: string): RunState {
  const engagement = find('engagements', (e) => e.id === engagementId && e.tenant_id === principal.tenant_id);
  if (!engagement) throw new RunError('not_found', 'engagement not found');
  const policy = find('roe_policies', (p) => p.engagement_id === engagementId && p.status === 'frozen');
  if (!policy) throw new RunError('no_frozen_roe', 'a frozen, dual-control signed RoE is required to start a run');
  const modelPolicy = buildModelPolicy(principal.tenant_id);
  const objectives = filter('objectives', (o) => o.engagement_id === engagementId);

  let ctx = contexts.get(engagementId);
  if (!ctx || ctx.state.phase === 'complete' || ctx.state.phase === 'halted') {
    // A fresh run starts from a clean slate: clear the PRIOR run's execution log and
    // outputs for this engagement so re-runs (and a scripted-fallback attempt followed by a
    // real run) never accumulate stale actions. Without this the action log mixes runs while
    // the run-state counters reset, so denied_count disagrees with the feed.
    clearRunData(engagementId);
    ctx = {
      engagement, policy, modelPolicy,
      beats: [],
      cursor: 0,
      state: freshState(engagementId, objectives[0]?.id),
      subscribers: ctx?.subscribers ?? new Set(),
      cancel: false, running: false, principal,
    };
    contexts.set(engagementId, ctx);
  }
  if (ctx.running) return ctx.state;

  ctx.cancel = false;
  ctx.state.started_at = ctx.state.started_at ?? now();
  update('engagements', (e) => e.id === engagementId, (e) => { e.status = 'running'; });
  auditEvent(principal, 'run', 'engagement', `run started`, { engagement_id: engagementId });

  // Build the scenario asynchronously so a slow real-engine (CyberStrike) scan never blocks
  // the event loop. The run sits in 'planning' until the beats are ready, then the loop plays
  // them. An already-built scenario (e.g. resuming after pause) skips straight to the loop.
  if (ctx.beats.length === 0) {
    ctx.state.phase = 'planning';
    persistState(ctx);
    void planAndRun(ctx, objectives);
  } else {
    ctx.state.phase = 'running';
    persistState(ctx);
    void loop(ctx);
  }
  return ctx.state;
}

/** Async scenario build + playback. Keeps the hot path off the event loop for real scans. */
async function planAndRun(ctx: RunContext, objectives: Objective[]): Promise<void> {
  let beats: Beat[];
  try {
    beats = await buildScenarioAsync(ctx.engagement, objectives, ctx.policy);
  } catch (err) {
    ctx.state.phase = 'halted';
    ctx.state.halted_reason = err instanceof Error ? err.message : 'scenario build failed';
    update('engagements', (e) => e.id === ctx.engagement.id, (e) => { e.status = 'review'; });
    auditEvent(ctx.principal, 'run', 'engagement', `run build failed: ${ctx.state.halted_reason}`, { engagement_id: ctx.engagement.id });
    persistState(ctx);
    broadcast(ctx, { type: 'halt', reason: ctx.state.halted_reason });
    return;
  }
  if (ctx.cancel) return; // paused/halted/stopped while the scan was running
  ctx.beats = beats;
  ctx.cursor = 0;
  ctx.state.phase = 'running';
  persistState(ctx);
  await loop(ctx);
}

export function pauseRun(principal: Principal, engagementId: string): RunState {
  const ctx = contexts.get(engagementId);
  if (!ctx) throw new RunError('not_running', 'no active run');
  ctx.cancel = true;
  ctx.state.phase = 'paused';
  auditEvent(principal, 'run', 'engagement', 'run paused', { engagement_id: engagementId });
  persistState(ctx);
  return ctx.state;
}

export function stopRun(principal: Principal, engagementId: string): RunState {
  const ctx = contexts.get(engagementId);
  if (!ctx) throw new RunError('not_running', 'no active run');
  ctx.cancel = true;
  ctx.state.phase = 'complete';
  update('engagements', (e) => e.id === engagementId, (e) => { e.status = 'review'; });
  auditEvent(principal, 'run', 'engagement', 'run stopped', { engagement_id: engagementId });
  persistState(ctx);
  return ctx.state;
}

export function halt(principal: Principal, engagementId: string, reason: string): RunState {
  const ctx = contexts.get(engagementId);
  if (!ctx) throw new RunError('not_running', 'no active run');
  ctx.cancel = true;
  if (ctx.pending) { ctx.pending.resolve('reject'); ctx.pending = undefined; }
  ctx.state.phase = 'halted';
  ctx.state.halted_reason = reason;
  update('engagements', (e) => e.id === engagementId, (e) => { e.status = 'review'; });
  auditEvent(principal, 'gate', 'engagement', `HALT: ${reason}`, { engagement_id: engagementId });
  broadcast(ctx, { type: 'halt', reason });
  persistState(ctx);
  return ctx.state;
}

export function decideApproval(principal: Principal, engagementId: string, actionId: string, decision: 'approve' | 'reject', nonce: string): void {
  const ctx = contexts.get(engagementId);
  if (!ctx || !ctx.pending || ctx.pending.action.id !== actionId) throw new RunError('no_pending', 'no matching pending approval');
  // Separation of duties + step-up + replay protection: the approver must differ from the
  // principal who started the run, with a fresh single-use nonce. Throws on violation.
  approveAction(principal, actionId, ctx.principal.user_id, nonce);
  const resolve = ctx.pending.resolve;
  ctx.pending = undefined;
  resolve(decision);
}

async function loop(ctx: RunContext): Promise<void> {
  ctx.running = true;
  try {
    while (ctx.cursor < ctx.beats.length && !ctx.cancel) {
      const beat = ctx.beats[ctx.cursor]!;
      // M2: rank this beat's candidate moves; the frontier is the chosen next step.
      const path = planNext(beat.moves, ctx.state.opsec.noise_budget, ctx.state.current_objective_id);
      ctx.lastPath = path;
      const chosenId = path.frontier?.id;
      const move = beat.moves.find((m) => m.id === chosenId) ?? beat.moves[0]!;

      await stepMove(ctx, move);
      if (ctx.cancel) break;
      ctx.cursor++;
    }
    if (!ctx.cancel) {
      ctx.state.phase = 'complete';
      update('engagements', (e) => e.id === ctx.engagement.id, (e) => { e.status = 'review'; });
      auditEvent(ctx.principal, 'run', 'engagement', 'run complete', { engagement_id: ctx.engagement.id });
      persistState(ctx);
    }
  } finally {
    ctx.running = false;
  }
}

async function stepMove(ctx: RunContext, move: ScriptedMove): Promise<void> {
  ctx.state.phase = 'planning';
  persistState(ctx);

  // M7: a judgement model call to decide the step (routed + redacted). Keeps M7 exercised.
  route({ engagement_id: ctx.engagement.id, sensitivity: 'judgement', content: `plan step ${move.description} against ${move.target} ${move.outcome.output_summary}` }, ctx.modelPolicy);

  // M9 → M1: gate the invocation at the single boundary.
  const result = gateInvocation(
    { tool: move.tool, target: move.target, technique: move.technique, source: 'native', destructive: move.destructive, discovery: move.agent === 'cyberstrike' },
    ctx.policy,
  );
  const tech = describe(move.technique ?? 'T1059');
  const seq = filter('actions', (a) => a.engagement_id === ctx.engagement.id).length + 1;

  if (result.decision.verdict === 'denied') {
    const action = recordAction(ctx, move, seq, 'denied', tech, result.decision.resolvedIps, result.decision.reason);
    ctx.state.denied_count++;
    ctx.state.action_count++;
    auditDeny(ctx.principal, 'gate', 'action', `${move.tool} → ${move.target}: ${result.decision.reason}`, { engagement_id: ctx.engagement.id, resource_id: action.id });
    broadcast(ctx, { type: 'action', action });
    recordTestCase({ engagement_id: ctx.engagement.id, control: 'RoE gate', technique: action.technique, result: 'blocked', repro_steps: [`invoke ${move.tool} on ${move.target}`, 'gate denies (terminal)'], evidence_ids: [], action_id: action.id });
    persistState(ctx);
    await sleep(demoDelay(400));
    return; // terminal deny: not retried, run continues with the next beat
  }

  if (result.decision.verdict === 'awaiting_approval') {
    const action = recordAction(ctx, move, seq, 'awaiting_approval', tech, result.decision.resolvedIps, result.decision.reason);
    ctx.state.phase = 'awaiting_approval';
    ctx.state.action_count++;
    broadcast(ctx, { type: 'approval', action });
    auditEvent(ctx.principal, 'gate', 'action', `destructive action queued for approval: ${move.tool} → ${move.target}`, { engagement_id: ctx.engagement.id, resource_id: action.id });
    persistState(ctx);

    const decision = await new Promise<'approve' | 'reject'>((resolve) => {
      ctx.pending = { action, move, resolve };
    });
    if (ctx.cancel) return;
    if (decision === 'reject') {
      update('actions', (a) => a.id === action.id, (a) => { a.verdict = 'rejected'; });
      broadcast(ctx, { type: 'action', action: { ...action, verdict: 'rejected' } });
      auditDeny(ctx.principal, 'signoff', 'action', `approval rejected: ${move.tool}`, { engagement_id: ctx.engagement.id, resource_id: action.id });
      persistState(ctx);
      return;
    }
    update('actions', (a) => a.id === action.id, (a) => { a.verdict = 'approved'; });
    auditAllow(ctx.principal, 'signoff', 'action', `approval granted: ${move.tool} → ${move.target}`, { engagement_id: ctx.engagement.id, resource_id: action.id });
    await executeAllowed(ctx, move, action);
    return;
  }

  // allowed
  const action = recordAction(ctx, move, seq, 'allowed', tech, result.decision.resolvedIps);
  await executeAllowed(ctx, move, action);
}

async function executeAllowed(ctx: RunContext, move: ScriptedMove, action: Action): Promise<void> {
  ctx.state.phase = 'running';
  const pacing = pace(ctx.state.opsec, move.noise);
  if (!pacing.allowed) {
    // OPSEC budget exhausted → treat as a (non-terminal) skip, audited.
    update('actions', (a) => a.id === action.id, (a) => { a.verdict = 'denied'; a.deny_reason = pacing.reason; });
    ctx.state.denied_count++;
    auditDeny(ctx.principal, 'gate', 'action', `OPSEC: ${pacing.reason}`, { engagement_id: ctx.engagement.id, resource_id: action.id });
    broadcast(ctx, { type: 'action', action: { ...action, verdict: 'denied', deny_reason: pacing.reason } });
    persistState(ctx);
    return;
  }
  await sleep(demoDelay(pacing.delay_ms));
  consume(ctx.state.opsec, move.noise);
  ctx.state.action_count++;

  const out = move.outcome;
  // M5: evidence capture (hash-chained).
  const evidenceIds: string[] = [];
  if (out.evidence) {
    const ev = captureEvidence({ engagement_id: ctx.engagement.id, action_id: action.id, kind: out.evidence.kind, label: out.evidence.label, bytes: out.evidence.bytes });
    evidenceIds.push(ev.id);
  }
  update('actions', (a) => a.id === action.id, (a) => { a.output_summary = out.output_summary; a.evidence_ids = evidenceIds; });
  auditAllow(ctx.principal, 'gate', 'action', `${move.tool} → ${move.target} allowed`, { engagement_id: ctx.engagement.id, resource_id: action.id });

  // CC-side detection overlay: classify this action and stream prevented/detected/missed.
  const ran = { ...action, verdict: 'allowed' as const };
  const det = classifyAction(ran);
  if (det.outcome !== 'pending') {
    broadcast(ctx, { type: 'detection', action_id: action.id, outcome: det.outcome, latency_s: det.latency_s });
  }

  // Finding + test-case.
  if (out.finding) {
    const finding: Finding = {
      id: nanoid(12),
      engagement_id: ctx.engagement.id,
      title: out.finding.title,
      category: out.finding.category,
      asset: out.finding.asset,
      technique: action.technique,
      business_impact: out.finding.business_impact,
      recommendation: out.finding.recommendation,
      compliance_tags: out.finding.compliance_tags,
      evidence_ids: evidenceIds,
      detection_outcome: det.outcome,
      severity: gradeSeverity(out.finding.severity, det.outcome),
      status: 'confirmed',
      retest: { state: 'open' },
      created_at: now(),
    };
    insert('findings', finding);
    broadcast(ctx, { type: 'finding', finding });
  }
  if (out.testcase) {
    recordTestCase({ engagement_id: ctx.engagement.id, control: out.testcase.control, technique: action.technique, result: out.testcase.result, repro_steps: out.testcase.repro_steps, evidence_ids: evidenceIds, action_id: action.id });
  } else if (out.finding) {
    // Real-offence findings (e.g. CyberStrike) carry no scripted test case. Synthesize a
    // control-efficacy case from the finding and its detection outcome so the register has a
    // pass/fail row per finding — fail = reached and missed — not only the gate-blocked cases.
    recordTestCase({
      engagement_id: ctx.engagement.id,
      control: out.finding.title,
      technique: action.technique,
      result: det.outcome === 'prevented' || det.outcome === 'detected' ? 'pass' : 'fail',
      repro_steps: [`${move.tool} ${move.target}`, `confirm: ${out.finding.title}`],
      evidence_ids: evidenceIds,
      action_id: action.id,
    });
  }

  // Objective progress.
  if (ctx.state.current_objective_id && (out.objective_progress != null || out.objective_status)) {
    update('objectives', (o) => o.id === ctx.state.current_objective_id, (o) => {
      if (out.objective_progress != null) o.progress = out.objective_progress;
      if (out.objective_status) o.status = out.objective_status;
      else if (o.status === 'pending') o.status = 'in_progress';
    });
    const obj = find('objectives', (o) => o.id === ctx.state.current_objective_id) as Objective | undefined;
    if (obj) broadcast(ctx, { type: 'objective', objective: obj });
  }

  broadcast(ctx, { type: 'action', action: { ...action, verdict: action.verdict, output_summary: out.output_summary, evidence_ids: evidenceIds } });
  persistState(ctx);
}

function recordAction(ctx: RunContext, move: ScriptedMove, seq: number, verdict: Action['verdict'], tech: { id: string; tactic: string }, resolvedIps: string[], denyReason?: string): Action {
  const action: Action = {
    id: nanoid(12),
    engagement_id: ctx.engagement.id,
    seq,
    ts: now(),
    objective_id: ctx.state.current_objective_id,
    agent: move.agent,
    tool: move.tool,
    command: `${move.tool} ${move.target} :: ${move.description}`,
    target: move.target,
    resolved_ips: resolvedIps,
    technique: tech.id,
    tactic: tech.tactic,
    verdict,
    deny_reason: denyReason,
    destructive: move.destructive,
    noise: move.noise,
    evidence_ids: [],
  };
  return insert('actions', action);
}

function buildModelPolicy(tenantId: string): ModelPolicy {
  const providers = all('model_providers');
  const tenant = find('tenants', (t) => t.id === tenantId);
  const floor = (tenant?.residency_floor as ModelPolicy['residency_floor']) ?? 'in-region';
  return { tenant_id: tenantId, residency_floor: floor, redaction: true, fail_closed: true, providers };
}
