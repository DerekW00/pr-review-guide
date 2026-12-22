import { readFileSync } from "node:fs";
import { matchRules, parseFile, parseRulePack, type ChangedFile } from "@prg/core";
import { describe, expect, it } from "vitest";

const pack = parseRulePack(
  JSON.parse(readFileSync(new URL("../../../rules/default.json", import.meta.url), "utf8")),
);

function areas(path: string, ...lines: string[]): string[] {
  const patch = lines.length === 0 ? null : [`@@ -1,9 +1,9 @@`, ...lines].join("\n");
  const file: ChangedFile = { path, previousPath: null, status: "modified", patch, additions: 0, deletions: 0 };
  return [...new Set(matchRules([file], parseFile(file), pack).map((hit) => hit.area))];
}

describe("rules/default.json", () => {
  it.each([
    ["auth", "src/auth/session.ts"],
    ["money", "src/billing/invoice.ts"],
    ["stored-data", "db/migrations/001.sql"],
    ["ci", ".github/workflows/test.yml"],
    ["public-api", "api/openapi.yaml"],
  ])("finds %s in %s", (area, path) => {
    expect(areas(path)).toContain(area);
  });

  it.each([
    ["a skipped test", "src/a.test.ts", '+it.skip("adds", () => {});'],
    ["a removed assertion", "src/a.test.ts", "-  expect(total).toBe(3);"],
    ["a skipped Python test", "tests/test_a.py", "+@pytest.mark.skip"],
  ])("finds %s", (_, path, line) => {
    expect(areas(path, line)).toContain("tests-weakened");
  });

  it("finds nothing in an ordinary change", () => {
    expect(areas("src/format.ts", '+const label = "password";', "+// charge the card")).toEqual([]);
  });
});
