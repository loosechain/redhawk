// M8 — immutable, exportable audit log. Every governed decision (allow or deny) is
// written here. detail_hash chains into the evidence spine. CSV export is injection-safe.

import { nanoid } from 'nanoid';
import type { AuditEntry, Principal } from '@redhawk/shared';
import { all, insert } from '../store/db.js';
import { chain, GENESIS, now, sha256 } from './hash.js';

/** Canonical, fixed-order serialization so the chain re-derives identically on verify. */
function canonical(r: Omit<AuditEntry, 'id' | 'detail_hash'>): string {
  return JSON.stringify([
    r.tenant_id, r.engagement_id ?? null, r.principal_id, r.principal_name,
    r.decision, r.category, r.permission ?? null, r.resource_type,
    r.resource_id ?? null, r.detail, r.ts,
  ]);
}

export function record(entry: Omit<AuditEntry, 'id' | 'ts' | 'detail_hash'>): AuditEntry {
  const rows = all('audit');
  const prev = rows.length ? rows[rows.length - 1]!.detail_hash : GENESIS;
  const ts = now();
  const base = canonical({ ...entry, ts });
  const row: AuditEntry = { id: nanoid(12), ts, detail_hash: chain(prev, base), ...entry };
  return insert('audit', row);
}

/** Convenience wrappers. */
export function auditAllow(p: Principal, category: AuditEntry['category'], resource_type: string, detail: string, extra: Partial<AuditEntry> = {}): AuditEntry {
  return record({
    tenant_id: p.tenant_id, principal_id: p.user_id, principal_name: p.display_name,
    decision: 'allow', category, resource_type, detail, ...extra,
  });
}

export function auditDeny(p: Principal, category: AuditEntry['category'], resource_type: string, detail: string, extra: Partial<AuditEntry> = {}): AuditEntry {
  return record({
    tenant_id: p.tenant_id, principal_id: p.user_id, principal_name: p.display_name,
    decision: 'deny', category, resource_type, detail, ...extra,
  });
}

export function auditEvent(p: Pick<Principal, 'tenant_id' | 'user_id' | 'display_name'>, category: AuditEntry['category'], resource_type: string, detail: string, extra: Partial<AuditEntry> = {}): AuditEntry {
  return record({
    tenant_id: p.tenant_id, principal_id: p.user_id, principal_name: p.display_name,
    decision: 'event', category, resource_type, detail, ...extra,
  });
}

/** CSV-injection-safe: prefix any cell starting with = + - @ with a single quote. */
function csvCell(value: unknown): string {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: AuditEntry[]): string {
  const header = ['ts', 'principal', 'decision', 'category', 'permission', 'resource_type', 'resource_id', 'detail', 'detail_hash'];
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push([
      r.ts, r.principal_name, r.decision, r.category, r.permission ?? '',
      r.resource_type, r.resource_id ?? '', r.detail, r.detail_hash,
    ].map(csvCell).join(','));
  }
  return lines.join('\n');
}

export function verifyAuditChain(): { ok: boolean; broken_at?: number } {
  const rows = all('audit');
  let prev = GENESIS;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    const base = canonical(r);
    if (chain(prev, base) !== r.detail_hash) return { ok: false, broken_at: i };
    prev = r.detail_hash;
  }
  return { ok: true };
}
