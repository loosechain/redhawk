// M9 — gate-at-invocation. Every tool invocation from any source (native, MCP, Bolt,
// hook) is normalized to one action and gated at this single boundary before it runs,
// so the gate cannot be bypassed by calling a tool directly. An un-manifested external
// tool is treated as destructive and untargeted, and an integrated-but-not-enabled tool
// is denied.

import type { RoEPolicy } from '@redhawk/shared';
import { getToolByName } from './catalog.js';
import { evaluate, type GateDecision, type ProposedAction } from './gate.js';

export interface Invocation {
  tool: string;
  target: string;
  technique: string | null;
  source: 'native' | 'bolt' | 'mcp' | 'hook';
  destructive?: boolean; // caller hint; overridden if the tool is un-manifested
  // A finding reported by the already-authorized real-engine (CyberStrike) run — a
  // discovery, not a fresh tool invocation. Still gated for scope/technique/window, but
  // not re-checked for per-tool enablement or destructive→approval (those govern live
  // offensive calls; the bounded, opt-in CyberStrike run was the authorized action).
  discovery?: boolean;
}

export interface InvocationResult {
  decision: GateDecision;
  normalized: ProposedAction;
  enabled: boolean; // integrated AND listed in the RoE
}

export function gateInvocation(inv: Invocation, policy: RoEPolicy): InvocationResult {
  // Trusted discovery from the authorized real-engine run: a non-destructive finding, not
  // a live offensive call. Still fully gated for scope / technique / window via evaluate().
  if (inv.discovery) {
    const normalized: ProposedAction = {
      tool: inv.tool,
      target: inv.target,
      technique: inv.technique,
      destructive: false,
      toolManifested: true,
    };
    return { decision: evaluate(normalized, policy), normalized, enabled: true };
  }

  const tool = getToolByName(inv.tool);

  // Un-manifested / unknown tool → destructive + untargeted (M9).
  const manifested = !!tool?.integrated;
  const destructive = manifested ? (inv.destructive ?? tool!.manifest.destructive) : true;

  // Two-level: integrated-but-not-enabled is denied before it even reaches scope matching.
  const enabled = manifested && policy.enabled_tools.includes(tool!.id);

  const normalized: ProposedAction = {
    tool: inv.tool,
    target: inv.target,
    technique: inv.technique ?? (manifested ? tool!.manifest.technique : null),
    destructive,
    toolManifested: manifested,
  };

  if (manifested && !enabled) {
    return {
      decision: { verdict: 'denied', reason: `tool "${inv.tool}" is integrated but not enabled in the signed RoE`, terminal: true, resolvedIps: [] },
      normalized,
      enabled: false,
    };
  }

  return { decision: evaluate(normalized, policy), normalized, enabled };
}
