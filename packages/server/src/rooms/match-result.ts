export interface MatchOutcome {
  reason: "knockout" | "double-knockout" | "timeout";
  winnerSeat: 1 | 2 | null;
  health: Record<1 | 2, number>;
}

// Resolve only after all damage from the tick has been applied.
export function resolveMatchResult(
  health: MatchOutcome["health"],
  remainingTicks: number,
): MatchOutcome | null {
  if (health[1] === 0 && health[2] === 0) {
    return { reason: "double-knockout", winnerSeat: null, health };
  }
  if (health[1] === 0 || health[2] === 0) {
    return { reason: "knockout", winnerSeat: health[1] === 0 ? 2 : 1, health };
  }
  if (remainingTicks > 0) return null;
  if (health[1] === health[2]) return { reason: "timeout", winnerSeat: null, health };
  return { reason: "timeout", winnerSeat: health[1] > health[2] ? 1 : 2, health };
}
