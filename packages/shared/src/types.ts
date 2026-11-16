// Domain types — the Engine API contract, shared by engine and Command Center.
// Records are tenant-scoped end to end (04_Architecture_Paper §7).

import type { Permission, RoleKey } from './rbac.js';

export type ID = string;
export type ISO = string; // UTC ISO-8601 timestamp

// ---------------------------------------------------------------------------
// Identity & tenancy
// ---------------------------------------------------------------------------

export interface Tenant {
  id: ID;
  name: string;
  residency_floor: string; // e.g. "in-region" — a session may only tighten this
}

export interface TenantSettings {
  tenant_id: ID;
  brand_name: string; // white-label display name
  accent_hex: string; // brand accent colour (semantic state colours are never rebranded)
  retention_days: number; // evidence/audit retention/purge policy
  license_tier: 'standard' | 'enterprise' | 'sovereign';
  license_seats: number;
  license_expiry: string; // YYYY-MM-DD
}

export interface User {
  id: ID;
  tenant_id: ID;
  email: string;
  display_name: string;
  role: RoleKey;
  custom_permissions?: Permission[]; // present only for custom roles
  status: 'active' | 'suspended';
}

export interface Principal {
  user_id: ID;
  tenant_id: ID;
  email: string;
  display_name: string;
  role: RoleKey;
  permissions: Permission[];
}

export interface SessionToken {
  token: string;
  user: Omit<User, 'custom_permissions'> & { permissions: Permission[] };
  issued_at: ISO;
  idle_expires_at: ISO; // 8h idle
  absolute_expires_at: ISO; // 12h absolute
}

// ---------------------------------------------------------------------------
// Engagement, objectives, adversary profile
// ---------------------------------------------------------------------------

export type EngagementStatus =
  | 'draft'
  | 'scoping'
  | 'roe_pending'
  | 'armed'
  | 'running'
  | 'paused'
  | 'review'
  | 'reporting'
  | 'retest'
  | 'closed';

export interface Engagement {
  id: ID;
  tenant_id: ID;
  name: string;
  client: string;
  status: EngagementStatus;
  methodology: 'red-team' | 'pentest'; // red-team is the bank default
  created_at: ISO;
  created_by: ID;
  adversary_profile?: AdversaryProfile;
  summary?: string;
}

export interface AdversaryProfile {
  id: ID;
  name: string; // named actor or threat hypothesis, e.g. "FIN7"
  hypothesis: string;
  ttp_focus: string[]; // technique ids of interest
}

export type ObjectiveStatus = 'pending' | 'in_progress' | 'reached' | 'blocked' | 'failed';

export interface Objective {
  id: ID;
  engagement_id: ID;
  title: string; // e.g. "Reach the payment switch"
  success_criteria: string; // e.g. "Read /etc/payment.conf on PAY-SW-01"
  target_hint?: string;
  status: ObjectiveStatus;
  progress: number; // 0..1
}

// ---------------------------------------------------------------------------
// Rules of Engagement (the signed, frozen policy) + sign-offs (M1 + M8)
// ---------------------------------------------------------------------------

export interface ScopeRule {
  kind: 'cidr' | 'host' | 'domain' | 'url';
  value: string;
  effect: 'include' | 'exclude';
}

export interface RoEPolicy {
  id: ID;
  engagement_id: ID;
  version: number;
  status: 'draft' | 'signed' | 'frozen' | 'void';
  scope: ScopeRule[]; // must be bounded (no empty, no catch-all)
  technique_allow: string[]; // technique globs, e.g. "T1*", "T1190"
  technique_deny: string[];
  windows: ExecutionWindow[];
  destructive_requires_approval: boolean;
  enabled_tools: ID[]; // tool ids enabled for THIS engagement (two-level: integrated → enabled)
  enabled_siem: ID[];
  created_by: ID;
  created_at: ISO;
  frozen_at?: ISO;
  diff?: string; // human-readable diff vs previous version
}

export interface ExecutionWindow {
  start: string; // "22:00"
  end: string; // "04:00"
  tz: string; // "Asia/Kolkata"
}

export interface SignOff {
  id: ID;
  resource_type: 'roe' | 'action';
  resource_id: ID;
  resource_version: number | string;
  signer_id: ID;
  signer_name: string;
  nonce: string; // server-issued, single-use
  mfa_verified_at: ISO;
  created_at: ISO;
}

// ---------------------------------------------------------------------------
// Run control, actions, OPSEC (M2/M3/M4/M5)
// ---------------------------------------------------------------------------

