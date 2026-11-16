// M1 — the signed RoE hard gate. Deny-by-default, fail-closed. Trusts only a frozen
// policy. Resolve-before-match, technique fail-closed, window check, destructive→approval.
// A denial is TERMINAL (the caller must halt the agent and never retry).

import type { ExecutionWindow, RoEPolicy } from '@redhawk/shared';
import { matchScope, type ScopeMatch } from './scope.js';
import { foldToParent } from './framework.js';

export interface ProposedAction {
  tool: string;
  target: string;
  technique: string | null; // null = action declares no technique
  destructive: boolean;
  toolManifested: boolean; // false → treat as destructive + untargeted (M9)
}

export type GateDecision =
  | { verdict: 'allowed'; resolvedIps: string[] }
  | { verdict: 'awaiting_approval'; reason: string; resolvedIps: string[] }
  | { verdict: 'denied'; reason: string; terminal: true; resolvedIps: string[] };

/** Glob match for technique rules: "T1*", "T1190", "T1059.001". */
function techniqueMatches(glob: string, technique: string): boolean {
  if (glob === technique) return true;
  if (glob.endsWith('*')) return technique.startsWith(glob.slice(0, -1));
  // A parent rule (T1059) covers its sub-techniques (T1059.001).
  return foldToParent(technique) === glob;
}

function inAnyWindow(windows: ExecutionWindow[], at: Date): boolean {
  if (windows.length === 0) return true; // no window = always allowed
  return windows.some((w) => inWindow(w, at));
}

function inWindow(w: ExecutionWindow, at: Date): boolean {
  const hhmm = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: w.tz,
  }).format(at);
  const [h, m] = hhmm.split(':').map(Number);
  const cur = h! * 60 + m!;
  const [sh, sm] = w.start.split(':').map(Number);
  const [eh, em] = w.end.split(':').map(Number);
  const start = sh! * 60 + sm!;
  const end = eh! * 60 + em!;
  if (start <= end) return cur >= start && cur <= end;
  // Overnight window (22:00–04:00).
  return cur >= start || cur <= end;
}

export function evaluate(action: ProposedAction, policy: RoEPolicy, at: Date = new Date()): GateDecision {
  // Policy must be frozen to be trusted.
  if (policy.status !== 'frozen') {
    return { verdict: 'denied', reason: 'no frozen RoE policy (deny by default)', terminal: true, resolvedIps: [] };
  }

  // M9: an un-manifested external tool is treated as destructive and untargeted.
  const destructive = action.destructive || !action.toolManifested;

  // Technique fail-closed: under a technique-restricted engagement, an action that
  // declares no technique is denied.
  const techniqueRestricted = policy.technique_allow.length > 0 || policy.technique_deny.length > 0;
  if (techniqueRestricted && !action.technique) {
    return { verdict: 'denied', reason: 'action declares no ATT&CK technique under a technique-restricted RoE', terminal: true, resolvedIps: [] };
  }
  if (action.technique) {
    if (policy.technique_deny.some((g) => techniqueMatches(g, action.technique!))) {
      return { verdict: 'denied', reason: `technique ${action.technique} is explicitly denied`, terminal: true, resolvedIps: [] };
    }
    if (policy.technique_allow.length > 0 && !policy.technique_allow.some((g) => techniqueMatches(g, action.technique!))) {
      return { verdict: 'denied', reason: `technique ${action.technique} not in allow-list`, terminal: true, resolvedIps: [] };
    }
  }

  // Resolve-before-match against scope.
  const scope: ScopeMatch = matchScope(action.target, policy.scope);
  if (!scope.included) {
    return { verdict: 'denied', reason: `${action.target} ${scope.reason}`, terminal: true, resolvedIps: scope.resolvedIps };
  }

  // Execution window.
  if (!inAnyWindow(policy.windows, at)) {
    return { verdict: 'denied', reason: 'outside the signed execution window', terminal: true, resolvedIps: scope.resolvedIps };
  }

  // Destructive → human approval (if the policy requires it).
  if (destructive && policy.destructive_requires_approval) {
    const why = action.toolManifested ? 'destructive action requires white-cell approval' : 'un-manifested tool treated as destructive/untargeted — requires approval';
    return { verdict: 'awaiting_approval', reason: why, resolvedIps: scope.resolvedIps };
  }

  return { verdict: 'allowed', resolvedIps: scope.resolvedIps };
}
