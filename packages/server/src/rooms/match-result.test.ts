import { describe, expect, it } from "vitest";
import { resolveMatchResult } from "./match-result.js";

describe("resolveMatchResult", () => {
  it("awards a knockout to the fighter still standing", () => {
    expect(resolveMatchResult({ 1: 0, 2: 40 }, 1)).toEqual({
      reason: "knockout",
      winnerSeat: 2,
      health: { 1: 0, 2: 40 },
    });
  });

  it("draws when both fighters are knocked out in the same tick", () => {
    expect(resolveMatchResult({ 1: 0, 2: 0 }, 1)).toEqual({
      reason: "double-knockout",
      winnerSeat: null,
      health: { 1: 0, 2: 0 },
    });
  });

  it("awards the win on time to the fighter with more health", () => {
    expect(resolveMatchResult({ 1: 80, 2: 60 }, 0)).toEqual({
      reason: "timeout",
      winnerSeat: 1,
      health: { 1: 80, 2: 60 },
    });
  });

  it("draws when time expires with equal health", () => {
    expect(resolveMatchResult({ 1: 60, 2: 60 }, 0)).toEqual({
      reason: "timeout",
      winnerSeat: null,
      health: { 1: 60, 2: 60 },
    });
  });

  it("gives a knockout priority when a hit lands on the final tick", () => {
    expect(resolveMatchResult({ 1: 20, 2: 20 }, 1)).toBeNull();
    expect(resolveMatchResult({ 1: 0, 2: 20 }, 0)).toEqual({
      reason: "knockout",
      winnerSeat: 2,
      health: { 1: 0, 2: 20 },
    });
  });

  it("counts a non-knockout hit on the final tick towards the timeout result", () => {
    expect(resolveMatchResult({ 1: 60, 2: 60 }, 1)).toBeNull();
    expect(resolveMatchResult({ 1: 40, 2: 60 }, 0)).toEqual({
      reason: "timeout",
      winnerSeat: 2,
      health: { 1: 40, 2: 60 },
    });
  });
});
