// M4 — OPSEC governor. Pacing, injected jitter, noise budget, quiet-path selection,
// rate throttle. Evasion is both an offensive capability and a safety bound.

import type { OpsecState } from '@redhawk/shared';

export const OPSEC_PROFILES: Record<OpsecState['profile'], { noise_budget: number; rate_per_min: number; jitter_ms: [number, number] }> = {
  loud: { noise_budget: 1000, rate_per_min: 60, jitter_ms: [0, 200] },
  balanced: { noise_budget: 400, rate_per_min: 12, jitter_ms: [500, 2000] },
  'low-and-slow': { noise_budget: 150, rate_per_min: 3, jitter_ms: [4000, 12000] },
};

export function initOpsec(profile: OpsecState['profile'] = 'balanced'): OpsecState {
  const p = OPSEC_PROFILES[profile];
  return { noise_budget: p.noise_budget, noise_used: 0, profile, rate_per_min: p.rate_per_min };
}

export interface PacingDecision {
  allowed: boolean;
  reason: string;
  delay_ms: number;
  noise_after: number;
}

/** Can we afford this action's noise, and how long should we pace before it fires? */
export function pace(state: OpsecState, noise: number): PacingDecision {
  const after = state.noise_used + noise;
  if (after > state.noise_budget) {
    return { allowed: false, reason: `noise budget exhausted (${state.noise_used}/${state.noise_budget}, step costs ${noise})`, delay_ms: 0, noise_after: state.noise_used };
  }
  const [lo, hi] = OPSEC_PROFILES[state.profile].jitter_ms;
  const base = Math.floor(60000 / state.rate_per_min);
  const jitter = lo + Math.floor(Math.random() * (hi - lo));
  return { allowed: true, reason: 'within budget', delay_ms: base + jitter, noise_after: after };
}

export function consume(state: OpsecState, noise: number): void {
  state.noise_used += noise;
}
