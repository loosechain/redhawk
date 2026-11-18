// The Engine API (Engine PRD §4). Coarse-grained, authenticated per principal, tenant-
// scoped, RBAC-guarded, with a consistent non-leaking error envelope. Returns finished
// results only. CC-side endpoints (ingest/siem, detection, scorecard) are marked.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { nanoid } from 'nanoid';
import type { Permission, Principal, RoEPolicy, ScopeRule } from '@redhawk/shared';
import { canHalt } from '@redhawk/shared';
import { all, filter, find, insert, update } from '../store/db.js';
import { seedStore } from '../seed.js';
import { DEMO_PASSWORD, login, logout, principalFromRequest } from '../context.js';
import { hasPermission } from '../rtl/rbac.js';
import { issueStepUp, signRoE, approveAction, signaturesFor, voidSignatures, SignOffError } from '../rtl/signoff.js';
import { isBoundedScope } from '../rtl/scope.js';
import { evidenceFor, verifyChain, manifest, testCasesFor, captureEvidence, purgeEvidence } from '../rtl/evidence.js';
import { offenceReport } from '../rtl/report.js';
import { toCsv } from '../rtl/audit.js';
import { auditAllow, auditDeny, auditEvent, verifyAuditChain } from '../rtl/audit.js';
import { listTools, registerTool, disableTool } from '../rtl/catalog.js';
import { modelCallsFor, providers as modelProviders } from '../rtl/model.js';
import { correlate, detectionActions } from '../cc/detection.js';
import {
  startRun, pauseRun, stopRun, halt, decideApproval, getRunState, getAttackPath, actionsFor,
} from '../run/engine.js';
import { now } from '../rtl/hash.js';
import { probe as probeCyberstrike } from '../offence/cyberstrike.js';
import { offenceSource } from '../offence/source.js';

function auth(req: FastifyRequest, reply: FastifyReply): Principal | null {
  const p = principalFromRequest(req);
  if (!p) { reply.code(401).send({ error: 'authentication required', code: 'unauthenticated', request_id: reqId(req) }); return null; }
  return p;
}

function guard(req: FastifyRequest, reply: FastifyReply, permission: Permission): Principal | null {
  const p = auth(req, reply);
  if (!p) return null;
  if (!hasPermission(p, permission)) {
    auditDeny(p, 'rbac', 'endpoint', `missing permission ${permission} for ${req.method} ${req.url}`, { permission });
    reply.code(403).send({ error: 'forbidden', code: 'rbac_denied', request_id: reqId(req) });
    return null;
  }
  return p;
}

function reqId(req: FastifyRequest): string {
  return (req.id as string) ?? nanoid(8);
}

