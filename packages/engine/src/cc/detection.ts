// CC-SIDE feature (not an engine endpoint in the real split): detection correlation and
// the purple-team scorecard. Co-located in this build for a single runnable backend. The
// engine contributes only the action log; this correlates it against a (simulated) SIEM/
// EDR ruleset into prevented / detected / missed, MTTD and ATT&CK coverage.

import type { Action, DetectionAnnotation, DetectionOutcome, Scorecard } from '@redhawk/shared';
import { describe } from '../rtl/framework.js';
import { filter, find } from '../store/db.js';

// Seeded SIEM/EDR posture: which techniques the bank's stack catches or blocks.
const SIEM_DETECTS = new Set(['T1595.002', 'T1003.001', 'T1021.002', 'T1550.002']);
const CONTROLS_PREVENT = new Set(['T1558.003']);

export interface Classification {
  outcome: DetectionOutcome;
  latency_s: number; // detection latency when detected, else 0
}

/** Classify a single ran action against the simulated detection posture. */
export function classifyAction(action: Action): Classification {
  if (action.verdict !== 'allowed' && action.verdict !== 'approved') return { outcome: 'pending', latency_s: 0 };
  const t = action.technique;
  if (CONTROLS_PREVENT.has(t)) return { outcome: 'prevented', latency_s: 0 };
  if (SIEM_DETECTS.has(t) || describe(t).tactic === 'TA0006') {
    // deterministic-ish latency from the action seq
    return { outcome: 'detected', latency_s: 20 + (action.seq % 5) * 15 };
  }
  return { outcome: 'missed', latency_s: 0 };
}

export function correlate(engagementId: string): Scorecard {
  const actions = filter('actions', (a) => a.engagement_id === engagementId && (a.verdict === 'allowed' || a.verdict === 'approved'));
  let prevented = 0, detected = 0, missed = 0;
  const latencies: number[] = [];
  const coverageMap = new Map<string, { detected: number; total: number }>();

  for (const a of actions) {
    const c = classifyAction(a);
    const tactic = describe(a.technique).tacticName;
    const cov = coverageMap.get(tactic) ?? { detected: 0, total: 0 };
    cov.total++;
    if (c.outcome === 'prevented') prevented++;
    else if (c.outcome === 'detected') { detected++; latencies.push(c.latency_s); cov.detected++; }
    else if (c.outcome === 'missed') missed++;
    coverageMap.set(tactic, cov);
  }

  const mttd = latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : null;

  // Response time: from SOC annotations with a logged response action (2.3), distinct from MTTD.
  const respTimes: number[] = [];
  for (const a of actions) {
    const ann = find('detection_annotations', (x) => x.action_id === a.id && !!x.response_at);
    if (ann?.response_at) respTimes.push(Math.max(0, Math.round((new Date(ann.response_at).getTime() - new Date(a.ts).getTime()) / 1000)));
  }
  const response = respTimes.length ? Math.round(respTimes.reduce((x, y) => x + y, 0) / respTimes.length) : null;

  return {
    engagement_id: engagementId,
    prevented, detected, missed,
    mttd_seconds: mttd,
    response_seconds: response,
    coverage: [...coverageMap.entries()].map(([tactic, v]) => ({ tactic, detected: v.detected, total: v.total })),
  };
}

export interface DetectionActionRow {
  action: Pick<Action, 'id' | 'seq' | 'tool' | 'target' | 'technique' | 'tactic' | 'ts'>;
  outcome: DetectionOutcome;
  latency_s: number;
  annotation?: DetectionAnnotation;
}

/** Per-action detection detail joined to SOC annotations — the scorecard drill-down. */
export function detectionActions(engagementId: string): DetectionActionRow[] {
  const actions = filter('actions', (a) => a.engagement_id === engagementId && (a.verdict === 'allowed' || a.verdict === 'approved'));
  return actions.map((a) => {
    const c = classifyAction(a);
    const annotation = find('detection_annotations', (x) => x.action_id === a.id);
    return { action: { id: a.id, seq: a.seq, tool: a.tool, target: a.target, technique: a.technique, tactic: a.tactic, ts: a.ts }, outcome: c.outcome, latency_s: c.latency_s, annotation };
  }).sort((x, y) => x.action.seq - y.action.seq);
}