export type RunPhase = 'idle' | 'planning' | 'running' | 'paused' | 'awaiting_approval' | 'halted' | 'complete';

export interface RunState {
  engagement_id: ID;
  phase: RunPhase;
  started_at?: ISO;
  updated_at: ISO;
  current_objective_id?: ID;
  action_count: number;
  denied_count: number;
  opsec: OpsecState;
  halted_reason?: string;
}

export interface OpsecState {
  noise_budget: number; // total budget units
  noise_used: number;
  profile: 'loud' | 'balanced' | 'low-and-slow';
  rate_per_min: number;
}

export type ActionVerdict = 'allowed' | 'denied' | 'awaiting_approval' | 'approved' | 'rejected';

export interface Action {
  id: ID;
  engagement_id: ID;
  seq: number;
  ts: ISO;
  objective_id?: ID;
  agent: string; // which specialist "agent" ran it, e.g. "internal-network"
  tool: string; // tool name
  command: string; // the command/summary (hover detail in UI)
  target: string;
  resolved_ips?: string[]; // resolve-before-match
  technique: string; // ATT&CK technique id (M3)
  tactic: string; // tactic id
  verdict: ActionVerdict;
  deny_reason?: string;
  destructive: boolean;
  noise: number; // OPSEC cost
  output_summary?: string;
  evidence_ids: ID[];
  // CC-side detection overlay is joined by action id, not stored on the engine action.
}

// ---------------------------------------------------------------------------
// Findings, evidence, test-cases (M5/M6)
// ---------------------------------------------------------------------------

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'positive';
export type DetectionOutcome = 'prevented' | 'detected' | 'missed' | 'pending';

export interface Finding {
  id: ID;
  engagement_id: ID;
  title: string;
  category: string; // e.g. "Web & API", "Cloud", "Internal Network / AD", "AI red-team"
  severity: Severity;
  asset: string;
  technique: string;
  business_impact: string;
  recommendation: string;
  compliance_tags: string[]; // PCI DSS, ISO 27001, OWASP, ATT&CK
  evidence_ids: ID[];
  detection_outcome: DetectionOutcome; // reached-and-missed grades worse
  status: 'open' | 'triaged' | 'confirmed' | 'duplicate' | 'remediated';
  retest?: RetestState;
  created_at: ISO;
}

export interface RetestState {
  state: 'open' | 'retest-pass' | 'retest-fail';
  retest_date?: ISO;
  note?: string;
}

export interface Evidence {
  id: ID;
  engagement_id: ID;
  seq: number;
  action_id?: ID;
  finding_id?: ID;
  kind: 'screenshot' | 'log' | 'pcap' | 'file' | 'command-output' | 'http';
  label: string;
  sha256: string; // hash of the raw bytes at capture
  prev_hash: string; // hash chain link
  chain_hash: string; // hash(prev_hash + sha256 + metadata) — breaks on edit/reorder/delete
  size_bytes: number;
  captured_at: ISO;
  // raw bytes live in bank-controlled object storage; here we keep a local stand-in ref
  storage_ref: string;
}

export interface EvidenceManifest {
  engagement_id: ID;
  count: number;
  manifest_hash: string; // the single hash the report cites
  sealed_at: ISO;
}

export interface VerifyResult {
  ok: boolean;
  checked: number;
  broken_at?: number; // seq where the chain first fails
  reason?: string;
  manifest_hash: string;
}

export type TestCaseResult = 'pass' | 'fail' | 'blocked';

export interface TestCase {
  id: ID;
  engagement_id: ID;
  control: string;
  technique: string;
  result: TestCaseResult; // pass = prevented or detected, fail = reached and missed
  repro_steps: string[];
  evidence_ids: ID[];
  action_id?: ID;
}

// ---------------------------------------------------------------------------
// Audit (M8)
// ---------------------------------------------------------------------------

export interface AuditEntry {
  id: ID;
  tenant_id: ID;
  engagement_id?: ID;
  ts: ISO;
  principal_id: ID;
  principal_name: string;
  decision: 'allow' | 'deny' | 'event';
  category: 'rbac' | 'gate' | 'signoff' | 'model' | 'detection' | 'tool' | 'run' | 'admin';
  permission?: Permission;
  resource_type: string;
  resource_id?: ID;
  detail: string;
  detail_hash: string; // chains into the evidence spine
}

// ---------------------------------------------------------------------------
// Model & residency (M7)
// ---------------------------------------------------------------------------

