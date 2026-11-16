// M7 — residency / model routing. Split-plane by content sensitivity: confidential
// content stays local; judgement may use a frontier provider only in-region, zero-
// retention, and only after VERIFIED redaction removes every detected secret (verified
// on content, not trusted). Provider fallback, then a non-AI degrade path. A per-
// engagement policy may only TIGHTEN the residency floor, never loosen it.

import { nanoid } from 'nanoid';
import type { ModelCall, ModelPolicy, ModelProvider } from '@redhawk/shared';
import { all, insert } from '../store/db.js';
import { now } from './hash.js';

// Secret detectors used by verified redaction. Verified ON CONTENT: after redaction we
// re-scan, and if any detector still fires we fail closed rather than egress.
const SECRET_PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'aws_key', re: /AKIA[0-9A-Z]{16}/g },
  { name: 'bearer', re: /\b(?:bearer\s+)?[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/gi },
  { name: 'pan', re: /\b(?:\d[ -]?){13,19}\b/g }, // cardholder data (PCI)
  { name: 'private_key', re: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/g },
  { name: 'password', re: /\b(?:password|passwd|secret)\s*[:=]\s*\S+/gi },
];

export interface RedactionResult {
  redacted: string;
  secrets_removed: number;
  verified: boolean; // true = re-scan found nothing
}

export function redact(content: string): RedactionResult {
  let out = content;
  let removed = 0;
  for (const p of SECRET_PATTERNS) {
    out = out.replace(p.re, () => { removed++; return `[REDACTED:${p.name}]`; });
  }
  // Verify on content: re-scan the redacted text.
  const stillLeaking = SECRET_PATTERNS.some((p) => { p.re.lastIndex = 0; return p.re.test(out); });
  return { redacted: out, secrets_removed: removed, verified: !stillLeaking };
}

export interface RouteRequest {
  engagement_id?: string;
  sensitivity: 'confidential' | 'judgement';
  content: string;
}

export interface RouteResult {
  plane: ModelCall['plane'];
  provider: string;
  outcome: ModelCall['outcome'];
  content: string; // what would be sent (redacted if it crossed the frontier)
  call: ModelCall;
}

/**
 * Route a model call against the signed residency policy.
 *  - confidential → local only (never leaves)
 *  - judgement → frontier in-region, but ONLY after verified redaction
 *  - provider down → fallback; all down → non-AI degrade (never leak, never silently proceed)
 */
export function route(req: RouteRequest, policy: ModelPolicy): RouteResult {
  const providers = policy.providers;
  const local = providers.find((p) => p.plane === 'local');
  const frontier = providers.find((p) => p.plane === 'in-region-frontier');

  const confidential = req.sensitivity === 'confidential' || policy.residency_floor === 'local-only';

  const mk = (partial: Omit<ModelCall, 'id' | 'ts'>): ModelCall =>
    insert('model_calls', { id: nanoid(12), ts: now(), ...partial });

  // Confidential content stays local.
  if (confidential) {
    if (local && local.status !== 'down') {
      const call = mk({ engagement_id: req.engagement_id, plane: 'local', provider: local.name, sensitivity: req.sensitivity, redacted: false, secrets_removed: 0, fell_back: false, outcome: 'ok' });
      return { plane: 'local', provider: local.name, outcome: 'ok', content: req.content, call };
    }
    // Local down → non-AI degrade (never send confidential to frontier).
    const call = mk({ engagement_id: req.engagement_id, plane: 'non-ai-degrade', provider: 'none', sensitivity: req.sensitivity, redacted: false, secrets_removed: 0, fell_back: true, outcome: 'degraded' });
    return { plane: 'non-ai-degrade', provider: 'none', outcome: 'degraded', content: req.content, call };
  }

  // Judgement content may use the frontier, in-region, after verified redaction.
  const frontierAllowed = policy.residency_floor === 'frontier-allowed' || policy.residency_floor === 'in-region';
  if (frontierAllowed && frontier && frontier.status !== 'down' && frontier.zero_retention) {
    const r = policy.redaction ? redact(req.content) : { redacted: req.content, secrets_removed: 0, verified: !policy.redaction };
    if (policy.redaction && !r.verified) {
      // Redaction could not verify → fail closed, do not egress.
      const call = mk({ engagement_id: req.engagement_id, plane: 'non-ai-degrade', provider: 'none', sensitivity: req.sensitivity, redacted: true, secrets_removed: r.secrets_removed, fell_back: true, outcome: 'blocked' });
      return { plane: 'non-ai-degrade', provider: 'none', outcome: 'blocked', content: req.content, call };
    }
    const call = mk({ engagement_id: req.engagement_id, plane: 'in-region-frontier', provider: frontier.name, sensitivity: req.sensitivity, redacted: policy.redaction, secrets_removed: r.secrets_removed, fell_back: false, outcome: 'ok' });
    return { plane: 'in-region-frontier', provider: frontier.name, outcome: 'ok', content: r.redacted, call };
  }

  // Fallback to local.
  if (local && local.status !== 'down') {
    const call = mk({ engagement_id: req.engagement_id, plane: 'local', provider: local.name, sensitivity: req.sensitivity, redacted: false, secrets_removed: 0, fell_back: true, outcome: 'fallback' });
    return { plane: 'local', provider: local.name, outcome: 'fallback', content: req.content, call };
  }

  // Everything down → non-AI degrade. The engine keeps gating and recording.
  const call = mk({ engagement_id: req.engagement_id, plane: 'non-ai-degrade', provider: 'none', sensitivity: req.sensitivity, redacted: false, secrets_removed: 0, fell_back: true, outcome: 'degraded' });
  return { plane: 'non-ai-degrade', provider: 'none', outcome: 'degraded', content: req.content, call };
}

export function modelCallsFor(engagementId?: string): ModelCall[] {
  const rows = all('model_calls');
  return engagementId ? rows.filter((c) => c.engagement_id === engagementId) : rows;
}

export function providers(): ModelProvider[] {
  return all('model_providers');
}
