import { describe, expect, it } from "vitest";
import { planDay, type DayCandidate } from "./day.js";
import type { Depth } from "./types.js";

function candidate(id: string, depth: Depth, lowMinutes: number, highMinutes: number, day = 1): DayCandidate {
  return { id, depth, timeBand: { lowMinutes, highMinutes }, createdAt: `2026-12-0${day}T00:00:00Z` };
}

function ids(candidates: readonly DayCandidate[]) {
  return planDay(candidates, 60).map(({ id }) => id);
}

describe("planDay", () => {
  it("spends minutes only on units that fit and still tries the next one", () => {
    const planned = planDay(
      [
        candidate("skim", "Skim", 1, 3),
        candidate("standard", "Standard", 5, 10),
        candidate("second", "Critical", 20, 45, 2),
        candidate("first", "Critical", 20, 45, 1),
      ],
      60,
    );
    expect(planned.map(({ id, fits }) => [id, fits])).toEqual([
      ["first", true],
      ["second", false],
      ["standard", true],
      ["skim", true],
    ]);
  });

  it("fits a unit whose high end is exactly the minutes left", () => {
    expect(planDay([candidate("a", "Deep", 15, 30)], 30)[0]?.fits).toBe(true);
    expect(planDay([candidate("a", "Deep", 15, 30)], 29)[0]?.fits).toBe(false);
  });

  it("puts the older of two equal depths first, then the smaller id", () => {
    expect(ids([candidate("a", "Deep", 1, 2, 2), candidate("b", "Deep", 1, 2, 1)])).toEqual(["b", "a"]);
    expect(ids([candidate("b", "Deep", 1, 2), candidate("a", "Deep", 1, 2)])).toEqual(["a", "b"]);
  });
});
