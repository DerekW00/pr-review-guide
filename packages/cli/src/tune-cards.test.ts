import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseRulePack, type PrInfo } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { servePrs, type FixturePr } from "./fixtures-runner.js";
import type { Runner } from "./gh.js";
import { runTune } from "./tune.js";

const root = new URL("../../../", import.meta.url);
const prsDir = new URL("fixtures/prs/", root);
const fixtures = readdirSync(prsDir).map((name) => JSON.parse(readFileSync(new URL(name, prsDir), "utf8")) as PrInfo);
const template = JSON.parse(readFileSync(new URL("fixtures/meetings/prs/first-catch.json", root), "utf8")) as FixturePr;
const cardIds = [
  ...new Set(
    parseRulePack(JSON.parse(readFileSync(new URL("rules/cards.json", root), "utf8"))).rules.map((rule) => rule.area),
  ),
];
const emptyCatch = "try { run(); } catch {}";

let configDir: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-tune-cards-"));
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

function pr(number: number, day: string, line = emptyCatch, over: Partial<FixturePr> = {}): FixturePr {
  return {
    ...template,
    ref: { ...template.ref, number },
    title: `Secret title of change ${number}`,
    headBranch: `secret-branch-${number}`,
    headSha: String(number % 10).repeat(40),
    createdAt: `${day}T12:00:00Z`,
    comments: [],
    files: [
      {
        path: `src/secret-${number}.ts`,
        previousPath: null,
        status: "modified",
        patch: `@@ -1,1 +1,2 @@\n export const kept = ${number};\n+${line}`,
        additions: 1,
        deletions: 0,
      },
    ],
    ...over,
  };
}

function tune(prs: readonly FixturePr[], run: Runner = servePrs([...prs])) {
  return runTune(run, { limit: 100, configDir });
}

function cardRows(text: string): Map<string, string> {
  const block = /^Cards \(units matched, most units in 30 days\):\n((?: {2}.*\n)*)(?=Top rules by hits:)/m.exec(text);
  expect(block, text).not.toBeNull();
  return new Map(
    (block?.[1] ?? "")
      .trimEnd()
      .split("\n")
      .map((row) => {
        const [id = "", ...rest] = row.trim().split("  ");
        return [id, rest.join("  ")];
      }),
  );
}

async function catches(prs: readonly FixturePr[]): Promise<string | undefined> {
  return cardRows((await tune(prs)).text).get("errors-swallowed-failure");
}

function writeCardRules(value: unknown): void {
  mkdirSync(join(configDir, "card-rules"), { recursive: true });
  const name = `${template.ref.owner}__${template.ref.repo}.json`;
  writeFileSync(join(configDir, "card-rules", name), typeof value === "string" ? value : JSON.stringify(value));
}

const rule = { id: "private-card", label: "Likely", reason: "x", exts: ["ts"], addedLine: "secretCall" };

describe("tune card counts", () => {
  it("lists all 12 cards at zero on the public fixtures, in the order of the card rules", async () => {
    const rows = cardRows((await tune(fixtures.map((each) => ({ ...each, comments: [] })))).text);
    expect(cardIds).toHaveLength(12);
    expect([...rows.keys()]).toEqual(cardIds);
    expect(new Set(rows.values())).toEqual(new Set(["0  0  does not return"]));
  });

  it("says that a card returns when two units are 30 days apart", async () => {
    await expect(catches([pr(1, "2026-11-01"), pr(2, "2026-12-01")])).resolves.toBe("2  2  returns");
  });

  it("says that a card does not return when two units are 31 days apart", async () => {
    await expect(catches([pr(1, "2026-11-01"), pr(2, "2026-12-02")])).resolves.toBe("2  1  does not return");
  });

  it("gives the most units of any 30 days", async () => {
    const prs = ["2026-08-01", "2026-10-01", "2026-10-11", "2026-10-21", "2026-12-20"].map((day, i) => pr(i + 1, day));
    await expect(catches(prs)).resolves.toBe("5  3  returns");
  });

  it("counts a stack that matches in both layers as one unit, at its oldest date", async () => {
    const bottom = pr(1, "2026-10-01");
    const top = pr(2, "2026-11-30", emptyCatch, { baseBranch: bottom.headBranch });
    await expect(catches([bottom, top])).resolves.toBe("1  1  does not return");
    await expect(catches([bottom, top, pr(3, "2026-12-01")])).resolves.toBe("2  1  does not return");
  });

  it.each([
    ["Likely", "1  1  does not return"],
    ["Possible", "0  0  does not return"],
  ])("counts a %s match as %s", async (label, row) => {
    writeCardRules({ rules: [{ ...rule, label, area: "retry-which-errors" }] });
    const rows = cardRows((await tune([pr(1, "2026-12-01", "secretCall();")])).text);
    expect(rows.get("retry-which-errors")).toBe(row);
  });

  it("does not print the area or the id of a private rule", async () => {
    writeCardRules({ rules: [{ ...rule, area: "private-area" }] });
    const { exitCode, text } = await tune([pr(1, "2026-12-01", "secretCall();")]);
    expect(exitCode).toBe(0);
    expect([...cardRows(text).keys()]).toEqual(cardIds);
    expect(text).not.toContain("private-area");
    expect(text).not.toContain("private-card");
  });

  it("exits 2 for a bad private card file before any PR is read and names no repository", async () => {
    writeCardRules("{");
    const prs = [pr(1, "2026-12-01")];
    const gh = servePrs(prs);
    const paths: string[] = [];
    const { exitCode, text } = await tune(prs, (args) => {
      paths.push(args[3] ?? "");
      return gh(args);
    });
    expect({ exitCode, text }).toEqual({ exitCode: 2, text: "a private card rules file is not JSON" });
    expect(paths.filter((path) => /^repos\/.*\/pulls/.test(path))).toEqual([]);
  });

  it("holds no path, title, branch or repository", async () => {
    const prs = [pr(1, "2026-12-01"), pr(2, "2026-12-02")];
    const block = [...cardRows((await tune(prs)).text)].join("\n");
    for (const secret of ["secret", "Secret", template.ref.owner, template.ref.repo, "src/", "main"]) {
      expect(block).not.toContain(secret);
    }
  });
});
