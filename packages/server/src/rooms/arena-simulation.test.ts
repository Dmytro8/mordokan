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

  arena.clearMovement(1);
  arena.applyMovement(1, move(-1));
  arena.step();
  expect(arena.snapshot().positions[0]).toBeLessThan(stopped[0]);
  arena.applyMovement(1, move(0, 2));
  const released = arena.snapshot().positions;
  arena.step();
  expect(arena.snapshot().positions).toEqual(released);
});
