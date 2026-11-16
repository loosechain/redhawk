import { createHash, randomBytes } from 'node:crypto';

export function sha256(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

/** Chain link: hash(prev_hash || payload). Any edit/reorder/delete breaks it. */
export function chain(prevHash: string, payload: string): string {
  return sha256(`${prevHash}\u0000${payload}`);
}

export const GENESIS = '0'.repeat(64);

export function nonce(): string {
  return randomBytes(18).toString('base64url');
}

export function now(): string {
  return new Date().toISOString();
}
