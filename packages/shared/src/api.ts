// The canonical Engine API surface (Engine PRD §4). Both sides reference these
// so no screen can point at an orphan endpoint. CC-side-only endpoints are marked.

export const API_VERSION = 'v1';

export const ENGINE_ENDPOINTS = {
  // Engagement & objectives
  engagements: 'GET /engagement',
  createEngagement: 'POST /engagement',
  engagement: 'GET /engagement/:id',
  createObjective: 'POST /engagement/:id/objective',
  objectives: 'GET /engagement/:id/objectives',
  // Attack path (M2 planner frontier)
  attackpath: 'GET /attackpath',
  // Rules of Engagement (M1 + M8)
  roeActivate: 'POST /roe/activate',
  roePolicy: 'GET /roe/policy',
  deconflictHalt: 'POST /deconflict/halt',
  // Run & action feeds
  runControl: 'POST /run/control',
  runState: 'GET /run/state',
  runStream: 'WS /run/stream',
  runActions: 'GET /run/actions',
  opsec: 'GET /engagement/:id/opsec',
  // Findings & evidence (M5)
  findings: 'GET /findings',
  evidencePost: 'POST /evidence',
  evidence: 'GET /evidence',
  evidenceVerify: 'GET /evidence/verify',
  evidenceManifest: 'GET /evidence/manifest',
  evidencePurge: 'POST /evidence/purge',
  // Reporting (M6)
  reportOffence: 'GET /report/offence',
  reportTestcases: 'GET /report/testcases',
  // Audit (M8)
  audit: 'GET /audit',
  auditExport: 'GET /audit/export',
  // Model & residency (M7)
  modelPolicyGet: 'GET /model/policy',
  modelPolicySet: 'POST /model/policy',
  modelCalls: 'GET /model/calls',
  modelProviders: 'GET /model/providers',
  // Tools (M9)
  toolsList: 'POST /tools/list',
  toolsRegister: 'POST /tools/register',
  toolsDisable: 'POST /tools/disable',
  toolsTest: 'POST /tools/test',
} as const;

// Explicitly CC-side (never an engine endpoint): dashboards (aggregation),
// SIEM ingest (POST /ingest/siem), ticketing (POST /tickets), detection
// correlation, scorecard, report assembly, retest.
export const CC_SIDE_ENDPOINTS = {
  ingestSiem: 'POST /ingest/siem',
  tickets: 'POST /tickets',
} as const;

// Request bodies / shapes used by the typed client.
export interface LoginRequest {
  email: string;
  password: string;
}

export interface StepUpRequest {
  // Simulated step-up: the user re-confirms; the server issues a single-use nonce.
  reason: string;
}

export interface StepUpResponse {
  nonce: string;
  expires_at: string; // 5-minute freshness window
}

export interface ActivateRoERequest {
  policy_id: string;
  nonce: string; // the signer's step-up nonce
}

export interface RunControlRequest {
  engagement_id: string;
  command: 'start' | 'pause' | 'stop';
}

export interface ApprovalDecisionRequest {
  action_id: string;
  decision: 'approve' | 'reject';
  nonce: string;
}

export interface ApiError {
  error: string; // non-leaking envelope: stable code, never an internal message/stack
  code: string;
  request_id: string;
}

// Live stream frames (WS /run/stream)
export type StreamFrame =
  | { type: 'action'; action: import('./types.js').Action }
  | { type: 'runstate'; state: import('./types.js').RunState }
  | { type: 'objective'; objective: import('./types.js').Objective }
  | { type: 'approval'; action: import('./types.js').Action }
  | { type: 'finding'; finding: import('./types.js').Finding }
  | { type: 'detection'; action_id: string; outcome: import('./types.js').DetectionOutcome; latency_s: number }
  | { type: 'halt'; reason: string };
