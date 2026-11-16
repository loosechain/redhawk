// M2 — objective engine + attack-path planner. Turns a bank objective into a planned
// path; each step chooses the best next move by maximising weight = confidence × (1 − cost),
// where cost carries OPSEC/noise. This is what makes the engine objective-driven (a red
// team) rather than a coverage-first scanner.

export interface CandidateMove {
  id: string;
  description: string;
  agent: string; // specialist agent, e.g. "internal-network"
  tool: string;
  target: string;
  technique: string | null;
  destructive: boolean;
  confidence: number; // 0..1 — likelihood this advances the objective
  noise: number; // OPSEC cost units
  advances_objective?: string;
  reaches_objective?: boolean;
}

export interface RankedMove extends CandidateMove {
  cost: number; // normalised 0..1 from noise against the budget
  weight: number; // confidence × (1 − cost)
}

/** Rank candidate moves. The top is the planner frontier; the rest are quieter alternatives. */
export function rankMoves(candidates: CandidateMove[], noiseBudget: number): RankedMove[] {
  return candidates
    .map((c) => {
      const cost = Math.min(1, c.noise / Math.max(1, noiseBudget));
      return { ...c, cost, weight: c.confidence * (1 - cost) };
    })
    .sort((a, b) => b.weight - a.weight);
}

export interface AttackPathView {
  objective_id?: string;
  frontier?: RankedMove; // the chosen next step (highlighted)
  alternative?: RankedMove; // the quieter alternative (dashed)
  considered: RankedMove[];
}

export function planNext(candidates: CandidateMove[], noiseBudget: number, objectiveId?: string): AttackPathView {
  const ranked = rankMoves(candidates, noiseBudget);
  return {
    objective_id: objectiveId,
    frontier: ranked[0],
    alternative: ranked[1],
    considered: ranked,
  };
}
