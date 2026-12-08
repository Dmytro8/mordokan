import { describe, expect, it } from "vitest";
import { resolveMatchResult } from "./match-result.js";

describe("resolveMatchResult", () => {
  it("awards a knockout to the fighter still standing", () => {
    expect(resolveMatchResult({ 1: 0, 2: 40 })).toEqual({
      reason: "knockout",
      winnerSeat: 2,
      health: { 1: 0, 2: 40 },
    });
  });

  it("draws when both fighters are knocked out in the same tick", () => {
    expect(resolveMatchResult({ 1: 0, 2: 0 })).toEqual({
      reason: "double-knockout",
      winnerSeat: null,
      health: { 1: 0, 2: 0 },
    });
  });

  it("keeps the match active while both fighters are standing", () => {
    expect(resolveMatchResult({ 1: 100, 2: 20 })).toBeNull();
  });
});
