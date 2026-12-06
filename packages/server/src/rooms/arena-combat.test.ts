import { expect, test } from "vitest";
import { ArenaCombat } from "./arena-combat.js";

test("a punch locks movement and facing until the fighter is ready", () => {
  const combat = new ArenaCombat();
  expect(combat.snapshot(0)).toEqual([
    { health: 100, facing: 1, attackPhase: "ready", lastHitTick: null },
    { health: 100, facing: -1, attackPhase: "ready", lastHitTick: null },
  ]);

  combat.startAttack(1, 0);
  combat.startAttack(1, 2);
  expect(combat.turnForMovement(1, -1, 1)).toBe(0);
  expect(combat.snapshot(1)[0]).toMatchObject({ facing: 1, attackPhase: "windup" });
  expect(combat.snapshot(5)[0].attackPhase).toBe("windup");
  expect(combat.snapshot(6)[0].attackPhase).toBe("active");
  expect(combat.snapshot(7)[0].attackPhase).toBe("recovery");
  expect(combat.turnForMovement(1, -1, 14)).toBe(0);
  combat.startAttack(1, 14);

  expect(combat.turnForMovement(1, -1, 15)).toBe(-1);
  expect(combat.snapshot(15)[0]).toMatchObject({ facing: -1, attackPhase: "ready" });
  combat.startAttack(1, 15);
  expect(combat.snapshot(16)[0].attackPhase).toBe("windup");
});

test("a punch hits once using the post-movement distance on its active tick", () => {
  const combat = new ArenaCombat();
  combat.startAttack(1, 0);
  combat.resolveHits([200, 281], 5);
  expect(combat.snapshot(5)[1].health).toBe(100);

  combat.resolveHits([200, 280], 6);
  expect(combat.snapshot(6)[1]).toMatchObject({ health: 80, lastHitTick: 6 });
  combat.resolveHits([200, 260], 7);
  expect(combat.snapshot(7)[1]).toMatchObject({ health: 80, lastHitTick: 6 });
});

test("an attack faces the selected movement direction even before the next step", () => {
  const combat = new ArenaCombat();
  combat.turnForMovement(1, -1, 0);
  combat.startAttack(1, 0);
  expect(combat.turnForMovement(1, 1, 0)).toBe(0);
  expect(combat.turnForMovement(1, 1, 1)).toBe(0);
  expect(combat.snapshot(1)[0].facing).toBe(-1);
  combat.resolveHits([200, 246], 6);
  expect(combat.snapshot(6)[1].health).toBe(100);
});

test.each([
  { facing: 1, distance: 81 },
  { facing: -1, distance: 46 },
] as const)("misses at distance $distance when facing $facing", ({ facing, distance }) => {
  const combat = new ArenaCombat();
  combat.turnForMovement(1, facing, 1);
  combat.startAttack(1, 1);
  combat.resolveHits([200, 200 + distance], 7);
  expect(combat.snapshot(7)[1]).toMatchObject({ health: 100, lastHitTick: null });
});

test.each([
  { tradeEveryPunch: false, finalHostHealth: 80 },
  { tradeEveryPunch: true, finalHostHealth: 0 },
])("both punches land on the knockout tick (host health: $finalHostHealth)", ({
  tradeEveryPunch,
  finalHostHealth,
}) => {
  const combat = new ArenaCombat();
  for (let tick = 0; tick < 60; tick += 15) {
    combat.startAttack(1, tick);
    if (tradeEveryPunch) combat.startAttack(2, tick);
    combat.resolveHits([200, 246], tick + 6);
  }

  combat.startAttack(1, 60);
  combat.startAttack(2, 60);
  combat.resolveHits([200, 246], 66);
  expect(combat.snapshot(66)).toMatchObject([
    { health: finalHostHealth, lastHitTick: 66 },
    { health: 0, lastHitTick: 66 },
  ]);
  expect(combat.knockedOut).toBe(true);

  combat.startAttack(1, 75);
  expect(combat.turnForMovement(1, -1, 76)).toBe(0);
  expect(combat.turnForMovement(2, 1, 76)).toBe(0);
  combat.resolveHits([200, 246], 81);
  expect(combat.snapshot(81)).toMatchObject([
    { health: finalHostHealth, facing: 1, attackPhase: "ready", lastHitTick: 66 },
    { health: 0, facing: -1, attackPhase: "ready", lastHitTick: 66 },
  ]);
});
