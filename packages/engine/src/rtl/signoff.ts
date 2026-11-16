// M8 — dual control, separation of duties, step-up MFA, replay protection.
// Hard rules enforced server-side:
//  - signing a scope needs two DIFFERENT people
//  - an operator cannot approve their own action
//  - sign/approve require fresh step-up MFA (simulated confirm in this build)
//  - each sign-off is bound to a single-use nonce + the exact resource version
//  - changing a signed scope voids the signatures

import { nanoid } from 'nanoid';
import type { Principal, SignOff } from '@redhawk/shared';
import { all, filter, insert } from '../store/db.js';
import { nonce as makeNonce, now } from './hash.js';

const STEP_UP_WINDOW_MS = 5 * 60 * 1000; // 5-minute freshness window

interface ActiveNonce {
  nonce: string;
  user_id: string;
  issued_at: number;
  used: boolean;
  reason: string;
}

// In-memory nonce store (single-use, short-lived). A captured nonce cannot be replayed.
const nonces = new Map<string, ActiveNonce>();

/** Simulated step-up: user re-confirms, server issues a single-use, 5-minute nonce. */
export function issueStepUp(principal: Principal, reason: string): { nonce: string; expires_at: string } {
  const n = makeNonce();
  nonces.set(n, { nonce: n, user_id: principal.user_id, issued_at: Date.now(), used: false, reason });
  return { nonce: n, expires_at: new Date(Date.now() + STEP_UP_WINDOW_MS).toISOString() };
}

export class SignOffError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'SignOffError';
  }
}

/** Consume a nonce: must exist, belong to this principal, be fresh, and unused. */
function consumeNonce(principal: Principal, nonce: string): ActiveNonce {
  const n = nonces.get(nonce);
  if (!n) throw new SignOffError('bad_nonce', 'step-up nonce not recognised');
  if (n.user_id !== principal.user_id) throw new SignOffError('bad_nonce', 'nonce belongs to a different principal');
  if (n.used) throw new SignOffError('replay', 'nonce already used (replay blocked)');
  if (Date.now() - n.issued_at > STEP_UP_WINDOW_MS) throw new SignOffError('stale', 'step-up expired (5-minute window)');
  n.used = true;
  return n;
}

export interface SignResult {
  signoff: SignOff;
  fully_signed: boolean;
  signatures: number;
}

/**
 * Add one signature to a RoE version. Enforces two-distinct-signers and nonce replay
 * protection. Returns whether the policy is now fully signed (2 of 2).
 */
export function signRoE(principal: Principal, roeId: string, version: number, nonce: string): SignResult {
  consumeNonce(principal, nonce);

  const existing = filter('signoffs', (s) => s.resource_type === 'roe' && s.resource_id === roeId && s.resource_version === version);
  if (existing.some((s) => s.signer_id === principal.user_id)) {
    throw new SignOffError('duplicate_signer', 'the same person cannot provide both scope signatures');
  }

  const row: SignOff = {
    id: nanoid(12),
    resource_type: 'roe',
    resource_id: roeId,
    resource_version: version,
    signer_id: principal.user_id,
    signer_name: principal.display_name,
    nonce,
    mfa_verified_at: now(),
    created_at: now(),
  };
  insert('signoffs', row);
  const signatures = existing.length + 1;
  return { signoff: row, fully_signed: signatures >= 2, signatures };
}

/** Approve/reject a destructive action. The approver must differ from the triggerer. */
export function approveAction(principal: Principal, actionId: string, triggeredBy: string, nonce: string): SignOff {
  if (principal.user_id === triggeredBy) {
    throw new SignOffError('self_approval', 'an operator cannot approve their own action');
  }
  consumeNonce(principal, nonce);
  const row: SignOff = {
    id: nanoid(12),
    resource_type: 'action',
    resource_id: actionId,
    resource_version: actionId,
    signer_id: principal.user_id,
    signer_name: principal.display_name,
    nonce,
    mfa_verified_at: now(),
    created_at: now(),
  };
  return insert('signoffs', row);
}

export function signaturesFor(roeId: string, version: number): SignOff[] {
  return filter('signoffs', (s) => s.resource_type === 'roe' && s.resource_id === roeId && s.resource_version === version);
}

/** Bounded-scope guard: changing a signed scope voids its signatures. */
export function voidSignatures(roeId: string, version: number): void {
  const rows = all('signoffs');
  for (let i = rows.length - 1; i >= 0; i--) {
    const s = rows[i]!;
    if (s.resource_type === 'roe' && s.resource_id === roeId && s.resource_version === version) rows.splice(i, 1);
  }
}