function q(req: FastifyRequest, key: string): string | undefined {
  const v = (req.query as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : undefined;
}

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  app.setErrorHandler((err, req, reply) => {
    req.log.error(err);
    // Non-leaking envelope: never a stack or internal message.
    reply.code(500).send({ error: 'internal error', code: 'internal', request_id: reqId(req) });
  });

  // ---- auth (local, no SSO/AD) --------------------------------------------
  app.post('/v1/auth/login', async (req, reply) => {
    const body = req.body as { email?: string; password?: string };
    const res = login(body.email ?? '', body.password ?? '');
    if (!res) return reply.code(401).send({ error: 'invalid credentials', code: 'bad_login', request_id: reqId(req) });
    auditEvent({ tenant_id: res.user.tenant_id, user_id: res.user.id, display_name: res.user.display_name }, 'admin', 'session', 'login');
    return { token: res.token, user: { ...res.user, password: undefined } };
  });

  app.post('/v1/auth/logout', async (req) => {
    const auth = req.headers['authorization'];
    if (auth?.startsWith('Bearer ')) logout(auth.slice(7));
    return { ok: true };
  });

  app.get('/v1/auth/me', async (req, reply) => {
    const p = auth(req, reply); if (!p) return;
    return p;
  });

  app.post('/v1/auth/stepup', async (req, reply) => {
    const p = auth(req, reply); if (!p) return;
    const body = req.body as { reason?: string };
    return issueStepUp(p, body.reason ?? 'sign/approve');
  });

  app.get('/v1/auth/users', async (req, reply) => {
    const p = auth(req, reply); if (!p) return;
    // Directory for the login screen's role picker (demo convenience).
    return filter('users', (u) => u.tenant_id === p.tenant_id).map((u) => ({ id: u.id, email: u.email, display_name: u.display_name, role: u.role }));
  });

  // ---- real engine (M9) health --------------------------------------------
  // Probes the real CyberStrike engine + its 22 tools across the Windows↔WSL boundary.
  // Safe: runs only `--version` and `command -v`, never a scan. Lets the Command Center
  // show whether the real offence source is armed and ready.
  app.get('/v1/engine/status', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    const health = probeCyberstrike();
    return { source: offenceSource(), cyberstrike: health };
  });

  // ---- engagement & objectives --------------------------------------------
  app.get('/v1/engagement', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    return filter('engagements', (e) => e.tenant_id === p.tenant_id);
  });

  app.post('/v1/engagement', async (req, reply) => {
    const p = guard(req, reply, 'set_obj'); if (!p) return;
    const body = req.body as { name?: string; client?: string; summary?: string; adversary?: { name?: string; hypothesis?: string; ttp_focus?: string[] } };
    const adversary = body.adversary?.name ? {
      id: nanoid(8), name: body.adversary.name, hypothesis: body.adversary.hypothesis ?? '', ttp_focus: body.adversary.ttp_focus ?? [],
    } : undefined;
    const eng = insert('engagements', {
      id: nanoid(10), tenant_id: p.tenant_id, name: body.name ?? 'Untitled engagement',
      client: body.client ?? 'Acme Bank', status: 'scoping', methodology: 'red-team',
      created_at: now(), created_by: p.user_id, adversary_profile: adversary, summary: body.summary,
    });
    if (adversary) insert('adversary_profiles', adversary);
    auditAllow(p, 'admin', 'engagement', `created engagement ${eng.name}`, { engagement_id: eng.id });
    return eng;
  });

  app.get('/v1/engagement/:id', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    const id = (req.params as { id: string }).id;
    const eng = find('engagements', (e) => e.id === id && e.tenant_id === p.tenant_id);
    if (!eng) return reply.code(404).send({ error: 'not found', code: 'not_found', request_id: reqId(req) });
    return eng;
  });

  app.post('/v1/engagement/:id/objective', async (req, reply) => {
    const p = guard(req, reply, 'set_obj'); if (!p) return;
    const id = (req.params as { id: string }).id;
    const body = req.body as { objective_id?: string; title?: string; success_criteria?: string; target_hint?: string };
    if (body.objective_id) {
      const o = update('objectives', (x) => x.id === body.objective_id, (x) => {
        if (body.title) x.title = body.title;
        if (body.success_criteria) x.success_criteria = body.success_criteria;
        if (body.target_hint != null) x.target_hint = body.target_hint;
      });
      return o;
    }
    const obj = insert('objectives', {
      id: nanoid(10), engagement_id: id, title: body.title ?? 'New objective',
      success_criteria: body.success_criteria ?? '', target_hint: body.target_hint,
      status: 'pending', progress: 0,
    });
    auditAllow(p, 'admin', 'objective', `set objective ${obj.title}`, { engagement_id: id, resource_id: obj.id });
    return obj;
  });

  app.get('/v1/engagement/:id/objectives', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    const id = (req.params as { id: string }).id;
    return filter('objectives', (o) => o.engagement_id === id);
  });

  app.get('/v1/engagement/:id/opsec', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    const id = (req.params as { id: string }).id;
    const state = getRunState(id);
    return state?.opsec ?? { noise_budget: 400, noise_used: 0, profile: 'balanced', rate_per_min: 12 };
  });

  // ---- attack path (M2) ----------------------------------------------------
  app.get('/v1/attackpath', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    const eng = q(req, 'engagement');
    return getAttackPath(eng ?? '') ?? { considered: [] };
  });

  // ---- RoE (M1 + M8) -------------------------------------------------------
  app.get('/v1/roe/policy', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    const eng = q(req, 'engagement');
    const policies = filter('roe_policies', (r) => r.engagement_id === eng);
    const active = policies.find((r) => r.status === 'frozen') ?? policies.sort((a, b) => b.version - a.version)[0];
    if (!active) return reply.code(404).send({ error: 'no policy', code: 'not_found', request_id: reqId(req) });
    return { policy: active, signatures: signaturesFor(active.id, active.version) };
  });

  // Author/update a draft RoE (define_roe). Changing a signed scope voids signatures.
  app.post('/v1/roe/define', async (req, reply) => {
    const p = guard(req, reply, 'define_roe'); if (!p) return;
    const body = req.body as Partial<RoEPolicy> & { engagement_id: string };
    let policy = find('roe_policies', (r) => r.engagement_id === body.engagement_id && r.status !== 'frozen' && r.status !== 'void');
    if (policy && (policy.status === 'signed')) { voidSignatures(policy.id, policy.version); }
    if (!policy) {
      const version = filter('roe_policies', (r) => r.engagement_id === body.engagement_id).length + 1;
      policy = insert('roe_policies', {
        id: nanoid(10), engagement_id: body.engagement_id, version, status: 'draft',
        scope: body.scope ?? [], technique_allow: body.technique_allow ?? [], technique_deny: body.technique_deny ?? [],
        windows: body.windows ?? [], destructive_requires_approval: body.destructive_requires_approval ?? true,
        enabled_tools: body.enabled_tools ?? [], enabled_siem: body.enabled_siem ?? [],
        created_by: p.user_id, created_at: now(),
      });
    } else {
      update('roe_policies', (r) => r.id === policy!.id, (r) => {
        if (body.scope) r.scope = body.scope;
        if (body.technique_allow) r.technique_allow = body.technique_allow;
        if (body.technique_deny) r.technique_deny = body.technique_deny;
        if (body.windows) r.windows = body.windows;
        if (body.enabled_tools) r.enabled_tools = body.enabled_tools;
        if (body.enabled_siem) r.enabled_siem = body.enabled_siem;
        if (body.destructive_requires_approval != null) r.destructive_requires_approval = body.destructive_requires_approval;
        r.status = 'draft';
      });
      voidSignatures(policy.id, policy.version);
      policy = find('roe_policies', (r) => r.id === policy!.id)!;
    }
    update('engagements', (e) => e.id === body.engagement_id, (e) => { e.status = 'roe_pending'; });
    auditAllow(p, 'gate', 'roe', `authored RoE v${policy.version}`, { engagement_id: body.engagement_id, resource_id: policy.id });
    return policy;
  });

  // One signature of two (sign_roe + step-up nonce).
  app.post('/v1/roe/sign', async (req, reply) => {
    const p = guard(req, reply, 'sign_roe'); if (!p) return;
    const body = req.body as { policy_id?: string; nonce?: string };
    const policy = find('roe_policies', (r) => r.id === body.policy_id);
    if (!policy) return reply.code(404).send({ error: 'no policy', code: 'not_found', request_id: reqId(req) });
    if (!isBoundedScope(policy.scope)) return reply.code(422).send({ error: 'scope must be bounded (no empty/catch-all)', code: 'unbounded_scope', request_id: reqId(req) });
    try {
      const res = signRoE(p, policy.id, policy.version, body.nonce ?? '');
      update('roe_policies', (r) => r.id === policy.id, (r) => { if (res.fully_signed) r.status = 'signed'; });
      auditAllow(p, 'signoff', 'roe', `signed RoE v${policy.version} (${res.signatures}/2)`, { engagement_id: policy.engagement_id, resource_id: policy.id, permission: 'sign_roe' });
      return { signatures: res.signatures, fully_signed: res.fully_signed };
    } catch (e) {
      if (e instanceof SignOffError) { auditDeny(p, 'signoff', 'roe', `sign rejected: ${e.code}`, { engagement_id: policy.engagement_id, resource_id: policy.id }); return reply.code(409).send({ error: e.message, code: e.code, request_id: reqId(req) }); }
      throw e;
    }
  });

  // Freeze a fully-signed RoE (dual-control). This is the canonical activate.
  app.post('/v1/roe/activate', async (req, reply) => {
    const p = guard(req, reply, 'sign_roe'); if (!p) return;
    const body = req.body as { policy_id?: string };
    const policy = find('roe_policies', (r) => r.id === body.policy_id);
    if (!policy) return reply.code(404).send({ error: 'no policy', code: 'not_found', request_id: reqId(req) });
    const sigs = signaturesFor(policy.id, policy.version);
    if (sigs.length < 2) return reply.code(409).send({ error: 'activation needs two distinct signatures', code: 'need_dual_control', request_id: reqId(req) });
    if (!isBoundedScope(policy.scope)) return reply.code(422).send({ error: 'scope must be bounded', code: 'unbounded_scope', request_id: reqId(req) });
    update('roe_policies', (r) => r.id === policy.id, (r) => { r.status = 'frozen'; r.frozen_at = now(); });
    update('engagements', (e) => e.id === policy.engagement_id, (e) => { e.status = 'armed'; });
    auditAllow(p, 'gate', 'roe', `RoE v${policy.version} frozen (armed)`, { engagement_id: policy.engagement_id, resource_id: policy.id });
    return { ...policy, status: 'frozen' };
  });

  app.post('/v1/deconflict/halt', async (req, reply) => {
    const p = auth(req, reply); if (!p) return;
    if (!canHalt(p.role)) { reply.code(403).send({ error: 'forbidden', code: 'rbac_denied', request_id: reqId(req) }); return; }
    const body = req.body as { engagement_id?: string; reason?: string };
    try { return halt(p, body.engagement_id ?? '', body.reason ?? 'deconfliction HALT'); }
    catch (e) { return reply.code(409).send({ error: (e as Error).message, code: 'not_running', request_id: reqId(req) }); }
  });

  // ---- run control & feeds -------------------------------------------------
  app.post('/v1/run/control', async (req, reply) => {
    const p = guard(req, reply, 'run'); if (!p) return;
    const body = req.body as { engagement_id?: string; command?: 'start' | 'pause' | 'stop' };
    const eng = body.engagement_id ?? '';
    try {
      if (body.command === 'start') return startRun(p, eng);
      if (body.command === 'pause') return pauseRun(p, eng);
      if (body.command === 'stop') return stopRun(p, eng);
      return reply.code(400).send({ error: 'unknown command', code: 'bad_command', request_id: reqId(req) });
    } catch (e) {
      return reply.code(409).send({ error: (e as Error).message, code: 'run_error', request_id: reqId(req) });
    }
  });

  app.get('/v1/run/state', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    return getRunState(q(req, 'engagement') ?? '') ?? { phase: 'idle' };
  });

  app.get('/v1/run/actions', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    return actionsFor(q(req, 'engagement') ?? '');
  });

  // ---- approvals -----------------------------------------------------------
  app.post('/v1/approvals/decide', async (req, reply) => {
    const p = guard(req, reply, 'approve'); if (!p) return;
    const body = req.body as { engagement_id?: string; action_id?: string; decision?: 'approve' | 'reject'; nonce?: string };
    const action = find('actions', (a) => a.id === body.action_id);
    if (!action) return reply.code(404).send({ error: 'no action', code: 'not_found', request_id: reqId(req) });
    try {
      // decideApproval enforces separation of duties + step-up nonce + replay protection.
      decideApproval(p, body.engagement_id ?? '', action.id, body.decision ?? 'approve', body.nonce ?? '');
      auditAllow(p, 'signoff', 'action', `approval ${body.decision}: ${action.tool}`, { engagement_id: action.engagement_id, resource_id: action.id, permission: 'approve' });
      return { ok: true, decision: body.decision };
    } catch (e) {
      if (e instanceof SignOffError) { auditDeny(p, 'signoff', 'action', `approval rejected: ${e.code}`, { engagement_id: action.engagement_id, resource_id: action.id }); return reply.code(409).send({ error: e.message, code: e.code, request_id: reqId(req) }); }
      return reply.code(409).send({ error: (e as Error).message, code: 'approval_error', request_id: reqId(req) });
    }
  });

  // ---- findings & evidence (M5) -------------------------------------------
  app.get('/v1/findings', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    return filter('findings', (f) => f.engagement_id === (q(req, 'engagement') ?? f.engagement_id) && engBelongs(f.engagement_id, p.tenant_id));
  });

  app.post('/v1/findings/:id/triage', async (req, reply) => {
    const p = guard(req, reply, 'set_obj'); if (!p) return; // triage: Lead/Operator
    const id = (req.params as { id: string }).id;
    const body = req.body as { status?: 'triaged' | 'confirmed' | 'duplicate' | 'remediated' };
    const f = update('findings', (x) => x.id === id, (x) => { if (body.status) x.status = body.status; });
    if (f) auditAllow(p, 'admin', 'finding', `triage ${id} → ${body.status}`, { engagement_id: f.engagement_id, resource_id: id });
    return f;
  });

  app.post('/v1/findings/:id/retest', async (req, reply) => {
    const p = guard(req, reply, 'run'); if (!p) return; // retest: Lead/Operator
    const id = (req.params as { id: string }).id;
    const body = req.body as { state?: 'open' | 'retest-pass' | 'retest-fail'; note?: string };
    const f = update('findings', (x) => x.id === id, (x) => { x.retest = { state: body.state ?? 'open', retest_date: now(), note: body.note }; });
    if (f) auditAllow(p, 'admin', 'finding', `retest ${id} → ${body.state}`, { engagement_id: f.engagement_id, resource_id: id });
    return f;
  });

  app.get('/v1/evidence', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    return evidenceFor(q(req, 'engagement') ?? '');
  });

  app.post('/v1/evidence', async (req, reply) => {
    const p = guard(req, reply, 'run'); if (!p) return;
    const body = req.body as { engagement_id?: string; kind?: 'file' | 'log'; label?: string; bytes?: string };
    const ev = captureEvidence({ engagement_id: body.engagement_id ?? '', kind: body.kind ?? 'file', label: body.label ?? 'attachment', bytes: body.bytes ?? '' });
    auditAllow(p, 'admin', 'evidence', `attached evidence ${ev.label}`, { engagement_id: ev.engagement_id, resource_id: ev.id });
    return ev;
  });

  app.get('/v1/evidence/verify', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    return verifyChain(q(req, 'engagement') ?? '');
  });

  app.get('/v1/evidence/manifest', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    return manifest(q(req, 'engagement') ?? '');
  });

  // Retention purge (admin, audited). With engagement_id: purge that engagement's evidence.
  // Otherwise: tenant-wide retention sweep — drop evidence older than the tenant's
  // retention_days (0 = keep forever). Scoped to the caller's tenant; never cross-tenant.
  app.post('/v1/evidence/purge', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    const body = (req.body ?? {}) as { engagement_id?: string };
    const engIds = new Set(filter('engagements', (e) => e.tenant_id === p.tenant_id).map((e) => e.id));
    let purged: number;
    if (body.engagement_id) {
      if (!engIds.has(body.engagement_id)) return reply.code(404).send({ error: 'engagement not found', code: 'not_found', request_id: reqId(req) });
      purged = purgeEvidence((e) => e.engagement_id === body.engagement_id);
    } else {
      const retentionDays = find('tenant_settings', (t) => t.tenant_id === p.tenant_id)?.retention_days ?? 0;
      if (retentionDays <= 0) { auditAllow(p, 'admin', 'evidence', 'retention purge skipped (retention_days=0, keep forever)'); return { purged: 0, note: 'retention_days is 0 (keep forever)' }; }
      const cutoff = Date.now() - retentionDays * 86_400_000;
      purged = purgeEvidence((e) => engIds.has(e.engagement_id) && new Date(e.captured_at).getTime() < cutoff);
    }
    auditAllow(p, 'admin', 'evidence', `retention purge removed ${purged} artifact(s)`, body.engagement_id ? { engagement_id: body.engagement_id } : undefined);
    return { purged };
  });

  // ---- reporting (M6) ------------------------------------------------------
  app.get('/v1/report/offence', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    return offenceReport(q(req, 'engagement') ?? '');
  });

  app.get('/v1/report/testcases', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    return testCasesFor(q(req, 'engagement') ?? '');
  });

  // Report QA workflow — comment/resolve. Per the access matrix, QA comment write is Lead; all read.
  app.get('/v1/report/comments', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    const eng = q(req, 'engagement');
    return filter('report_comments', (c) => c.engagement_id === eng);
  });

  app.post('/v1/report/comments', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    if (p.role !== 'lead') return reply.code(403).send({ error: 'QA comment is Lead only (per the access matrix)', code: 'rbac_denied', request_id: reqId(req) });
    const body = req.body as { engagement_id?: string; section?: string; body?: string };
    const row = insert('report_comments', {
      id: nanoid(10), engagement_id: body.engagement_id ?? '', author_id: p.user_id, author_name: p.display_name,
      section: body.section ?? 'general', body: body.body ?? '', resolved: false, created_at: now(),
    });
    auditEvent(p, 'admin', 'report_comment', `QA comment on ${row.section}`, { engagement_id: row.engagement_id, resource_id: row.id });
    return row;
  });

  // Report versioned snapshots + compare. Lock an immutable snapshot of the current state.
  app.get('/v1/report/snapshots', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    const eng = q(req, 'engagement');
    return filter('report_snapshots', (s) => s.engagement_id === eng).sort((a, b) => b.version - a.version);
  });

  app.post('/v1/report/snapshots', async (req, reply) => {
    const p = guard(req, reply, 'run'); if (!p) return; // generate/export = Lead + Operator
    const b = req.body as { engagement_id?: string; note?: string };
    const eng = b.engagement_id ?? '';
    const rep = offenceReport(eng);
    const sc = correlate(eng);
    const version = filter('report_snapshots', (s) => s.engagement_id === eng).length + 1;
    const snap = insert('report_snapshots', {
      id: nanoid(10), engagement_id: eng, version, created_at: now(), created_by: p.display_name,
      totals: rep.totals,
      detection: { prevented: sc.prevented, detected: sc.detected, missed: sc.missed, mttd_seconds: sc.mttd_seconds, response_seconds: sc.response_seconds },
      manifest_hash: rep.manifest_hash, note: b.note,
    });
    auditAllow(p, 'admin', 'report_snapshot', `locked report snapshot v${version}`, { engagement_id: eng, resource_id: snap.id });
    return snap;
  });

  app.post('/v1/report/comments/:id/resolve', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    if (p.role !== 'lead') return reply.code(403).send({ error: 'QA comment resolve is Lead only', code: 'rbac_denied', request_id: reqId(req) });
    const id = (req.params as { id: string }).id;
    const row = update('report_comments', (c) => c.id === id, (c) => { c.resolved = !c.resolved; });
    return row ?? { ok: false };
  });

  // ---- audit (M8) ----------------------------------------------------------
  app.get('/v1/audit', async (req, reply) => {
    const p = guard(req, reply, 'read_audit'); if (!p) return;
    const eng = q(req, 'engagement');
    const rows = filter('audit', (a) => a.tenant_id === p.tenant_id && (!eng || a.engagement_id === eng));
    return { rows, chain: verifyAuditChain() };
  });

  app.get('/v1/audit/export', async (req, reply) => {
    const p = guard(req, reply, 'read_audit'); if (!p) return;
    const eng = q(req, 'engagement');
    const rows = filter('audit', (a) => a.tenant_id === p.tenant_id && (!eng || a.engagement_id === eng));
    reply.header('content-type', 'text/csv').header('content-disposition', 'attachment; filename="audit.csv"');
    return toCsv(rows);
  });

  // ---- model & residency (M7) ---------------------------------------------
  app.get('/v1/model/policy', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    const tenant = find('tenants', (t) => t.id === p.tenant_id);
    return { tenant_id: p.tenant_id, residency_floor: tenant?.residency_floor ?? 'in-region', redaction: true, fail_closed: true, providers: modelProviders() };
  });

  app.post('/v1/model/policy', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    const body = req.body as { residency_floor?: string };
    if (body.residency_floor) {
      // Residency floor is TIGHTEN-ONLY (data-sovereignty ratchet): it may move to an equal or
      // stricter plane, never loosen. Strictness: local-only < in-region < frontier-allowed.
      const RANK: Record<string, number> = { 'local-only': 0, 'in-region': 1, 'frontier-allowed': 2 };
      const tenant = find('tenants', (t) => t.id === p.tenant_id);
      const current = tenant?.residency_floor ?? 'in-region';
      const next = RANK[body.residency_floor];
      if (next === undefined) {
        return reply.code(400).send({ error: `unknown residency floor "${body.residency_floor}"`, code: 'bad_request', request_id: reqId(req) });
      }
      if (next > (RANK[current] ?? 1)) {
        auditDeny(p, 'model', 'policy', `residency loosen denied: ${current} → ${body.residency_floor}`);
        return reply.code(409).send({ error: `residency floor is tighten-only; cannot loosen ${current} → ${body.residency_floor}`, code: 'residency_loosen_denied', request_id: reqId(req) });
      }
      update('tenants', (t) => t.id === p.tenant_id, (t) => { t.residency_floor = body.residency_floor!; });
      auditAllow(p, 'model', 'policy', `residency floor → ${body.residency_floor}`);
    }
    return { ok: true };
  });

  app.get('/v1/model/calls', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    return modelCallsFor(q(req, 'engagement'));
  });

  app.get('/v1/model/providers', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    return modelProviders();
  });

  app.post('/v1/model/providers/:id/status', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    const id = (req.params as { id: string }).id;
    const b = req.body as { status?: 'up' | 'degraded' | 'down' };
    const row = update('model_providers', (m) => m.id === id, (m) => { if (b.status) m.status = b.status; });
    if (row) auditAllow(p, 'model', 'provider', `provider ${row.name} → ${b.status}`, { resource_id: id });
    return row ?? { ok: false };
  });

  // ---- templates (library) -------------------------------------------------
  app.get('/v1/templates', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    const rows = filter('templates', (t) => t.tenant_id === p.tenant_id);
    const kind = q(req, 'kind');
    return kind ? rows.filter((t) => t.kind === kind) : rows;
  });

  app.post('/v1/templates', async (req, reply) => {
    const p = guard(req, reply, 'set_obj'); if (!p) return;
    const b = req.body as { kind?: 'scope' | 'objectives' | 'report'; name?: string; description?: string; payload?: Record<string, unknown> };
    const row = insert('templates', {
      id: nanoid(10), tenant_id: p.tenant_id, kind: b.kind ?? 'scope',
      name: b.name ?? 'New template', description: b.description ?? '', payload: b.payload ?? {},
    });
    auditAllow(p, 'admin', 'template', `saved ${row.kind} template ${row.name}`, { resource_id: row.id });
    return row;
  });

  // ---- tools (M9) ----------------------------------------------------------
  app.post('/v1/tools/list', async (req, reply) => {
    const p = auth(req, reply); if (!p) return;
    return listTools();
  });

  app.post('/v1/tools/register', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    const body = req.body as { name?: string; category?: string; source?: 'native' | 'bolt' | 'mcp' | 'hook'; technique?: string; target_arg?: string; destructive?: boolean };
    const tool = registerTool({
      name: body.name ?? 'new-tool', category: body.category ?? 'misc', source: body.source ?? 'native',
      manifest: { technique: body.technique ?? 'T1059', target_arg: body.target_arg ?? 'target', destructive: body.destructive ?? false },
      credential_ref: undefined,
    });
    auditAllow(p, 'tool', 'catalog', `registered tool ${tool.name}`, { resource_id: tool.id });
    return tool;
  });

  app.post('/v1/tools/disable', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    const body = req.body as { id?: string };
    const t = disableTool(body.id ?? '');
    if (t) auditAllow(p, 'tool', 'catalog', `disabled tool ${t.name}`, { resource_id: t.id });
    return t ?? { ok: false };
  });

  app.post('/v1/tools/test', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    return { ok: true, tested_at: now() };
  });

  // ---- CC-side: detection scorecard + annotation + SIEM ingest -------------
  app.get('/v1/detection/scorecard', async (req, reply) => {
    const p = guard(req, reply, 'read_detection'); if (!p) return;
    return correlate(q(req, 'engagement') ?? '');
  });

  app.get('/v1/detection/actions', async (req, reply) => {
    const p = guard(req, reply, 'read_detection'); if (!p) return;
    return detectionActions(q(req, 'engagement') ?? '');
  });

  app.post('/v1/detection/annotate', async (req, reply) => {
    const p = guard(req, reply, 'read_detection'); if (!p) return;
    // annotation restricted to Blue/SOC + Lead
    if (p.role !== 'blue' && p.role !== 'lead') return reply.code(403).send({ error: 'annotation is Blue/SOC + Lead only', code: 'rbac_denied', request_id: reqId(req) });
    const body = req.body as { action_id?: string; seen?: boolean; triaged?: boolean; response_action?: string };
    const aid = body.action_id ?? '';
    const existing = find('detection_annotations', (x) => x.action_id === aid);
    const row = {
      action_id: aid,
      seen: body.seen ?? existing?.seen ?? true,
      triaged: body.triaged ?? existing?.triaged ?? false,
      response_action: body.response_action ?? existing?.response_action,
      response_at: body.response_action ? now() : existing?.response_at,
      analyst_id: p.user_id,
    };
    if (existing) update('detection_annotations', (x) => x.action_id === aid, (x) => Object.assign(x, row));
    else insert('detection_annotations', row);
    auditEvent(p, 'detection', 'annotation', `annotated ${aid}${body.response_action ? ` · response: ${body.response_action}` : ''}`, { engagement_id: find('actions', (x) => x.id === aid)?.engagement_id });
    return row;
  });

  // SIEM/EDR connectors — integrated at Admin, enabled per engagement (two-level).
  app.get('/v1/integrations/siem', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    return filter('siem_connectors', (c) => c.tenant_id === p.tenant_id);
  });

  app.post('/v1/integrations/siem', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    const b = req.body as { id?: string; kind?: string; name?: string; endpoint?: string; index_query?: string; field_map?: string; mode?: 'push' | 'pull' };
    if (b.id) {
      const row = update('siem_connectors', (c) => c.id === b.id, (c) => {
        if (b.name) c.name = b.name;
        if (b.endpoint) c.endpoint = b.endpoint;
        if (b.index_query != null) c.index_query = b.index_query;
        if (b.field_map != null) c.field_map = b.field_map;
        if (b.mode) c.mode = b.mode;
        c.status = 'untested';
      });
      auditEvent(p, 'detection', 'siem_connector', `updated connector ${row?.name}`, { resource_id: b.id });
      return row;
    }
    const row = insert('siem_connectors', {
      id: nanoid(10), tenant_id: p.tenant_id, kind: (b.kind as import('@redhawk/shared').SiemKind) ?? 'Splunk',
      name: b.name ?? 'New connector', endpoint: b.endpoint ?? '', credential_ref: `secret://siem/${nanoid(6)}`,
      index_query: b.index_query ?? '', field_map: b.field_map ?? '', mode: b.mode ?? 'push',
      status: 'untested', enabled_engagements: [],
    });
    auditEvent(p, 'detection', 'siem_connector', `integrated connector ${row.name} (${row.kind})`, { resource_id: row.id });
    return row;
  });

  app.post('/v1/integrations/siem/:id/test', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    const id = (req.params as { id: string }).id;
    const row = update('siem_connectors', (c) => c.id === id, (c) => { c.status = c.endpoint ? 'configured' : 'error'; c.last_tested_at = now(); });
    auditEvent(p, 'detection', 'siem_connector', `tested connector ${row?.name}: ${row?.status}`, { resource_id: id });
    return row ?? { ok: false };
  });

  app.post('/v1/integrations/siem/:id/enable', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    const id = (req.params as { id: string }).id;
    const b = req.body as { engagement_id?: string; enabled?: boolean };
    const row = update('siem_connectors', (c) => c.id === id, (c) => {
      const eng = b.engagement_id ?? '';
      const on = c.enabled_engagements.includes(eng);
      if (b.enabled && !on) c.enabled_engagements.push(eng);
      if (!b.enabled && on) c.enabled_engagements = c.enabled_engagements.filter((e) => e !== eng);
    });
    auditEvent(p, 'detection', 'siem_connector', `${b.enabled ? 'enabled' : 'disabled'} connector ${row?.name} for ${b.engagement_id}`, { engagement_id: b.engagement_id, resource_id: id });
    return row ?? { ok: false };
  });

  app.post('/v1/ingest/siem', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    const body = req.body as { engagement_id?: string; source?: string; technique?: string; target?: string };
    const sig = insert('detection_signals', { id: nanoid(10), engagement_id: body.engagement_id ?? '', source: body.source ?? 'Splunk', fired_at: now(), technique: body.technique ?? 'T1190', target: body.target ?? '' });
    auditEvent(p, 'detection', 'siem', `ingested signal from ${sig.source}`, { engagement_id: sig.engagement_id });
    return sig;
  });

  // ---- admin: users -------------------------------------------------------
  app.get('/v1/admin/users', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    return filter('users', (u) => u.tenant_id === p.tenant_id);
  });

  app.post('/v1/admin/users/:id/role', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    const id = (req.params as { id: string }).id;
    const body = req.body as { role?: string };
    const u = update('users', (x) => x.id === id, (x) => { if (body.role) x.role = body.role as typeof x.role; });
    if (u) auditAllow(p, 'admin', 'user', `role ${id} → ${body.role}`, { resource_id: id });
    return u;
  });

  // ---- scheduler -----------------------------------------------------------
  // Scheduled runs execute under a bounded, non-interactive scheduler service principal
  // (run + set_obj only, never sign_roe/approve) and ALWAYS require a pre-signed, frozen
  // dual-control RoE — a scheduled run can never arm its own scope.
  function schedulerPrincipal(tenantId: string): Principal {
    return { user_id: 'svc_scheduler', tenant_id: tenantId, email: 'scheduler@service.local', display_name: 'Scheduler (service principal)', role: 'operator', permissions: ['run', 'set_obj'] };
  }

  function nextRunAt(s: { start_date: string; time: string }): string {
    const dt = new Date(`${s.start_date}T${s.time || '00:00'}:00`);
    return isNaN(dt.getTime()) ? now() : dt.toISOString();
  }

  app.get('/v1/schedule', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    const eng = q(req, 'engagement');
    return filter('scheduled_runs', (s) => s.tenant_id === p.tenant_id && (!eng || s.engagement_id === eng));
  });

  app.post('/v1/schedule', async (req, reply) => {
    const p = guard(req, reply, 'set_obj'); if (!p) return;
    const b = req.body as Partial<import('@redhawk/shared').ScheduledRun> & { engagement_id: string };
    const row = insert('scheduled_runs', {
      id: nanoid(10), tenant_id: p.tenant_id, engagement_id: b.engagement_id,
      name: b.name ?? 'Scheduled run', start_date: b.start_date ?? new Date().toISOString().slice(0, 10),
      time: b.time ?? '22:00', tz: b.tz ?? 'Asia/Kolkata', recurrence: b.recurrence ?? 'once',
      enabled: b.enabled ?? true, created_by: p.display_name, created_at: now(),
    });
    auditAllow(p, 'run', 'schedule', `scheduled ${row.recurrence} run "${row.name}"`, { engagement_id: row.engagement_id, resource_id: row.id });
    return row;
  });

  app.post('/v1/schedule/:id/toggle', async (req, reply) => {
    const p = guard(req, reply, 'set_obj'); if (!p) return;
    const id = (req.params as { id: string }).id;
    const row = update('scheduled_runs', (s) => s.id === id, (s) => { s.enabled = !s.enabled; });
    return row ?? { ok: false };
  });

  // Fire a scheduled run now, under the bounded service principal.
  app.post('/v1/schedule/:id/run-now', async (req, reply) => {
    const p = guard(req, reply, 'run'); if (!p) return;
    const id = (req.params as { id: string }).id;
    const sched = find('scheduled_runs', (s) => s.id === id && s.tenant_id === p.tenant_id);
    if (!sched) return reply.code(404).send({ error: 'no schedule', code: 'not_found', request_id: reqId(req) });
    const svc = schedulerPrincipal(p.tenant_id);
    const frozen = find('roe_policies', (r) => r.engagement_id === sched.engagement_id && r.status === 'frozen');
    if (!frozen) {
      update('scheduled_runs', (s) => s.id === id, (s) => { s.last_run_at = now(); s.last_status = 'blocked'; s.last_detail = 'no frozen dual-control RoE — a scheduled run can never arm its own scope'; });
      auditDeny(svc, 'gate', 'schedule', `scheduled run blocked: no frozen RoE for ${sched.engagement_id}`, { engagement_id: sched.engagement_id, resource_id: id });
      return reply.code(409).send({ error: 'blocked: a scheduled run requires a pre-signed, dual-control RoE', code: 'need_frozen_roe', request_id: reqId(req) });
    }
    try {
      startRun(svc, sched.engagement_id);
      update('scheduled_runs', (s) => s.id === id, (s) => { s.last_run_at = now(); s.last_status = 'running'; s.last_detail = 'started under scheduler service principal'; });
      auditEvent(svc, 'run', 'schedule', `scheduled run started (service principal, bounded role)`, { engagement_id: sched.engagement_id, resource_id: id });
      return { ok: true };
    } catch (e) {
      update('scheduled_runs', (s) => s.id === id, (s) => { s.last_run_at = now(); s.last_status = 'blocked'; s.last_detail = (e as Error).message; });
      return reply.code(409).send({ error: (e as Error).message, code: 'run_error', request_id: reqId(req) });
    }
  });

  // ---- report narrative (editable; metrics + RoE attestation stay locked) --
  app.get('/v1/report/narrative', async (req, reply) => {
    const p = guard(req, reply, 'read_report'); if (!p) return;
    const eng = q(req, 'engagement') ?? '';
    return find('report_narratives', (n) => n.engagement_id === eng) ?? { engagement_id: eng, body: '', updated_at: '', updated_by: '' };
  });

  app.post('/v1/report/narrative', async (req, reply) => {
    const p = guard(req, reply, 'run'); if (!p) return; // generate/export = Lead + Operator
    const b = req.body as { engagement_id?: string; body?: string };
    const eng = b.engagement_id ?? '';
    const existing = find('report_narratives', (n) => n.engagement_id === eng);
    if (existing) update('report_narratives', (n) => n.engagement_id === eng, (n) => { n.body = b.body ?? ''; n.updated_at = now(); n.updated_by = p.display_name; });
    else insert('report_narratives', { engagement_id: eng, body: b.body ?? '', updated_at: now(), updated_by: p.display_name });
    auditEvent(p, 'admin', 'report_narrative', `edited report narrative`, { engagement_id: eng });
    return { ok: true };
  });

  // ---- tenant settings: retention, branding, licensing --------------------
  function settingsFor(tenantId: string): import('@redhawk/shared').TenantSettings {
    return find('tenant_settings', (s) => s.tenant_id === tenantId)
      ?? { tenant_id: tenantId, brand_name: 'Redhawk', accent_hex: '#d8381f', retention_days: 365, license_tier: 'standard', license_seats: 10, license_expiry: '2027-01-01' };
  }

  // Branding is readable by any authenticated principal (shell + portal use it).
  app.get('/v1/settings', async (req, reply) => {
    const p = auth(req, reply); if (!p) return;
    return settingsFor(p.tenant_id);
  });

  app.post('/v1/settings', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    const b = req.body as Partial<import('@redhawk/shared').TenantSettings>;
    const existing = find('tenant_settings', (s) => s.tenant_id === p.tenant_id);
    if (existing) update('tenant_settings', (s) => s.tenant_id === p.tenant_id, (s) => {
      if (b.brand_name != null) s.brand_name = b.brand_name;
      if (b.accent_hex != null) s.accent_hex = b.accent_hex;
      if (b.retention_days != null) s.retention_days = b.retention_days;
      if (b.license_tier != null) s.license_tier = b.license_tier;
      if (b.license_seats != null) s.license_seats = b.license_seats;
      if (b.license_expiry != null) s.license_expiry = b.license_expiry;
    });
    else insert('tenant_settings', { ...settingsFor(p.tenant_id), ...b });
    auditAllow(p, 'admin', 'settings', `updated tenant settings (branding/retention/licensing)`);
    return settingsFor(p.tenant_id);
  });

  // Reset the demo store to its seeded state (admin). Convenience for human testing.
  app.post('/v1/admin/reseed', async (req, reply) => {
    const p = guard(req, reply, 'admin'); if (!p) return;
    seedStore();
    return { ok: true, ts: now() };
  });

  app.get('/v1/health', async () => ({ ok: true, demo_password: DEMO_PASSWORD, ts: now() }));
}

function engBelongs(engagementId: string, tenantId: string): boolean {
  const e = find('engagements', (x) => x.id === engagementId);
  return !!e && e.tenant_id === tenantId;
}

// re-export for the WS handler
export { all };
