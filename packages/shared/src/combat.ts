export const MAX_HEALTH = 100;

export type Facing = -1 | 1;
export type AttackPhase = "ready" | "windup" | "active" | "recovery";

export interface AttackCommand {
  type: "attack";
  matchId: string;
  sequence: number;
}

export interface FighterSnapshot {
  facing: Facing;
  health: number;
  attackPhase: AttackPhase;
  /** The most recent tick on which this fighter took damage in this match. */
  lastHitTick: number | null;
}
