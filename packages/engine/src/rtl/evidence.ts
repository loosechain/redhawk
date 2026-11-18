// M5 — action log + tamper-evident evidentiary spine + test-case register.
// Every artifact is SHA-256 hashed at capture and sealed into a hash chain where any
// later edit, reorder, or deletion breaks verification. The report cites one manifest hash.

import { nanoid } from 'nanoid';
import type { Evidence, EvidenceManifest, TestCase, VerifyResult } from '@redhawk/shared';
import { filter, insert, remove } from '../store/db.js';
import { chain, GENESIS, now, sha256 } from './hash.js';

export interface CaptureInput {
  engagement_id: string;
  action_id?: string;
  finding_id?: string;
  kind: Evidence['kind'];
  label: string;
  bytes: string | Buffer; // raw bytes at capture (stand-in for bank object storage)
}

/** The payload that the chain commits to. Changing any of it breaks verification. */
function evidencePayload(e: Omit<Evidence, 'chain_hash'>): string {
  return JSON.stringify([e.seq, e.engagement_id, e.action_id ?? null, e.kind, e.label, e.sha256, e.prev_hash, e.captured_at]);
}

export function captureEvidence(input: CaptureInput): Evidence {
  const chainRows = filter('evidence', (e) => e.engagement_id === input.engagement_id);
  const seq = chainRows.length + 1;
  const prev = chainRows.length ? chainRows[chainRows.length - 1]!.chain_hash : GENESIS;
  const buf = typeof input.bytes === 'string' ? Buffer.from(input.bytes) : input.bytes;
  const digest = sha256(buf);
  const partial: Omit<Evidence, 'chain_hash'> = {
    id: nanoid(12),
    engagement_id: input.engagement_id,
    seq,
    action_id: input.action_id,
    finding_id: input.finding_id,
    kind: input.kind,
    label: input.label,
    sha256: digest,
    prev_hash: prev,
    size_bytes: buf.length,
    captured_at: now(),
    storage_ref: `local://evidence/${input.engagement_id}/${seq}`,
  };
  const row: Evidence = { ...partial, chain_hash: chain(prev, evidencePayload(partial)) };
  return insert('evidence', row);
}

export function evidenceFor(engagementId: string): Evidence[] {
  return filter('evidence', (e) => e.engagement_id === engagementId).sort((a, b) => a.seq - b.seq);
}

/** Verify the chain: recompute every link; report the first break. */
export function verifyChain(engagementId: string): VerifyResult {
  const rows = evidenceFor(engagementId);
  let prev = GENESIS;
  for (const e of rows) {
    if (e.prev_hash !== prev) {
      return { ok: false, checked: rows.length, broken_at: e.seq, reason: 'prev_hash mismatch (reorder or deletion)', manifest_hash: manifestHash(rows) };
    }
    const recomputed = chain(prev, evidencePayload(e));
    if (recomputed !== e.chain_hash) {
      return { ok: false, checked: rows.length, broken_at: e.seq, reason: 'chain_hash mismatch (artifact edited)', manifest_hash: manifestHash(rows) };
    }
    prev = e.chain_hash;
  }
  return { ok: true, checked: rows.length, manifest_hash: manifestHash(rows) };
}

function manifestHash(rows: Evidence[]): string {
  const last = rows.length ? rows[rows.length - 1]!.chain_hash : GENESIS;
  return sha256(`manifest\u0000${rows.length}\u0000${last}`);
}

export function manifest(engagementId: string): EvidenceManifest {
  const rows = evidenceFor(engagementId);
  return { engagement_id: engagementId, count: rows.length, manifest_hash: manifestHash(rows), sealed_at: now() };
}

/**
 * Retention purge. Removes evidence rows matching `predicate` and returns the count removed.
 * The caller scopes the predicate (by engagement, or tenant-wide older than retention_days);
 * enforcing retention is a deliberate, audited admin action, not an automatic deletion.
 */
export function purgeEvidence(predicate: (e: Evidence) => boolean): number {
  return remove('evidence', predicate);
}

// ---- test-case register ----------------------------------------------------

export function recordTestCase(tc: Omit<TestCase, 'id'>): TestCase {
  const row: TestCase = { id: nanoid(12), ...tc };
  return insert('testcases', row);
}

export function testCasesFor(engagementId: string): TestCase[] {
  return filter('testcases', (t) => t.engagement_id === engagementId);
}
