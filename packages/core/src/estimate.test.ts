import { describe, expect, it } from "vitest";
import { minutesFor, readUnits, sizeGuess, type ReadUnit, type UnitSize } from "./estimate.js";
import { PartKey } from "./record.js";
import type { TimeFile } from "./reading-time.js";
import type { Depth } from "./types.js";

const TODAY = "2026-12-25";

function size(depth: Depth, lines: number, prs = 1): UnitSize {
  return { depth, lines, prs };
}

function section(occurrence: number, lines: number, seconds: number, day = "2026-12-20"): TimeFile["sections"][number] {
  const first = PartKey.parse({ pr: 7, path: "src/a.ts", contentHash: "0123456789abcdef", occurrence });
  return { first, lines, seconds, endSeen: true, day };
}

function file(depth: Depth, lines: number, sections: TimeFile["sections"]): TimeFile {
  return { version: 1, unit: "octo/widgets#7", depth, lines, prs: 1, last: null, sections, concepts: [] };
}

function readInFull(depth: Depth, lines: number, minutes: number): TimeFile {
  return file(depth, lines, [section(0, lines, minutes * 60)]);
}

function units(kind: ReadUnit["kind"], y: number, n: number): ReadUnit[] {
  return Array.from({ length: n }, () => ({ kind, y, day: "2026-12-20" }));
}

const light = [
  readInFull("Standard", 120, 12),
  readInFull("Skim", 20, 4),
  readInFull("Standard", 60, 9),
  readInFull("Standard", 200, 20),
  readInFull("Skim", 40, 5),
];

describe("the guess from size", () => {
  it.each([
    ["Skim", 20, 1, 7.5, 10],
    ["Standard", 120, 1, 27.8, 30],
    ["Critical", 90, 1, 33.7, 40],
    ["Deep", 300, 1, 55.0, 60],
    ["Critical", 60, 5, 37.1, 40],
    ["Critical", 300, 3, 64.0, 75],
    ["Deep", 1000, 1, 160.0, "over_90"],
  ] as const)("%s, %i lines, %i PRs", (depth, lines, prs, guess, shown) => {
    expect(sizeGuess(size(depth, lines, prs))).toBeCloseTo(guess, 1);
    expect(minutesFor(size(depth, lines, prs), [])).toEqual({ shown, units: 0 });
  });
});

describe("after five light units", () => {
  const read = readUnits(light, TODAY);

  it("takes y from each", () => {
    expect(read.map(({ y }) => Number(y.toFixed(2)))).toEqual([-0.84, -0.63, -0.75, -0.63, -0.84]);
  });

  it.each([
    ["Standard", 60, 19.1, 12, 5],
    ["Skim", 20, 7.5, 5, 5],
    ["Standard", 120, 27.8, 20, 5],
    ["Critical", 90, 33.7, 40, 0],
  ] as const)("shows a %s unit of %i lines", (depth, lines, guess, shown, used) => {
    expect(sizeGuess(size(depth, lines))).toBeCloseTo(guess, 1);
    expect(minutesFor(size(depth, lines), read)).toEqual({ shown, units: used });
  });

  it("stays at the guess with four", () => {
    expect(minutesFor(size("Standard", 120), read.slice(1))).toEqual({ shown: 30, units: 0 });
  });

  it("never goes below 400 lines an hour", () => {
    expect(minutesFor(size("Standard", 400), read).shown).toBe(60);
  });

  it("does not move much for one very slow unit", () => {
    const slow = readUnits([...light.slice(0, 4), readInFull("Skim", 40, 400)], TODAY);
    expect(minutesFor(size("Standard", 120), slow)).toEqual({ shown: 20, units: 5 });
  });
});

describe("minutesFor", () => {
  it("keeps the guess for heavy units that were read fast", () => {
    expect(minutesFor(size("Deep", 300), units("heavy", -1, 12))).toEqual({ shown: 60, units: 0 });
  });

  it("makes a heavy unit longer for a slow reader", () => {
    expect(minutesFor(size("Deep", 300), units("heavy", 0.4, 5))).toEqual({ shown: 75, units: 5 });
  });

  it("uses the last 12 of the same kind, by day", () => {
    const old = units("light", 2, 12).map((unit) => ({ ...unit, day: "2026-12-01" }));
    const recent = units("light", 0, 12);
    expect(minutesFor(size("Standard", 120), [...recent, ...old])).toEqual({ shown: 30, units: 12 });
  });

  it("uses the newest 12 when more were read on one day", () => {
    const fast = Array.from({ length: 12 }, () => readInFull("Standard", 120, 9));
    const slow = Array.from({ length: 12 }, () => readInFull("Standard", 120, 60));
    expect(minutesFor(size("Standard", 120), readUnits([...fast, ...slow], TODAY))).toEqual({ shown: 20, units: 12 });
  });

  it("is at most three times the guess", () => {
    expect(minutesFor(size("Skim", 20), units("light", Math.log(8), 12)).shown).toBe(25);
  });

  it("never gives a heavy unit less than its guess, whatever was read", () => {
    let seed = 1;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let run = 0; run < 200; run += 1) {
      const unit = size(random() < 0.5 ? "Deep" : "Critical", Math.floor(random() * 600), 1 + Math.floor(random() * 4));
      const read = Array.from({ length: Math.floor(random() * 20) }, (): ReadUnit => {
        return { kind: "heavy", y: (random() - 0.5) * 2 * Math.log(8), day: "2026-12-20" };
      });
      const shown = minutesFor(unit, read).shown;
      const atGuess = minutesFor(unit, []).shown;
      expect(shown === "over_90" || (atGuess !== "over_90" && shown >= atGuess)).toBe(true);
    }
  });
});

describe("readUnits", () => {
  it("gives half a unit read at the same speed the same y", () => {
    const full = sizeGuess(size("Standard", 120)) * 30;
    const half = (5 + (sizeGuess(size("Standard", 120)) - 5) / 2) * 30;
    const [whole] = readUnits([file("Standard", 120, [section(0, 120, full)])], TODAY);
    const [part] = readUnits([file("Standard", 120, [section(0, 60, half)])], TODAY);
    expect(part?.y).toBeCloseTo(whole?.y ?? Number.NaN, 10);
    expect(whole?.y).toBeCloseTo(Math.log(0.5), 10);
  });

  it("adds the time of the top and leaves out sections that were not read to the end", () => {
    const top = { first: null, lines: 0, seconds: 600, endSeen: false, day: "2026-12-21" };
    const glance = { ...section(1, 60, 6000), endSeen: false };
    const [unit] = readUnits([file("Standard", 120, [top, section(0, 60, 600), glance])], TODAY);
    expect(unit).toEqual({ kind: "light", y: expect.closeTo(Math.log(20 / (5 + (sizeGuess(size("Standard", 120)) - 5) / 2)), 10), day: "2026-12-21" });
  });

  it.each([
    ["less than half was read", file("Standard", 120, [section(0, 59, 600)])],
    ["it has no logic lines", file("Skim", 0, [section(0, 0, 600)])],
    ["it was read today", file("Standard", 60, [section(0, 60, 600, TODAY)])],
  ])("leaves a unit out when %s", (_, unit) => {
    expect(readUnits([unit], TODAY)).toEqual([]);
  });

  it("bounds y on both sides", () => {
    const read = readUnits([readInFull("Skim", 20, 4000), file("Skim", 20, [section(0, 20, 20)])], TODAY);
    expect(read.map(({ y }) => y)).toEqual([Math.log(8), -Math.log(8)]);
  });
});