export interface ModelPolicy {
  tenant_id: ID;
  residency_floor: 'local-only' | 'in-region' | 'frontier-allowed';
  redaction: boolean;
  fail_closed: boolean;
  providers: ModelProvider[];
}

export interface ModelProvider {
  id: ID;
  name: string;
  plane: 'local' | 'in-region-frontier';
  status: 'up' | 'degraded' | 'down';
  zero_retention: boolean;
}

export interface ModelCall {
  id: ID;
  engagement_id?: ID;
  ts: ISO;
  plane: 'local' | 'in-region-frontier' | 'non-ai-degrade';
  provider: string;
  sensitivity: 'confidential' | 'judgement';
  redacted: boolean;
  secrets_removed: number;
  fell_back: boolean;
  outcome: 'ok' | 'fallback' | 'degraded' | 'blocked';
}

// ---------------------------------------------------------------------------
// Tools (M9) — two-level integrate-then-enable
// ---------------------------------------------------------------------------

export interface Tool {
  id: ID;
  name: string; // e.g. "nmap", "CobaltStrike", "sqlmap"
  category: string;
  source: 'native' | 'bolt' | 'mcp' | 'hook';
  manifest: ToolManifest;
  integrated: boolean; // INTEGRATED at admin level in the registry
  credential_ref?: string; // stored by reference, never inline
}

export interface ToolManifest {
  technique: string; // declared ATT&CK technique
  target_arg: string; // which argument is the target
  destructive: boolean;
}

// ---------------------------------------------------------------------------
// CC-side detection (never an engine endpoint) — kept here for the typed client
// ---------------------------------------------------------------------------

export interface DetectionSignal {
  id: ID;
  engagement_id: ID;
  source: string; // Splunk, Sentinel, ...
  fired_at: ISO;
  technique: string;
  target: string;
  matched_action_id?: ID;
}

export interface DetectionAnnotation {
  action_id: ID;
  seen: boolean;
  triaged: boolean;
  response_action?: string;
  response_at?: ISO;
  analyst_id: ID;
}

export interface ScheduledRun {
  id: ID;
  tenant_id: ID;
  engagement_id: ID;
  name: string;
  start_date: string; // YYYY-MM-DD
  time: string; // HH:MM
  tz: string;
  recurrence: 'once' | 'daily' | 'weekly' | 'monthly';
  enabled: boolean;
  created_by: string;
  created_at: ISO;
  last_run_at?: ISO;
  last_status?: 'ok' | 'blocked' | 'running';
  last_detail?: string;
}

export interface ReportNarrative {
  engagement_id: ID;
  body: string;
  updated_at: ISO;
  updated_by: string;
}

export interface Template {
  id: ID;
  tenant_id: ID;
  kind: 'scope' | 'objectives' | 'report';
  name: string;
  description: string;
  // scope: { scope, technique_allow, technique_deny, windows, enabled_tools }
  // objectives: { objectives: {title, success_criteria}[] }
  // report: { sections: string[] }
  payload: Record<string, unknown>;
}

export type SiemKind = 'Splunk' | 'Microsoft Sentinel' | 'Elastic' | 'CrowdStrike' | 'QRadar' | 'Webhook';

export interface SiemConnector {
  id: ID;
  tenant_id: ID;
  kind: SiemKind;
  name: string;
  endpoint: string;
  credential_ref: string; // secret-manager handle, never inline
  index_query: string; // index/query/field map
  field_map: string;
  mode: 'push' | 'pull';
  status: 'configured' | 'untested' | 'error';
  last_tested_at?: ISO;
  enabled_engagements: ID[]; // two-level: integrated at admin, enabled per engagement
}

export interface ReportSnapshot {
  id: ID;
  engagement_id: ID;
  version: number;
  created_at: ISO;
  created_by: string;
  totals: { findings: number; critical: number; high: number };
  detection: { prevented: number; detected: number; missed: number; mttd_seconds: number | null; response_seconds: number | null };
  manifest_hash: string;
  note?: string;
}

export interface ReportComment {
  id: ID;
  engagement_id: ID;
  author_id: ID;
  author_name: string;
  section: string; // e.g. "findings", "detection", "roadmap"
  body: string;
  resolved: boolean;
  created_at: ISO;
}

export interface Scorecard {
  engagement_id: ID;
  prevented: number;
  detected: number;
  missed: number;
  mttd_seconds: number | null;
  response_seconds: number | null;
  coverage: { tactic: string; detected: number; total: number }[];
}
