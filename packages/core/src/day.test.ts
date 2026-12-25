import { describe, expect, it } from "vitest";
import { rankUnits, type DayCandidate } from "./day.js";
import type { Depth } from "./types.js";

function candidate(id: string, depth: Depth, lowMinutes: number, highMinutes: number, day = 1): DayCandidate {
  return { id, depth, timeBand: { lowMinutes, highMinutes }, createdAt: `2026-12-0${day}T00:00:00Z` };
}

function ids(candidates: readonly DayCandidate[]) {
  return rankUnits(candidates).map(({ id }) => id);
}

describe("rankUnits", () => {
  it("puts the deepest unit first, however long it takes, and keeps every unit", () => {
    const units = [
      candidate("skim", "Skim", 1, 3),
      candidate("standard", "Standard", 5, 10),
      candidate("critical", "Critical", 200, 450),
    ];
    expect(ids(units)).toEqual(["critical", "standard", "skim"]);
  });

  it("puts the older of two equal depths first, then the smaller id", () => {
    expect(ids([candidate("a", "Deep", 1, 2, 2), candidate("b", "Deep", 1, 2, 1)])).toEqual(["b", "a"]);
    expect(ids([candidate("b", "Deep", 1, 2), candidate("a", "Deep", 1, 2)])).toEqual(["a", "b"]);
  });
});
