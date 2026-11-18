// M9 offence-source selector. The engine imports buildScenario FROM HERE (not directly
// from scripted), so swapping the offence source is a one-line config change and never
// touches the planner, gate, evidence, or governance code.
//
//   REDHAWK_OFFENCE=scripted   (default) — the deterministic demo kill-chain
//   REDHAWK_OFFENCE=cyberstrike           — the real CyberStrike engine (WSL)
//
// cyberstrike is fail-safe: if the real engine can't run (bridge down, not opted in, no
// target/key), it throws CyberstrikeUnavailable and we fall back to the scripted source
// with a logged reason, so a run never fails just because the real engine isn't armed.

import type { Engagement, Objective, RoEPolicy } from '@redhawk/shared';
import { buildScenario as buildScripted, type Beat } from './scripted.js';
import { buildScenarioFromCyberStrike, buildScenarioFromCyberStrikeAsync, CyberstrikeUnavailable } from './cyberstrike.js';

export type { Beat, MoveOutcome, ScriptedMove } from './scripted.js';

export type OffenceSource = 'scripted' | 'cyberstrike';

export function offenceSource(): OffenceSource {
  return process.env.REDHAWK_OFFENCE === 'cyberstrike' ? 'cyberstrike' : 'scripted';
}

// When the operator has explicitly armed CyberStrike mode, silently running the fake scripted
// DEMO scenario (acme-bank.test targets) against a real engagement is misleading — it mixes
// demo actions into a real action log. So in cyberstrike mode we DO NOT fall back by default;
// the run halts loudly with the reason. Set REDHAWK_OFFENCE_FALLBACK=1 only for environments
// (e.g. offline demos) that genuinely want the scripted stand-in when the real engine is down.
function scriptedFallbackAllowed(): boolean {
  return process.env.REDHAWK_OFFENCE_FALLBACK === '1';
}

export function buildScenario(engagement: Engagement, objectives: Objective[], policy: RoEPolicy): Beat[] {
  if (offenceSource() === 'cyberstrike') {
    try {
      return buildScenarioFromCyberStrike(engagement, objectives, policy);
    } catch (err) {
      if (err instanceof CyberstrikeUnavailable && scriptedFallbackAllowed()) {
        console.warn(`[offence] CyberStrike unavailable (${err.reason}); falling back to scripted source (REDHAWK_OFFENCE_FALLBACK=1)`);
        return buildScripted(engagement, objectives, policy);
      }
      throw err; // real mode armed: halt loudly rather than run the fake demo
    }
  }
  return buildScripted(engagement, objectives, policy);
}

/**
 * Async scenario build. For the scripted source this resolves immediately; for CyberStrike
 * it awaits the real scan WITHOUT blocking the event loop. On CyberstrikeUnavailable it falls
 * back to the scripted source (logged), so a run never fails just because real mode can't run.
 */
export async function buildScenarioAsync(engagement: Engagement, objectives: Objective[], policy: RoEPolicy): Promise<Beat[]> {
  if (offenceSource() === 'cyberstrike') {
    try {
      return await buildScenarioFromCyberStrikeAsync(engagement, objectives, policy);
    } catch (err) {
      if (err instanceof CyberstrikeUnavailable && scriptedFallbackAllowed()) {
        console.warn(`[offence] CyberStrike unavailable (${err.reason}); falling back to scripted source (REDHAWK_OFFENCE_FALLBACK=1)`);
        return buildScripted(engagement, objectives, policy);
      }
      throw err; // real mode armed: halt loudly rather than run the fake demo
    }
  }
  return buildScripted(engagement, objectives, policy);
}
