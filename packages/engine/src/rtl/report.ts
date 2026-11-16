// M6 — deterministic offence reporting. The same facts render identical output, UTC-
// stamped. Severity is a function of impact and detection outcome (reached-and-missed
// grades worse than reached-and-detected). The final report is assembled in the CC.

import type { Finding, Severity, DetectionOutcome } from '@redhawk/shared';
import { filter } from '../store/db.js';
import { manifest } from './evidence.js';

const SEVERITY_RANK: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1, positive: 0 };

/** Detection outcome adjusts severity: reached-and-missed is worse than reached-and-detected. */
export function gradeSeverity(base: Severity, outcome: DetectionOutcome): Severity {
  if (base === 'positive') return base;
  const order: Severity[] = ['low', 'medium', 'high', 'critical'];
  let idx = order.indexOf(base);
  if (idx < 0) idx = 1;
  if (outcome === 'missed') idx = Math.min(order.length - 1, idx + 1); // worse
  if (outcome === 'prevented') idx = Math.max(0, idx - 1); // control held → better
  return order[idx]!;
}

export interface OffenceReport {
  engagement_id: string;
  generated_at: string;
  manifest_hash: string;
  findings: Finding[];
  by_severity: Record<Severity, number>;
  totals: { findings: number; critical: number; high: number };
}

/** Deterministic: sort by severity then id so identical facts render identically. */
export function offenceReport(engagementId: string): OffenceReport {
  const findings = filter('findings', (f) => f.engagement_id === engagementId)
    .slice()
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || a.id.localeCompare(b.id));

  const by_severity: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, positive: 0 };
  for (const f of findings) by_severity[f.severity]++;

  return {
    engagement_id: engagementId,
    generated_at: new Date().toISOString(),
    manifest_hash: manifest(engagementId).manifest_hash,
    findings,
    by_severity,
    totals: { findings: findings.length, critical: by_severity.critical, high: by_severity.high },
  };
}
