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
}

export interface InvocationResult {
  decision: GateDecision;
  normalized: ProposedAction;
  enabled: boolean; // integrated AND listed in the RoE
}

export function gateInvocation(inv: Invocation, policy: RoEPolicy): InvocationResult {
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
