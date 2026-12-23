import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFile, type PrInfo, type PublicCase } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CARDS_DIR, readCards } from "./card-store.js";
import { CASES_FILE, readCases } from "./case-store.js";
import { UserError } from "./errors.js";

const MEETINGS = fileURLToPath(new URL("../../../fixtures/meetings", import.meta.url));

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "prg-cases-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function refusal(source: string): Promise<string> {
  const path = join(dir, "cases.json");
  writeFileSync(path, source);
  const error: unknown = await readCases(path).catch((thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(UserError);
  return (error as UserError).message;
}

function notes({ decision, look, limits }: PublicCase): string[] {
  return limits === null ? [decision, look] : [decision, look, limits];
}

describe("readCases", () => {
  it("gives no case when there is no file", async () => {
    await expect(readCases(join(dir, "none.json"))).resolves.toEqual([]);
  });

  it("names the case and the field of a broken file", async () => {
    const [first] = await readCases(join(MEETINGS, "cases.json"));
    const top = { license: "CC-BY-4.0", covers: "Our own notes in this file." };

    expect(await refusal(JSON.stringify({ ...top, cases: [{ ...first, line: 0 }] }))).toMatch(
      /^cases file is not valid: case note-lookup: line: /,
    );
    expect(await refusal(JSON.stringify({ ...top, cases: [{ ...first, id: 7 }] }))).toMatch(
      /^cases file is not valid: case 1: id: /,
    );
    expect(await refusal(JSON.stringify({ ...top, cases: [first, first] }))).toBe(
      "cases file is not valid: case note-lookup: id: two cases have one id",
    );
    expect(await refusal(JSON.stringify({ ...top, license: "MIT", cases: [] }))).toMatch(
      /^cases file is not valid: license: /,
    );
    expect(await refusal("{")).toBe("cases file is not valid: not JSON");
  });
});

describe("the shipped cases", () => {
  it("are two for each of the twelve cards", async () => {
    const cases = await readCases(CASES_FILE);
    const cards = await readCards(CARDS_DIR);
    const perCard = new Map<string, number>();
    for (const { card } of cases) perCard.set(card, (perCard.get(card) ?? 0) + 1);

    expect(cases).toHaveLength(24);
    expect([...perCard.keys()].sort()).toEqual([...cards.keys()].sort());
    expect([...perCard.values()]).toEqual(Array.from({ length: 12 }, () => 2));
  });

  it("state no limit in six cases only", async () => {
    const cases = await readCases(CASES_FILE);

    expect(cases.filter((each) => each.limits === null).map((each) => each.id)).toEqual([
      "supabase-js-2732",
      "airflow-72327",
      "pnpm-15578",
      "gitea-40274",
      "tanstack-query-12131",
      "vite-23728",
    ]);
  });

  it("hold plain notes: one decision sentence, no code, no name and no verdict", async () => {
    for (const each of await readCases(CASES_FILE)) {
      expect(each.decision, each.id).not.toMatch(/[.!?] /);
      for (const text of notes(each)) {
        expect(text, each.id).not.toMatch(/[`{};]|=>|@\w/);
        expect(text, each.id).not.toMatch(/\bapprov|\bLGTM\b|\bsafe\b|\blearned\b|\breviewer\b|\d\s*%/i);
      }
    }
  });

  it("name the other half of the two-step migration", async () => {
    const cases = await readCases(CASES_FILE);
    const text = (id: string) => notes(cases.find((each) => each.id === id)!).join(" ");

    expect(text("posthog-100627")).toContain("#100630");
    expect(text("posthog-100630")).toContain("#100627");
  });
});

describe("the fixture cases", () => {
  it("each cite one hunk of their PR", async () => {
    const cases = await readCases(join(MEETINGS, "cases.json"));

    expect(cases.map((each) => [each.id, each.card, each.limits === null])).toEqual([
      ["note-lookup", "authz-which-rows", false],
      ["rate-fetch", "timeout-on-outbound-call", true],
    ]);
    for (const each of cases) {
      const pr = JSON.parse(readFileSync(join(MEETINGS, "case-prs", `${each.id}.json`), "utf8")) as PrInfo;
      expect(`${pr.ref.owner}/${pr.ref.repo}#${pr.ref.number}`).toBe(`${each.repo}#${each.pr}`);
      expect(pr.headSha).toBe(each.headSha);
      const holding = pr.files
        .filter((changed) => changed.path === each.path)
        .flatMap(parseFile)
        .filter((hunk) => {
          const range = each.side === "old" ? hunk.oldRange : hunk.newRange;
          return range.start <= each.line && each.line < range.start + range.count;
        });
      expect(holding, each.id).toHaveLength(1);
    }
  });
});
