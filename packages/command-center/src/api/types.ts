// CC-side mirror of the engine's attack-path view (GET /attackpath).
export interface RankedMove {
  id: string;
  description: string;
  agent: string;
  tool: string;
  target: string;
  technique: string | null;
  destructive: boolean;
  confidence: number;
  noise: number;
  cost: number;
  weight: number;
  reaches_objective?: boolean;
}

export interface AttackPathView {
  objective_id?: string;
  frontier?: RankedMove;
  alternative?: RankedMove;
  considered: RankedMove[];
}

export interface StreamFrame {
  type: string;
  [k: string]: unknown;
}
