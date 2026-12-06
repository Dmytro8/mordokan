import { ARENA_WIDTH, FIGHTER_WIDTH, START_POSITIONS, type MoveCommand } from "@mordokan/shared";
import { expect, it } from "vitest";
import { ArenaSimulation } from "./arena-simulation.js";

const move = (direction: MoveCommand["direction"], sequence = 1): MoveCommand => ({
  type: "move", matchId: "match-1", sequence, direction,
});

it("keeps both fighters inside the arena and prevents overlap", () => {
  const arena = new ArenaSimulation("match-1");

  for (let sequence = 1; sequence <= 80; sequence++) {
    arena.applyMovement(1, move(-1, sequence));
    arena.applyMovement(2, move(1, sequence));
    arena.step();
  }
  expect(arena.snapshot().positions).toEqual([FIGHTER_WIDTH / 2, ARENA_WIDTH - FIGHTER_WIDTH / 2]);

  for (let sequence = 81; sequence <= 160; sequence++) {
    arena.applyMovement(1, move(1, sequence));
    arena.applyMovement(2, move(-1, sequence));
    arena.step();
  }
  const [left, right] = arena.snapshot().positions;
  expect(right - left).toBe(FIGHTER_WIDTH);
  expect((left + right) / 2).toBe(ARENA_WIDTH / 2);

  arena.applyMovement(2, move(0, 161));
  arena.step();
  expect(arena.snapshot().positions).toEqual([left, right]);
});

it("expires held input, ignores stale input and resets input on takeover", () => {
  const arena = new ArenaSimulation("match-1");
  arena.applyMovement(1, move(1, 2));
  arena.applyMovement(1, move(-1, 1));
  arena.applyMovement(1, { ...move(-1, 3), matchId: "earlier-match" });
  arena.step();
  expect(arena.snapshot().positions[0]).toBeGreaterThan(START_POSITIONS[0]);

  for (let tick = 2; tick <= 8; tick++) arena.step();
  const beforeExpiry = arena.snapshot().positions[0];
  arena.step();
  const stopped = arena.snapshot().positions;
  expect(stopped[0]).toBe(beforeExpiry + 8);
  arena.step();
  expect(arena.snapshot().positions).toEqual(stopped);

  arena.clearInput(1);
  arena.applyMovement(1, move(-1));
  arena.step();
  expect(arena.snapshot().positions[0]).toBeLessThan(stopped[0]);
  arena.applyMovement(1, move(0, 2));
  const released = arena.snapshot().positions;
  arena.step();
  expect(arena.snapshot().positions).toEqual(released);
});

it.each([
  { walkSteps: 47, guestDirection: -1, finalGap: 76, health: 80 },
  { walkSteps: 48, guestDirection: 1, finalGap: 84, health: 100 },
] as const)("judges the punch after the opponent moves to a gap of $finalGap", ({
  walkSteps, guestDirection, finalGap, health,
}) => {
  const arena = new ArenaSimulation("match-1");
  for (let sequence = 1; sequence <= walkSteps; sequence++) {
    arena.applyMovement(1, move(1, sequence));
    arena.step();
  }
  arena.applyMovement(1, move(0, walkSteps + 1));
  arena.applyAttack(1, { type: "attack", matchId: "match-1", sequence: walkSteps + 2 });
  for (let step = 0; step < 5; step++) arena.step();
  expect(arena.snapshot().fighters[1].health).toBe(100);

  arena.applyMovement(2, move(guestDirection));
  arena.step();
  const { positions: [left, right], fighters } = arena.snapshot();
  expect(right - left).toBe(finalGap);
  expect(fighters[1].health).toBe(health);
});

it("keeps a tapped direction when it is released before a punch and the next step", () => {
  const arena = new ArenaSimulation("match-1");
  for (let sequence = 1; sequence <= 53; sequence++) {
    arena.applyMovement(1, move(1, sequence));
    arena.step();
  }
  const positions = arena.snapshot().positions;
  arena.applyMovement(1, move(-1, 54));
  arena.applyMovement(1, move(0, 55));
  arena.applyAttack(1, { type: "attack", matchId: "match-1", sequence: 56 });
  for (let step = 0; step < 6; step++) arena.step();

  expect(arena.snapshot().positions).toEqual(positions);
  expect(arena.snapshot().fighters[0].facing).toBe(-1);
  expect(arena.snapshot().fighters[1].health).toBe(100);
});

it("consumes attack input once and freezes the whole simulation on a knockout", () => {
  const arena = new ArenaSimulation("match-1");
  for (let sequence = 1; sequence <= 55; sequence++) {
    arena.applyMovement(1, move(1, sequence));
    arena.step();
  }
  const attack = { type: "attack", matchId: "match-1", sequence: 56 } as const;
  arena.applyAttack(1, { ...attack, matchId: "previous-match", sequence: 900 });
  arena.applyAttack(1, { ...attack, sequence: 55 });
  for (let step = 0; step < 15; step++) arena.step();
  expect(arena.snapshot().fighters[1].health).toBe(100);

  for (let strike = 0; strike < 5; strike++) {
    arena.applyAttack(1, { ...attack, sequence: attack.sequence + strike });
    for (let step = 0; step < 15; step++) arena.step();
    if (strike === 0) {
      arena.applyAttack(1, attack);
      for (let step = 0; step < 15; step++) arena.step();
      expect(arena.snapshot().fighters[1].health).toBe(80);
    }
  }

  const final = arena.snapshot();
  expect(final.fighters.map(({ health }) => health)).toEqual([100, 0]);
  expect(final.fighters[1].lastHitTick).toBe(final.tick);
  arena.applyMovement(1, move(-1, 100));
  arena.applyAttack(1, { ...attack, sequence: 101 });
  expect(arena.step()).toBe(final.tick);
  expect(arena.snapshot()).toEqual(final);
  expect(new ArenaSimulation("match-2").snapshot().fighters.map(({ health, attackPhase }) => ({ health, attackPhase })))
    .toEqual([{ health: 100, attackPhase: "ready" }, { health: 100, attackPhase: "ready" }]);
});
