// Typed Engine API client. The CC only knows the API's endpoints, never engine internals.
import type {
  Action, AuditEntry, Engagement, Evidence, EvidenceManifest, Finding, ModelCall, ModelProvider,
  Objective, Principal, ReportComment, ReportNarrative, ReportSnapshot, RoEPolicy, RunState, Scorecard,
  ScheduledRun, SiemConnector, SignOff, Template, TenantSettings, TestCase, Tool, VerifyResult,
} from '@redhawk/shared';
import type { DetectionOutcome, DetectionAnnotation } from '@redhawk/shared';
import type { AttackPathView } from './types.js';

export interface EngineToolStatus { name: string; present: boolean; path?: string }
export interface EngineStatus {
  source: 'scripted' | 'cyberstrike';
  cyberstrike: {
    bridge: boolean; distro: string; cli: boolean; version?: string; node?: string;
    tools: EngineToolStatus[]; installed: number; missing: number; ok: boolean; error?: string;
  };
}

export interface DetectionActionRow {
  action: { id: string; seq: number; tool: string; target: string; technique: string; tactic: string; ts: string };
  outcome: DetectionOutcome;
  latency_s: number;
  annotation?: DetectionAnnotation;
}

let token: string | null = localStorage.getItem('rh_token');
export function setToken(t: string | null) { token = t; if (t) localStorage.setItem('rh_token', t); else localStorage.removeItem('rh_token'); }
export function getToken() { return token; }

const BASE = '/v1';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ct = res.headers.get('content-type') ?? '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const code = (data && typeof data === 'object' && 'code' in data) ? (data as { code: string }).code : String(res.status);
    const msg = (data && typeof data === 'object' && 'error' in data) ? (data as { error: string }).error : res.statusText;
    throw new ApiError(res.status, code, msg);
  }
  return data as T;
}

