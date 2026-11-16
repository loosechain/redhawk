// Session & principal context. No SSO/AD in this build: local login over seeded users,
// password checked against a seeded value. Identity → role → permissions resolved
// server-side (never read permissions from the token). Session: 8h idle / 12h absolute.

import { nanoid } from 'nanoid';
import type { FastifyRequest } from 'fastify';
import type { Permission, Principal, User } from '@redhawk/shared';
import { permissionsForRole } from '@redhawk/shared';
import { find } from './store/db.js';

const IDLE_MS = 8 * 60 * 60 * 1000;
const ABSOLUTE_MS = 12 * 60 * 60 * 1000;

interface Session {
  token: string;
  user_id: string;
  issued_at: number;
  last_seen: number;
}

const sessions = new Map<string, Session>();

// Seeded, per-user password (stand-in for the IdP). Same demo password for all users.
export const DEMO_PASSWORD = 'redhawk';

export function login(email: string, password: string): { token: string; user: User } | null {
  const user = find('users', (u) => u.email.toLowerCase() === email.toLowerCase());
  if (!user || user.status !== 'active') return null;
  if (password !== DEMO_PASSWORD) return null;
  const token = nanoid(32);
  const t = Date.now();
  sessions.set(token, { token, user_id: user.id, issued_at: t, last_seen: t });
  return { token, user };
}

export function logout(token: string): void {
  sessions.delete(token);
}

export function principalFromToken(token: string | undefined): Principal | null {
  if (!token) return null;
  const s = sessions.get(token);
  if (!s) return null;
  const nowMs = Date.now();
  if (nowMs - s.issued_at > ABSOLUTE_MS || nowMs - s.last_seen > IDLE_MS) {
    sessions.delete(token);
    return null;
  }
  s.last_seen = nowMs;
  const user = find('users', (u) => u.id === s.user_id);
  if (!user || user.status !== 'active') return null;
  const permissions: Permission[] = permissionsForRole(user.role, user.custom_permissions);
  return {
    user_id: user.id,
    tenant_id: user.tenant_id,
    email: user.email,
    display_name: user.display_name,
    role: user.role,
    permissions,
  };
}

export function tokenFromRequest(req: FastifyRequest): string | undefined {
  const auth = req.headers['authorization'];
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7);
  return undefined;
}

export function principalFromRequest(req: FastifyRequest): Principal | null {
  return principalFromToken(tokenFromRequest(req));
}
