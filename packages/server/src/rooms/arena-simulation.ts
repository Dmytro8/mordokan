import {
  ARENA_WIDTH,
  FIGHTER_WIDTH,
  START_POSITIONS,
  type ArenaSeat,
  type ArenaSnapshot,
  type MoveCommand,
  type MovementDirection,
} from "@mordokan/shared";

const MOVEMENT_PER_TICK = 8;
const INPUT_LIFETIME_TICKS = 9;
const HALF_WIDTH = FIGHTER_WIDTH / 2;

type Movement = { sequence: number; direction: MovementDirection; expiresAtTick: number };

export class ArenaSimulation {
  private readonly inputs: Partial<Record<ArenaSeat, Movement>> = {};
  private positions: ArenaSnapshot["positions"] = START_POSITIONS;
  private tick = 0;

  constructor(readonly matchId: string) {}

  applyMovement(seat: ArenaSeat, { matchId, direction, sequence }: MoveCommand) {
    if (matchId !== this.matchId || (direction !== -1 && direction !== 0 && direction !== 1) ||
        !Number.isSafeInteger(sequence) || sequence <= (this.inputs[seat]?.sequence ?? 0)) return;

    this.inputs[seat] = { sequence, direction, expiresAtTick: this.tick + INPUT_LIFETIME_TICKS };
  }

  clearMovement(seat: ArenaSeat) {
    delete this.inputs[seat];
  }

  private displacement(seat: ArenaSeat) {
    const input = this.inputs[seat];
    return input && input.expiresAtTick > this.tick ? input.direction * MOVEMENT_PER_TICK : 0;
  }

  step() {
    const [left, right] = this.positions;
    let nextLeft = moveWithinArena(left, this.displacement(1));
    let nextRight = moveWithinArena(right, this.displacement(2));
    const overlap = FIGHTER_WIDTH - (nextRight - nextLeft);
    if (overlap > 0) {
      // Only fighters moving towards the gap give up any of their movement.
      const leftAdvance = Math.max(0, nextLeft - left);
      const rightAdvance = Math.max(0, right - nextRight);
      const leftCorrection = overlap * leftAdvance / (leftAdvance + rightAdvance);
      nextLeft -= leftCorrection;
      nextRight += overlap - leftCorrection;
    }

    this.positions = [nextLeft, nextRight];
    this.tick++;
    return this.tick;
  }

  snapshot(): ArenaSnapshot {
    return { type: "arena", matchId: this.matchId, tick: this.tick, positions: this.positions };
  }
}

function moveWithinArena(x: number, displacement: number) {
  return Math.max(HALF_WIDTH, Math.min(ARENA_WIDTH - HALF_WIDTH, x + displacement));
}
