import { START_POSITIONS, type ArenaSnapshot, type FighterSnapshot } from "@mordokan/shared";
import { expect, test } from "vitest";
import { ArenaPlayback } from "./arena-playback";

const ready: FighterSnapshot = { facing: 1, health: 100, attackPhase: "ready", lastHitTick: null };
const guest: FighterSnapshot = { ...ready, facing: -1 };

function snapshot(tick: number, left = ready, right = guest, matchId = "match-1"): ArenaSnapshot {
  return { type: "arena", matchId, tick, positions: START_POSITIONS, fighters: [left, right] };
}

test("shows a missed punch even when its whole animation arrives between renders", () => {
  const playback = new ArenaPlayback();
  playback.accept(snapshot(0));
  playback.accept(snapshot(1, { ...ready, attackPhase: "windup" }));
  playback.accept(snapshot(6, { ...ready, attackPhase: "active" }));
  playback.accept(snapshot(16, { ...ready, facing: -1 }));

  expect(playback.fighter(0, 1000)).toMatchObject({ phase: "active", facing: 1, hit: false });
  expect(playback.fighter(0, 1250)).toMatchObject({ phase: "ready", facing: -1, hit: false });
  expect(playback.fighter(1, 1250).hit).toBe(false);
});

test("shows two distinct flashes for two buffered hits and ignores repeated or stale snapshots", () => {
  const playback = new ArenaPlayback();
  const firstHit = { ...guest, health: 80, lastHitTick: 6 };
  const secondHit = { ...guest, health: 60, lastHitTick: 21 };
  playback.accept(snapshot(0));
  playback.accept(snapshot(6, ready, firstHit));
  playback.accept(snapshot(8, ready, firstHit));
  playback.accept(snapshot(21, ready, secondHit));
  playback.accept(snapshot(22, ready, secondHit));
  expect(playback.accept(snapshot(8, ready, firstHit))).toBe(false);

  expect(playback.fighter(1, 1000)).toMatchObject({ health: 60, hit: true });
  expect(playback.fighter(1, 1300).hit).toBe(false);
  expect(playback.fighter(1, 1350).hit).toBe(true);
  expect(playback.fighter(1, 1600).hit).toBe(false);
});

test("starts a new fight without buffering hits from the previous fight or takeover snapshot", () => {
  const playback = new ArenaPlayback();
  playback.accept(snapshot(0));
  playback.accept(snapshot(6, ready, { ...guest, health: 80, lastHitTick: 6 }));
  playback.reset();
  playback.accept(snapshot(60, ready, { ...guest, health: 20, lastHitTick: 56 }, "match-2"));

  expect(playback.fighter(1, 1000)).toMatchObject({ health: 20, hit: false });
});
