import { describe, expect, it } from "vitest";
import { matchAreas, matchCards, type MatchLayer } from "./card-match.js";
import { hunkKey, parseFile } from "./diff.js";
import { TWO_HUNKS } from "./patches.fixtures.js";
import { defaultStops } from "./plan-check.js";
import { matchRules, parseRulePack, type RulePack } from "./rules.js";
import { triage } from "./triage.js";
import type { ChangedFile, Stop } from "./types.js";

function file(path: string, patch: string | null): ChangedFile {
  return { path, previousPath: null, status: "modified", patch, additions: 0, deletions: 0 };
}

function pack(...rules: object[]): RulePack {
  return parseRulePack({ rules });
}

function rule(id: string, matcher: object, area = "errors", label = "Likely") {
  return { id, area, label, reason: `reason of ${id}`, ...matcher };
}

function layer(pr: number, files: readonly ChangedFile[], extra: Partial<MatchLayer> = {}): MatchLayer {
  const hunks = files.flatMap(parseFile);
  return { pr, commit: `commit-${pr}`, files, hits: [], stops: defaultStops(hunks, []), ...extra };
}

function triaged(pr: number, files: ChangedFile[], rules: RulePack): MatchLayer {
  const hunks = files.flatMap(parseFile);
  const hits = matchRules(files, hunks, rules);
  return layer(pr, files, { hits, stops: defaultStops(hunks, hits, rules.areaDepths) });
}

function stopOf(id: string, files: readonly ChangedFile[], picked: number[]): Stop {
  const keys = files.flatMap(parseFile).map(hunkKey);
  return { id, title: id, hunks: picked.map((index) => keys[index]!) };
}

const TWICE = "@@ -1,0 +1,2 @@\n+retry(a);\n+retry(b);\n@@ -10,0 +12 @@\n+retry(c);";

describe("matchCards", () => {
  it("gives an added and a removed line the part, range, commit, stop and text of their hunk", () => {
    const files = [file("src/a.ts", TWO_HUNKS)];
    const rules = pack(rule("added", { addedLine: "return 2" }), rule("removed", { removedLine: "return 1" }, "authz"));
    const second = parseFile(files[0]!)[1]!;
    const shared = {
      part: { pr: 7, ...hunkKey(second) },
      range: second.newRange,
      commit: "commit-7",
      stopId: "not-placed",
      order: 1,
      label: "Likely",
    };

    expect(matchCards([layer(7, files)], rules)).toEqual([
      { ...shared, card: "authz", rule: "removed", reason: "reason of removed", side: "old", line: 10, text: "  return 1;" },
      { ...shared, card: "errors", rule: "added", reason: "reason of added", side: "new", line: 11, text: "  return 2;" },
    ]);
  });

  it("attaches a whole-file hit to the first hunk of the file only", () => {
    const files = [file("src/a.ts", TWICE)];

    const matches = matchCards([layer(1, files)], pack(rule("path", { paths: ["src/**"] })));

    expect(matches).toMatchObject([{ side: "file", line: 0, text: "", order: 0, range: { start: 1, count: 2 } }]);
  });

  it("gives no match for a file without patch text", () => {
    expect(matchCards([layer(1, [file("src/a.ts", null)])], pack(rule("path", { paths: ["src/**"] })))).toEqual([]);
  });

  it("keeps the first line of one rule in a hunk", () => {
    const matches = matchCards([layer(1, [file("src/a.ts", TWICE)])], pack(rule("r", { addedLine: "retry" })));

    expect(matches.map(({ line, text }) => [line, text])).toEqual([
      [1, "retry(a);"],
      [12, "retry(c);"],
    ]);
  });

  it("gives one match per rule when two rules of one card hit one hunk", () => {
    const rules = pack(rule("b", { addedLine: "retry\\(a" }), rule("a", { addedLine: "retry\\(a" }));

    expect(matchCards([layer(1, [file("src/a.ts", TWICE)])], rules).map((match) => match.rule)).toEqual(["a", "b"]);
  });

  it("counts hunks in reading order: the bottom layer first, then the order of the stops", () => {
    const bottom = [file("src/a.ts", "@@ -1,0 +1 @@\n+retry(a);"), file("src/b.ts", "@@ -1,0 +1 @@\n+retry(b);")];
    const top = [file("src/c.ts", "@@ -1,0 +1 @@\n+retry(c);")];
    const layers = [
      layer(1, bottom, { stops: [stopOf("second-file", bottom, [1]), stopOf("first-file", bottom, [0])] }),
      layer(2, top),
    ];

    const matches = matchCards(layers, pack(rule("r", { addedLine: "retry" })));

    expect(matches.map(({ part, stopId, order, commit }) => [part.path, stopId, order, commit])).toEqual([
      ["src/b.ts", "second-file", 0, "commit-1"],
      ["src/a.ts", "first-file", 1, "commit-1"],
      ["src/c.ts", "not-placed", 2, "commit-2"],
    ]);
  });

  it("never changes a depth", () => {
    const files = [file("src/a.ts", TWICE)];
    const hunks = files.flatMap(parseFile);
    const triagePack = pack(rule("triage", { addedLine: "retry\\(c" }, "stored-data", "Confirmed"));
    const cardPack = pack(rule("card", { addedLine: "retry" }, "auth", "Confirmed"));
    const run = () => {
      const hits = matchRules(files, hunks, triagePack);
      return [triage(files, hunks, hits), defaultStops(hunks, hits)];
    };
    const before = run();

    expect(matchCards([layer(1, files)], cardPack)).not.toEqual([]);
    expect(run()).toEqual(before);
    expect(matchAreas([layer(1, files)])).toEqual([]);
  });
});

describe("matchAreas", () => {
  it("gives each area once, at its first hunk in reading order", () => {
    const files = [file("src/a.ts", TWICE), file("src/b.ts", "@@ -1,0 +1 @@\n+jwt();")];
    const rules = pack(rule("r", { addedLine: "retry" }, "retries"), rule("j", { addedLine: "jwt" }, "auth", "Confirmed"));
    const layers = [triaged(1, files, rules), triaged(2, files, rules)];
    const first = (path: number) => ({ pr: 1, ...hunkKey(files.flatMap(parseFile)[path]!) });

    expect(matchAreas(layers)).toMatchObject([
      { area: "auth", part: first(2), order: 0, commit: "commit-1", stopId: "auth" },
      { area: "retries", part: first(0), order: 1, commit: "commit-1", stopId: "retries" },
    ]);
  });

  it("ignores Possible hits", () => {
    const files = [file("src/a.ts", TWICE)];

    expect(matchAreas([triaged(1, files, pack(rule("r", { addedLine: "retry" }, "retries", "Possible")))])).toEqual([]);
  });
});