export const api = {
  // auth
  login: (email: string, password: string) => req<{ token: string; user: Principal }>('POST', '/auth/login', { email, password }),
  me: () => req<Principal>('GET', '/auth/me'),
  logout: () => req('POST', '/auth/logout'),
  stepUp: (reason: string) => req<{ nonce: string; expires_at: string }>('POST', '/auth/stepup', { reason }),
  users: () => req<{ id: string; email: string; display_name: string; role: string }[]>('GET', '/auth/users'),

  // real engine (M9) health — CyberStrike + its 22 tools, probed across the WSL boundary
  engineStatus: () => req<EngineStatus>('GET', '/engine/status'),

  // engagements & objectives
  engagements: () => req<Engagement[]>('GET', '/engagement'),
  engagement: (id: string) => req<Engagement>('GET', `/engagement/${id}`),
  createEngagement: (body: { name: string; client: string; summary?: string; adversary?: { name: string; hypothesis: string; ttp_focus?: string[] } }) => req<Engagement>('POST', '/engagement', body),
  objectives: (id: string) => req<Objective[]>('GET', `/engagement/${id}/objectives`),
  setObjective: (id: string, body: Partial<Objective>) => req<Objective>('POST', `/engagement/${id}/objective`, body),
  opsec: (id: string) => req<RunState['opsec']>('GET', `/engagement/${id}/opsec`),

  // attack path
  attackpath: (engagement: string) => req<AttackPathView>('GET', `/attackpath?engagement=${engagement}`),

  // RoE
  roePolicy: (engagement: string) => req<{ policy: RoEPolicy; signatures: SignOff[] }>('GET', `/roe/policy?engagement=${engagement}`),
  defineRoE: (body: Partial<RoEPolicy> & { engagement_id: string }) => req<RoEPolicy>('POST', '/roe/define', body),
  signRoE: (policy_id: string, nonce: string) => req<{ signatures: number; fully_signed: boolean }>('POST', '/roe/sign', { policy_id, nonce }),
  activateRoE: (policy_id: string) => req<RoEPolicy>('POST', '/roe/activate', { policy_id }),
  halt: (engagement_id: string, reason: string) => req<RunState>('POST', '/deconflict/halt', { engagement_id, reason }),

  // run
  runControl: (engagement_id: string, command: 'start' | 'pause' | 'stop') => req<RunState>('POST', '/run/control', { engagement_id, command }),
  runState: (engagement: string) => req<RunState>('GET', `/run/state?engagement=${engagement}`),
  runActions: (engagement: string) => req<Action[]>('GET', `/run/actions?engagement=${engagement}`),
  decideApproval: (engagement_id: string, action_id: string, decision: 'approve' | 'reject', nonce: string) =>
    req<{ ok: boolean }>('POST', '/approvals/decide', { engagement_id, action_id, decision, nonce }),

  // findings & evidence
  findings: (engagement: string) => req<Finding[]>('GET', `/findings?engagement=${engagement}`),
  triage: (id: string, status: string) => req<Finding>('POST', `/findings/${id}/triage`, { status }),
  retest: (id: string, state: string, note?: string) => req<Finding>('POST', `/findings/${id}/retest`, { state, note }),
  evidence: (engagement: string) => req<Evidence[]>('GET', `/evidence?engagement=${engagement}`),
  verifyEvidence: (engagement: string) => req<VerifyResult>('GET', `/evidence/verify?engagement=${engagement}`),
  manifest: (engagement: string) => req<EvidenceManifest>('GET', `/evidence/manifest?engagement=${engagement}`),

  // reporting
  reportOffence: (engagement: string) => req<{ engagement_id: string; generated_at: string; manifest_hash: string; findings: Finding[]; by_severity: Record<string, number>; totals: { findings: number; critical: number; high: number } }>('GET', `/report/offence?engagement=${engagement}`),
  testcases: (engagement: string) => req<TestCase[]>('GET', `/report/testcases?engagement=${engagement}`),
  reportComments: (engagement: string) => req<ReportComment[]>('GET', `/report/comments?engagement=${engagement}`),
  addComment: (engagement_id: string, section: string, body: string) => req<ReportComment>('POST', '/report/comments', { engagement_id, section, body }),
  resolveComment: (id: string) => req<ReportComment>('POST', `/report/comments/${id}/resolve`),

  // audit
  audit: (engagement: string) => req<{ rows: AuditEntry[]; chain: { ok: boolean; broken_at?: number } }>('GET', `/audit?engagement=${engagement}`),
  auditExportUrl: (engagement: string) => `${BASE}/audit/export?engagement=${engagement}`,

  // detection (CC-side)
  scorecard: (engagement: string) => req<Scorecard>('GET', `/detection/scorecard?engagement=${engagement}`),
  detectionActions: (engagement: string) => req<DetectionActionRow[]>('GET', `/detection/actions?engagement=${engagement}`),
  annotate: (action_id: string, body: { seen?: boolean; triaged?: boolean; response_action?: string }) => req('POST', '/detection/annotate', { action_id, ...body }),

  // model (M7)
  modelPolicy: () => req<{ residency_floor: string; redaction: boolean; fail_closed: boolean; providers: ModelProvider[] }>('GET', '/model/policy'),
  modelCalls: (engagement?: string) => req<ModelCall[]>('GET', `/model/calls${engagement ? `?engagement=${engagement}` : ''}`),

  // tools (M9)
  tools: () => req<Tool[]>('POST', '/tools/list', {}),
  registerTool: (body: Record<string, unknown>) => req<Tool>('POST', '/tools/register', body),
  disableTool: (id: string) => req('POST', '/tools/disable', { id }),

  // admin
  adminUsers: () => req<(Principal & { status: string })[]>('GET', '/admin/users'),
  setRole: (id: string, role: string) => req('POST', `/admin/users/${id}/role`, { role }),

  // SIEM connectors (CC-side detection integration)
  siemConnectors: () => req<SiemConnector[]>('GET', '/integrations/siem'),
  saveSiem: (body: Partial<SiemConnector> & { kind?: string }) => req<SiemConnector>('POST', '/integrations/siem', body),
  testSiem: (id: string) => req<SiemConnector>('POST', `/integrations/siem/${id}/test`),
  enableSiem: (id: string, engagement_id: string, enabled: boolean) => req<SiemConnector>('POST', `/integrations/siem/${id}/enable`, { engagement_id, enabled }),

  // report snapshots
  snapshots: (engagement: string) => req<ReportSnapshot[]>('GET', `/report/snapshots?engagement=${engagement}`),
  lockSnapshot: (engagement_id: string, note?: string) => req<ReportSnapshot>('POST', '/report/snapshots', { engagement_id, note }),

  // templates (library)
  templates: (kind?: string) => req<Template[]>('GET', `/templates${kind ? `?kind=${kind}` : ''}`),
  saveTemplate: (body: { kind: string; name: string; description: string; payload: Record<string, unknown> }) => req<Template>('POST', '/templates', body),

  // model admin
  setModelPolicy: (residency_floor: string) => req('POST', '/model/policy', { residency_floor }),
  setProviderStatus: (id: string, status: string) => req('POST', `/model/providers/${id}/status`, { status }),

  // scheduler
  schedule: (engagement?: string) => req<ScheduledRun[]>('GET', `/schedule${engagement ? `?engagement=${engagement}` : ''}`),
  addSchedule: (body: Partial<ScheduledRun> & { engagement_id: string }) => req<ScheduledRun>('POST', '/schedule', body),
  toggleSchedule: (id: string) => req<ScheduledRun>('POST', `/schedule/${id}/toggle`),
  runScheduleNow: (id: string) => req<{ ok: boolean }>('POST', `/schedule/${id}/run-now`),

  // report narrative
  narrative: (engagement: string) => req<ReportNarrative>('GET', `/report/narrative?engagement=${engagement}`),
  saveNarrative: (engagement_id: string, body: string) => req('POST', '/report/narrative', { engagement_id, body }),

  // tenant settings (branding/retention/licensing)
  settings: () => req<TenantSettings>('GET', '/settings'),
  saveSettings: (body: Partial<TenantSettings>) => req<TenantSettings>('POST', '/settings', body),
  reseed: () => req<{ ok: boolean }>('POST', '/admin/reseed'),
};

export function streamUrl(engagement: string): string {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/v1/run/stream?engagement=${engagement}&token=${encodeURIComponent(token ?? '')}`;
}
