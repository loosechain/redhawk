// M8 — RBAC authorization. "No permission, 403." The API decides; this is the gate.
// Dual-control, separation of duties and step-up live in signoff.ts.

import { permissionsForRole, STEP_UP_PERMISSIONS, type Permission } from '@redhawk/shared';
import type { Principal } from '@redhawk/shared';

export class AuthzError extends Error {
  constructor(public code: 'forbidden' | 'step_up_required', message: string) {
    super(message);
    this.name = 'AuthzError';
  }
}

export function hasPermission(principal: Principal, permission: Permission): boolean {
  return principal.permissions.includes(permission);
}

export function requiresStepUp(permission: Permission): boolean {
  return STEP_UP_PERMISSIONS.includes(permission);
}

/** Resolve a user's role to permissions (never read permissions from the token). */
export function resolvePermissions(role: Principal['role'], custom?: Permission[]): Permission[] {
  return permissionsForRole(role, custom);
}
