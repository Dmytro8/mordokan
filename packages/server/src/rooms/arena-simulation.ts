import {
  ARENA_WIDTH,
  FIGHTER_WIDTH,
  START_POSITIONS,
  type ArenaCommand,
  type ArenaSeat,
  type ArenaSnapshot,
  type AttackCommand,
  type MoveCommand,
  type MovementDirection,
} from "@mordokan/shared";
import { ArenaCombat } from "./arena-combat.js";

const MOVEMENT_PER_TICK = 8;
const INPUT_LIFETIME_TICKS = 9;
const HALF_WIDTH = FIGHTER_WIDTH / 2;

type Movement = { direction: MovementDirection; expiresAtTick: number };

export class ArenaSimulation {
  private readonly combat = new ArenaCombat();
  private readonly movement: Partial<Record<ArenaSeat, Movement>> = {};
  private readonly sequences: Record<ArenaSeat, number> = { 1: 0, 2: 0 };
  private positions: ArenaSnapshot["positions"] = START_POSITIONS;
  private tick = 0;

  constructor(readonly matchId: string) {}

  get knockedOut() {
    return this.combat.knockedOut;
  }

  private acceptInput(seat: ArenaSeat, { matchId, sequence }: ArenaCommand) {
    if (this.knockedOut || matchId !== this.matchId ||
        !Number.isSafeInteger(sequence) || sequence <= this.sequences[seat]) return false;
    this.sequences[seat] = sequence;
    return true;
  }

  applyMovement(seat: ArenaSeat, command: MoveCommand) {
    const { direction } = command;
    if ((direction !== -1 && direction !== 0 && direction !== 1) || !this.acceptInput(seat, command)) return;

    this.movement[seat] = { direction, expiresAtTick: this.tick + INPUT_LIFETIME_TICKS };
    this.combat.turnForMovement(seat, direction, this.tick);
  }

  applyAttack(seat: ArenaSeat, command: AttackCommand) {
    if (this.acceptInput(seat, command)) this.combat.startAttack(seat, this.tick);
  }

  clearInput(seat: ArenaSeat) {
    delete this.movement[seat];
    this.sequences[seat] = 0;
  }

  private heldDirection(seat: ArenaSeat): MovementDirection {
    const input = this.movement[seat];
    return input && input.expiresAtTick > this.tick ? input.direction : 0;
  }

  private displacement(seat: ArenaSeat, tick: number) {
    return this.combat.turnForMovement(seat, this.heldDirection(seat), tick) * MOVEMENT_PER_TICK;
  }

  step() {
    if (this.knockedOut) return this.tick;
    const nextTick = this.tick + 1;
    const [left, right] = this.positions;
    let nextLeft = moveWithinArena(left, this.displacement(1, nextTick));
    let nextRight = moveWithinArena(right, this.displacement(2, nextTick));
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
    this.tick = nextTick;
    this.combat.resolveHits(this.positions, this.tick);
    return this.tick;
  }

  snapshot(): ArenaSnapshot {
    return {
      type: "arena",
      matchId: this.matchId,
      tick: this.tick,
      positions: this.positions,
      fighters: this.combat.snapshot(this.tick),
    };
  }
}

function moveWithinArena(x: number, displacement: number) {
  return Math.max(HALF_WIDTH, Math.min(ARENA_WIDTH - HALF_WIDTH, x + displacement));
}
