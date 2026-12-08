import { expect, test } from "vitest";
import { FighterMotion } from "./fighter-motion";

test("walk advances with rendered distance and keeps its pose when a snapshot is late", () => {
  const motion = new FighterMotion();
  expect(motion.sample(0, "walk", 0).frame).toBe(6);
  expect(motion.sample(100, "walk", 24).frame).toBe(7);
  expect(motion.sample(200, "walk", 0).frame).toBe(7);
  expect(motion.sample(300, "walk", 120).frame).toBe(6);
});

test("punch shows transitional poses in order and settles after the round", () => {
  const motion = new FighterMotion();
  expect(motion.sample(0, "windup", 0).frame).toBe(0);
  expect(motion.sample(70, "windup", 0).frame).toBe(12);
  expect(motion.sample(100, "windup", 0).frame).toBe(2);
  expect(motion.sample(150, "windup", 0).frame).toBe(13);
  expect(motion.sample(167, "active", 0).frame).toBe(3);
  expect(motion.sample(267, "recovery", 0).frame).toBe(3);
  expect(motion.sample(320, "recovery", 0).frame).toBe(14);
  expect(motion.sample(700, "hold", 0)).toEqual({ frame: 0, scaleY: 1, angle: 0 });
  expect(motion.sample(710, "knockout", 0)).toEqual({ frame: 5, scaleY: 1, angle: 0 });
});
