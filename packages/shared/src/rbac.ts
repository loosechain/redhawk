// RBAC — the single source of truth, built as data (07_RBAC_Developer_Spec §3/§4).
// "The UI hides, the API decides, the engine refuses." This file is imported by both
// the engine (authoritative enforcement) and the Command Center (mirror).

export const ROLE_KEYS = ['lead', 'approver', 'operator', 'blue', 'viewer', 'admin'] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export const PERMISSIONS = [
  'run',
  'set_obj',
  'define_roe',
  'sign_roe',
  'approve',
  'read_report',
  'read_audit',
  'read_detection',
  'admin',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export interface RoleDef {
  key: RoleKey;
  name: string;
  exists_to: string;
}

export const ROLES: Record<RoleKey, RoleDef> = {
  lead: { key: 'lead', name: 'Engagement Lead', exists_to: 'Plan and run engagements end to end; also carries admin.' },
  approver: { key: 'approver', name: 'White-cell / Approver', exists_to: 'Authorise: co-sign scope and approve high-risk actions. Cannot operate.' },
  operator: { key: 'operator', name: 'Operator', exists_to: 'Run the engine and set objectives. Cannot sign scope or approve.' },
  blue: { key: 'blue', name: 'Blue-team / SOC', exists_to: 'Read the detection overlay and scorecard, annotate detections. No offensive control.' },
  viewer: { key: 'viewer', name: 'Viewer / Auditor', exists_to: 'Read reports; read and export the audit log and evidence. No run control.' },
  admin: { key: 'admin', name: 'Administrator', exists_to: 'Users and RBAC, integrations, model and residency, tool catalog, tenant settings.' },
};

export interface PermissionDef {
  key: Permission;
  allows: string;
  notes?: string;
}

export const PERMISSION_CATALOG: Record<Permission, PermissionDef> = {
  run: { key: 'run', allows: 'Start, pause, stop and drive a live run; open the Engine console', notes: 'The act of operating the engine.' },
  set_obj: { key: 'set_obj', allows: 'Create an engagement; set and edit objectives and adversary profile' },
  define_roe: { key: 'define_roe', allows: 'Author scope and rules of engagement', notes: 'Authoring only, not activating.' },
  sign_roe: { key: 'sign_roe', allows: 'Co-sign a scope (one signature of two)', notes: 'Dual control + step-up MFA.' },
  approve: { key: 'approve', allows: 'Approve or reject a single high-risk / destructive live action', notes: 'MFA; cannot approve own action.' },
  read_report: { key: 'read_report', allows: 'Read findings, test-cases, evidence, reports', notes: 'The baseline read grant.' },
  read_audit: { key: 'read_audit', allows: 'Read and export the audit log and the evidence chain', notes: 'For independent audit.' },
  read_detection: { key: 'read_detection', allows: 'Read the detection overlay and purple-team scorecard; annotate detections', notes: 'Annotation is Blue/SOC + Lead only.' },
  admin: { key: 'admin', allows: 'Users/RBAC, integrations, model and residency, tool catalog, tenant, retention, licensing' },
};

// The Section 4 matrix, as literal config. Seed the six built-in roles from this.
export const ROLE_PERMISSIONS: Record<RoleKey, Permission[]> = {
  lead: ['run', 'set_obj', 'define_roe', 'sign_roe', 'read_report', 'read_audit', 'read_detection', 'admin'],
  approver: ['sign_roe', 'approve', 'read_report', 'read_audit', 'read_detection'],
  operator: ['run', 'set_obj', 'read_report', 'read_detection'],
  blue: ['read_report', 'read_detection'],
  viewer: ['read_report', 'read_audit', 'read_detection'],
  admin: ['read_report', 'read_audit', 'admin'],
};

// Permissions that demand step-up MFA + nonce + distinct-signer (Section 7).
export const STEP_UP_PERMISSIONS: Permission[] = ['sign_roe', 'approve'];

/** Resolve a role to its permission set. Custom roles pass their own permission list. */
export function permissionsForRole(role: RoleKey, customPermissions?: Permission[]): Permission[] {
  if (customPermissions) return customPermissions;
  return ROLE_PERMISSIONS[role] ?? [];
}

export function roleHasPermission(role: RoleKey, permission: Permission, customPermissions?: Permission[]): boolean {
  return permissionsForRole(role, customPermissions).includes(permission);
}

/** HALT is not a permission: it is available to any sign_roe holder (lead or approver). */
export function canHalt(role: RoleKey): boolean {
  return roleHasPermission(role, 'sign_roe');
}
