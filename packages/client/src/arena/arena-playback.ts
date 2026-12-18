import { MAX_HEALTH, type ArenaSnapshot, type AttackPhase, type Facing } from "@mordokan/shared";

const CUE_GAP_MS = 40;
export const PUNCH_CUE_MS = 100;

class CueQueue<T> {
  private readonly pending: T[] = [];
  private active?: { cue: T; until: number };
  private nextAt = 0;

  constructor(private readonly duration: number) {}

  add(cue: T) {
    this.pending.push(cue);
  }

  at(time: number) {
    if (this.active) {
      if (time < this.active.until) return this.active.cue;
      this.active = undefined;
      this.nextAt = time + CUE_GAP_MS;
    }
    if (time < this.nextAt) return undefined;
    const cue = this.pending.shift();
    this.active = cue === undefined ? undefined : { cue, until: time + this.duration };
    return cue;
  }
}

function fighterCues() {
  return { punches: new CueQueue<Facing>(PUNCH_CUE_MS), hits: new CueQueue<number>(180) };
}

export class ArenaPlayback {
  private latest: ArenaSnapshot | null = null;
  private cues = [fighterCues(), fighterCues()] as const;

  get snapshot() {
    return this.latest;
  }

  reset() {
    this.latest = null;
    this.cues = [fighterCues(), fighterCues()];
  }

  accept(snapshot: ArenaSnapshot) {
    if (this.latest && snapshot.matchId !== this.latest.matchId) this.reset();
    const previous = this.latest;
    if (previous && snapshot.tick <= previous.tick) return false;

    if (previous) {
      this.cues.forEach(({ punches, hits }, index) => {
        const old = previous.fighters[index];
        const fighter = snapshot.fighters[index];
        if (fighter.attackPhase === "active" && old.attackPhase !== "active") punches.add(fighter.facing);
        if (fighter.lastHitTick !== null && fighter.lastHitTick !== old.lastHitTick) hits.add(fighter.lastHitTick);
      });
    }
    this.latest = snapshot;
    return true;
  }

  fighter(index: 0 | 1, time: number) {
    const state = this.latest?.fighters[index];
    const punchFacing = this.cues[index].punches.at(time);
    const hit = this.cues[index].hits.at(time) !== undefined;
    const knockedOut = this.latest?.fighters.some(({ health }) => health === 0);
    let phase: AttackPhase = "ready";
    if (punchFacing !== undefined) phase = "active";
    else if (!knockedOut && (state?.attackPhase === "windup" || state?.attackPhase === "recovery")) {
      phase = state.attackPhase;
    }
    return {
      facing: punchFacing ?? state?.facing ?? (index === 0 ? 1 : -1),
      health: state?.health ?? MAX_HEALTH,
      phase,
      hit,
    };
  }
}
