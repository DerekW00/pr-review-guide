import { describe, expect, it } from "vitest";
import { hunkKey, parseFile } from "./diff.js";
import { defaultStops, NOT_PLACED_STOP_ID, planCheck } from "./plan-check.js";
import type { AreaHit, ChangedFile, Depth, HitSide, Hunk, MatchLabel, Stop } from "./types.js";

function file(path: string, patch: string): ChangedFile {
  return { path, previousPath: null, status: "modified", patch, additions: 0, deletions: 0 };
}

const SAME = "@@ -1,0 +1,1 @@\n+const x = 1;";
const TWICE = "@@ -1,0 +1,1 @@\n+retry();\n@@ -10,0 +11,1 @@\n+retry();";
const hunks = [file("a.ts", SAME), file("b.ts", SAME), file("c.ts", TWICE)].flatMap(parseFile);
const keys = hunks.map(hunkKey);

function stop(id: string, picked: number[]): Stop {
  return { id, title: id, hunks: picked.map((i) => keys[i]!) };
}

describe("planCheck", () => {
  it("accepts a plan that holds every hunk once", () => {
    expect(planCheck(hunks, [stop("one", [0, 1]), stop("two", [2, 3])])).toEqual({ ok: true });
  });

  it("reports a missing hunk", () => {
    const result = planCheck(hunks, [stop("one", [0, 1, 2])]);
    expect(result).toEqual({ ok: false, missing: [keys[3]], duplicated: [] });
  });

  it("reports a hunk that is in two stops, once", () => {
    const result = planCheck(hunks, [stop("one", [0, 1, 2, 3]), stop("two", [1])]);
    expect(result).toEqual({ ok: false, missing: [], duplicated: [keys[1]] });
  });

  it("counts the same change in two files as two hunks", () => {
    expect(keys[0]!.contentHash).not.toBe(keys[1]!.contentHash);
    expect(planCheck(hunks, [stop("one", [0, 2, 3])])).toEqual({ ok: false, missing: [keys[1]], duplicated: [] });
  });

  it("counts two identical hunks in one file as two hunks", () => {
    expect(keys[2]!.contentHash).toBe(keys[3]!.contentHash);
    expect(planCheck(hunks, [stop("one", [0, 1, 2])])).toEqual({ ok: false, missing: [keys[3]], duplicated: [] });
  });

  it("reports a key that matches no hunk", () => {
    const ghost = { ...keys[0]!, path: "gone.ts" };
    const result = planCheck(hunks, [stop("one", [0, 1, 2, 3]), { id: "x", title: "x", hunks: [ghost] }]);
    expect(result).toEqual({ ok: false, missing: [], duplicated: [ghost] });
  });

  it("accepts an empty change with no stops", () => {
    expect(planCheck([], [])).toEqual({ ok: true });
  });
});

