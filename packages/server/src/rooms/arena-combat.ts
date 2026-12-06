import {
  MAX_HEALTH,
  type ArenaSeat,
  type AttackPhase,
  type Facing,
  type FighterSnapshot,
  type MovementDirection,
} from "@mordokan/shared";

const DAMAGE = 20;
const PUNCH_RANGE = 80;
const WINDUP_TICKS = 5;
const ACTIVE_TICKS = 1;
const RECOVERY_TICKS = 8;

type Fighter = {
  facing: Facing;
  health: number;
  attackStartsAt: number | null;
  lastHitTick: number | null;
};

function createFighter(facing: Facing): Fighter {
  return { facing, health: MAX_HEALTH, attackStartsAt: null, lastHitTick: null };
}

function attackPhase(fighter: Fighter, tick: number): AttackPhase {
  if (fighter.attackStartsAt === null) return "ready";
  const elapsed = tick - fighter.attackStartsAt;
  if (elapsed < 0) return "ready";
  if (elapsed < WINDUP_TICKS) return "windup";
  if (elapsed < WINDUP_TICKS + ACTIVE_TICKS) return "active";
  if (elapsed < WINDUP_TICKS + ACTIVE_TICKS + RECOVERY_TICKS) return "recovery";
  return "ready";
}

function attackLocksMovement(fighter: Fighter, tick: number) {
  return fighter.attackStartsAt === tick + 1 || attackPhase(fighter, tick) !== "ready";
}

function fighterSnapshot(fighter: Fighter, tick: number): FighterSnapshot {
  return {
    facing: fighter.facing,
    health: fighter.health,
    attackPhase: attackPhase(fighter, tick),
    lastHitTick: fighter.lastHitTick,
  };
}

function landsPunch(fighter: Fighter, distance: number, tick: number) {
  const forwardDistance = distance * fighter.facing;
  return attackPhase(fighter, tick) === "active" && forwardDistance > 0 && forwardDistance <= PUNCH_RANGE;
}

function takeHit(fighter: Fighter, tick: number) {
  fighter.health = Math.max(0, fighter.health - DAMAGE);
  fighter.lastHitTick = tick;
}

export class ArenaCombat {
  private readonly fighters = [createFighter(1), createFighter(-1)] as const;

  get knockedOut() {
    return this.fighters.some((fighter) => fighter.health === 0);
  }

  startAttack(seat: ArenaSeat, tick: number) {
    if (this.knockedOut) return;
    const fighter = this.fighters[seat - 1];
    if (attackLocksMovement(fighter, tick)) return;
    fighter.attackStartsAt = tick + 1;
  }

  turnForMovement(seat: ArenaSeat, direction: MovementDirection, tick: number): MovementDirection {
    const fighter = this.fighters[seat - 1];
    if (this.knockedOut || attackLocksMovement(fighter, tick)) return 0;
    if (direction !== 0) fighter.facing = direction;
    return direction;
  }

  resolveHits([leftX, rightX]: readonly [number, number], tick: number) {
    if (this.knockedOut) return;
    const [left, right] = this.fighters;
    const distance = rightX - leftX;
    const leftHits = landsPunch(left, distance, tick);
    const rightHits = landsPunch(right, -distance, tick);

    if (leftHits) takeHit(right, tick);
    if (rightHits) takeHit(left, tick);
  }

  snapshot(tick: number) {
    return [fighterSnapshot(this.fighters[0], tick), fighterSnapshot(this.fighters[1], tick)] as const;
  }
}
