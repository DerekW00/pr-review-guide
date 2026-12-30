import { describe, expect, it } from "vitest";
import { parseFile } from "./diff.js";
import { TWO_HUNKS } from "./patches.fixtures.js";
import { matchRules, parseRulePack } from "./rules.js";
import { RETRY_LINES, RETRY_RULE, SQL_RULE } from "./rules.fixtures.js";
import type { ChangedFile } from "./types.js";

function file(path: string, patch: string | null): ChangedFile {
  return { path, previousPath: null, status: "modified", patch, additions: 0, deletions: 0 };
}

function match(files: ChangedFile[], ...rules: object[]) {
  return matchRules(files, files.flatMap(parseFile), parseRulePack({ rules }));
}

describe("skipTests", () => {
  const pack = parseRulePack({
    rules: [
      { id: "path", area: "auth", label: "Likely", reason: "file", paths: ["**/auth/**"], skipTests: true },
      { id: "line", area: "auth", label: "Confirmed", reason: "code", addedLine: "jwt", skipTests: true },
    ],
  });
  const labels = (path: string, previousPath: string | null = null) => {
    const files = [{ path, previousPath, status: "modified" as const, patch: "@@ -1,0 +1 @@\n+jwt()", additions: 1, deletions: 0 }];
    return matchRules(files, files.flatMap(parseFile), pack).map((hit) => hit.label);
  };

  it("labels the hits of a test file Possible", () => {
    expect(labels("src/auth/a.test.ts")).toEqual(["Possible", "Possible"]);
    expect(labels("src/auth/a.ts")).toEqual(["Likely", "Confirmed"]);
  });

  it("keeps the labels of a source file renamed into a test path", () => {
    expect(labels("src/auth/__tests__/a.ts", "src/auth/a.ts")).toEqual(["Likely", "Confirmed"]);
  });
});

describe("matchRules", () => {
  it("hits a keyword in code, not in a comment or a string", () => {
    expect(match([file("src/a.ts", RETRY_LINES)], RETRY_RULE)).toEqual([
      {
        area: "retries",
        label: "Likely",
        path: "src/a.ts",
        line: 12,
        side: "new",
        ruleId: "retry",
        reason: "Retry behavior changed",
      },
    ]);
  });

  it("cites the line in the new file for added lines and in the old file for removed lines", () => {
    const rule = { ...RETRY_RULE, addedLine: "return 2", removedLine: "return 1" };

    expect(match([file("src/a.ts", TWO_HUNKS)], rule).map(({ line, side }) => [line, side])).toEqual([
      [11, "new"],
      [10, "old"],
    ]);
  });

  it("gives one hit at line 0 for each file that a path rule matches", () => {
    const files = [
      file("db/migrations/001.sql", null),
      file("top.sql", RETRY_LINES),
      file("src/sql.ts", null),
    ];

    expect(match(files, SQL_RULE).map(({ path, line, side, label }) => [path, line, side, label])).toEqual([
      ["db/migrations/001.sql", 0, "file", "Confirmed"],
      ["top.sql", 0, "file", "Confirmed"],
    ]);
  });

  it("limits a line rule to the files its paths and exts select", () => {
    const rule = { ...RETRY_RULE, paths: ["src/**"], exts: ["ts"] };
    const files = [
      file("src/a.ts", RETRY_LINES),
      file("src/a.py", RETRY_LINES),
      file("lib/a.ts", RETRY_LINES),
    ];

    expect(match(files, rule).map((hit) => hit.path)).toEqual(["src/a.ts"]);
  });

  it("matches path rules against the previous path of a renamed file", () => {
    const renamed: ChangedFile = {
      ...file("docs/ci.yml", null),
      previousPath: ".github/workflows/ci.yml",
      status: "renamed",
    };
    const rule = { id: "ci-file", area: "ci", label: "Confirmed", reason: "x", paths: [".github/workflows/**"] };

    expect(match([renamed], rule)).toMatchObject([{ ruleId: "ci-file", path: "docs/ci.yml" }]);
  });

  it("lowers line hits in a file type it cannot mask to Possible", () => {
    const hits = match([file("ci.yml", RETRY_LINES)], RETRY_RULE);

    expect(hits.map((hit) => [hit.line, hit.label])).toEqual([
      [10, "Possible"],
      [11, "Possible"],
      [12, "Possible"],
    ]);
  });
});

describe("parseRulePack", () => {
  it.each([
    ["an unknown label", { ...RETRY_RULE, label: "Certain" }],
    ["no matcher", { id: "x", area: "a", label: "Likely", reason: "r" }],
    ["an empty path list", { ...SQL_RULE, paths: [] }],
    ["a broken regular expression", { ...RETRY_RULE, addedLine: "(" }],
    ["a misspelled key", { ...SQL_RULE, addedLines: "x" }],
    ["an invalid glob", { ...SQL_RULE, paths: ["src/{a,{b,c}}"] }],
  ])("rejects a rule with %s", (_, rule) => {
    expect(() => parseRulePack({ rules: [rule] })).toThrow();
  });

  it("reports an invalid glob via safeParse instead of throwing a SyntaxError", () => {
    expect(() => parseRulePack({ rules: [{ ...SQL_RULE, paths: ["src/{a"] }] })).toThrow(/glob/i);
  });
});
