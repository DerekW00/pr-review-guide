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
    ["schema", "db/migrations/001.sql"],
    ["schema", "prisma/schema.prisma"],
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

  it.each([
    ["a new table", "+CREATE TABLE notes (id uuid PRIMARY KEY);"],
    ["a new optional column", "+ALTER TABLE users ADD COLUMN nickname text;"],
    ["a destructive statement in a comment", "+-- DROP TABLE users;"],
    ["a destructive statement in a string", "+INSERT INTO log (note) VALUES ('DROP TABLE users');"],
  ])("rates %s in a migration as schema only", (_, line) => {
    const found = areas("db/migrations/002.sql", line);
    expect(found).toContain("schema");
    expect(found).not.toContain("stored-data");
  });

  it.each([
    ["a dropped column", "+ALTER TABLE users DROP COLUMN email;"],
    ["a dropped table in lower case", "+drop table users;"],
    ["a renamed column", "+ALTER TABLE users RENAME COLUMN name TO full_name;"],
    ["a renamed table", "+ALTER TABLE users RENAME TO people;"],
    ["a new not-null constraint", "+ALTER TABLE users ALTER COLUMN email SET NOT NULL;"],
    ["a changed column type", "+ALTER TABLE users ALTER COLUMN age TYPE bigint;"],
    ["a truncate", "+TRUNCATE TABLE sessions;"],
    ["a delete", "+DELETE FROM sessions WHERE expired;"],
  ])("finds stored-data for %s", (_, line) => {
    expect(areas("db/migrations/002.sql", line)).toContain("stored-data");
  });

  it("finds nothing in an ordinary change", () => {
    expect(areas("src/format.ts", '+const label = "password";', "+// charge the card")).toEqual([]);
  });
});