describe("defaultStops", () => {
  const hit: AreaHit = { area: "auth", label: "Confirmed", path: "a.ts", line: 1, side: "new", ruleId: "r", reason: "t" };

  it("always gives a plan that passes the check", () => {
    expect(planCheck(hunks, defaultStops(hunks, []))).toEqual({ ok: true });
    expect(planCheck(hunks, defaultStops(hunks, [hit]))).toEqual({ ok: true });
  });

  it("puts hunks with no hit in the not-placed stop, last", () => {
    const stops = defaultStops(hunks, [hit]);
    expect(stops.map((s) => s.id)).toEqual(["auth", NOT_PLACED_STOP_ID]);
    expect(stops[1]!.hunks).toHaveLength(3);
  });

  it("does not place a hunk from a Possible hit", () => {
    const stops = defaultStops(hunks, [{ ...hit, label: "Possible" }]);
    expect(stops.map((s) => s.id)).toEqual([NOT_PLACED_STOP_ID]);
  });

  function areaHit(area: string, path: string, line: number, side: HitSide, label: MatchLabel = "Confirmed"): AreaHit {
    return { area, label, path, line, side, ruleId: `${area}-rule`, reason: "t" };
  }

  it("reads source files first, then tests, then generated, lock and doc files, by path in each group", () => {
    const paths = [
      "README.md",
      "a.test.ts",
      "pnpm-lock.yaml",
      "z.ts",
      "docs/a.mdx",
      "__tests__/view.snap",
      "tests/b.py",
      "notes.txt",
      "b.ts",
      "dist/a.js",
    ];
    const mixed = paths.flatMap((path) => parseFile(file(path, SAME)));
    const hits = paths.map((path) => fileHit("auth", path));
    const expected = [
      "b.ts",
      "z.ts",
      "a.test.ts",
      "tests/b.py",
      "README.md",
      "__tests__/view.snap",
      "dist/a.js",
      "docs/a.mdx",
      "notes.txt",
      "pnpm-lock.yaml",
    ];

    for (const given of [[], hits]) {
      expect(defaultStops(mixed, given)[0]?.hunks.map((key) => key.path)).toEqual(expected);
    }
  });

  function fileHit(area: string, path: string, label: MatchLabel = "Confirmed"): AreaHit {
    return areaHit(area, path, 0, "file", label);
  }

  function placed(input: Hunk[], hits: AreaHit[], areaDepths?: Record<string, Depth>) {
    const stops = defaultStops(input, hits, areaDepths);
    expect(planCheck(input, stops)).toEqual({ ok: true });
    return stops.map((s) => [s.id, s.hunks]);
  }

  const ids = (input: Hunk[], hits: AreaHit[], areaDepths?: Record<string, Depth>) =>
    placed(input, hits, areaDepths).map(([id]) => id);

  it("places only the hunk that holds the hit line", () => {
    const two = parseFile(file("a.ts", "@@ -1,5 +1,5 @@\n+one\n@@ -20,6 +20,6 @@\n+two"));
    const [first, second] = two.map(hunkKey);
    expect(placed(two, [areaHit("auth", "a.ts", 22, "new")])).toEqual([
      ["auth", [second]],
      [NOT_PLACED_STOP_ID, [first]],
    ]);
  });

  it("reads an old-side hit against the old range", () => {
    const one = parseFile(file("a.ts", "@@ -10,3 +40,3 @@\n-a\n+b"));
    expect(ids(one, [areaHit("auth", "a.ts", 11, "old")])).toEqual(["auth"]);
    expect(ids(one, [areaHit("auth", "a.ts", 11, "new")])).toEqual([NOT_PLACED_STOP_ID]);
  });

  it("places every hunk of a file on a file hit", () => {
    const inC = hunks.filter((h) => h.path === "c.ts");
    expect(placed(inC, [fileHit("ci", "c.ts")])).toEqual([["ci", inC.map(hunkKey)]]);
  });

  it.each([
    ["has the higher depth", "Confirmed"],
    ["ties on depth and sorts first", "Likely"],
  ] as const)("puts a hunk in the area that %s, in either hit order", (_, label) => {
    const one = parseFile(file("a.ts", SAME));
    const hits = [fileHit("stored-data", "a.ts"), fileHit("ci", "a.ts", label)];
    expect(ids(one, hits)).toEqual(["ci"]);
    expect(ids(one, [...hits].reverse())).toEqual(["ci"]);
  });

  const three = ["a.ts", "b.sql", "z.yml"].flatMap((path) => parseFile(file(path, SAME)));
  const threeHits = [fileHit("stored-data", "a.ts"), fileHit("ci", "z.yml"), fileHit("public-api", "b.sql")];

  it("orders stops by depth, then by first path, with not-placed last", () => {
    const input = [...parseFile(file("0.ts", SAME)), ...three];
    expect(ids(input, threeHits)).toEqual(["ci", "stored-data", "public-api", NOT_PLACED_STOP_ID]);
  });

  it("uses the area depths of the pack", () => {
    expect(ids(three, threeHits, { "public-api": "Critical", ci: "Standard" })).toEqual([
      "public-api",
      "stored-data",
      "ci",
    ]);
  });
});
