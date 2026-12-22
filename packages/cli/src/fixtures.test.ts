import { readdirSync, readFileSync } from "node:fs";
import {
  defaultStops,
  hunkTexts,
  matchRules,
  NOT_PLACED_STOP_ID,
  parseFile,
  parseRulePack,
  planCheck,
  type PrInfo,
} from "@prg/core";
import { describe, expect, it } from "vitest";

const root = new URL("../../../", import.meta.url);
const prsDir = new URL("fixtures/prs/", root);

function json(url: URL): unknown {
  return JSON.parse(readFileSync(url, "utf8"));
}

function load(name: string): PrInfo {
  return json(new URL(`${name}.json`, prsDir)) as PrInfo;
}

const pack = parseRulePack(json(new URL("rules/default.json", root)));

const expected = {
  "ci-workflow": ["ci"],
  "docs-only": [],
  "renamed-file": [],
  "sql-migration": ["schema"],
  "stack-bottom-auth": ["auth"],
  "stack-top": ["auth"],
};

const text = expect.any(String);

describe("public PR fixtures", () => {
  it("has an expectation for every file", () => {
    expect(readdirSync(prsDir).sort()).toEqual(Object.keys(expected).map((name) => `${name}.json`));
  });

  it.each(Object.entries(expected))("%s is a PrInfo and matches its areas", (name, areas) => {
    const pr = load(name);
    expect(pr).toStrictEqual({
      ref: { owner: text, repo: text, number: expect.any(Number) },
      title: text,
      headOwner: text,
      headBranch: text,
      baseBranch: text,
      headSha: text,
      state: "merged",
      createdAt: text,
      mergedAt: text,
      files: pr.files.map((file) => ({
        path: text,
        previousPath: file.status === "renamed" ? text : null,
        status: expect.stringMatching(/^(added|modified|removed|renamed)$/),
        patch: file.patch === null ? null : text,
        additions: expect.any(Number),
        deletions: expect.any(Number),
      })),
    });

    const hunks = pr.files.flatMap(parseFile);
    expect(hunks.length).toBeGreaterThan(0);
    const hits = matchRules([...pr.files], hunks, pack);
    expect([...new Set(hits.map((hit) => hit.area))]).toEqual(areas);
    expect(planCheck(hunks, defaultStops(hunks, hits, pack.areaDepths))).toEqual({ ok: true });
  });

  it.each(Object.keys(expected))("%s splits each patch into its hunk texts", (name) => {
    for (const file of load(name).files) {
      expect(hunkTexts(file).join("\n")).toBe(file.patch ?? "");
      expect(hunkTexts(file)).toHaveLength(parseFile(file).length);
    }
  });

  it("gives the auth stop only the hunk that was hit", () => {
    const pr = load("stack-bottom-auth");
    const hunks = pr.files.flatMap(parseFile);
    const stops = defaultStops(hunks, matchRules([...pr.files], hunks, pack), pack.areaDepths);

    expect(stops.map((stop) => [stop.id, stop.hunks.length])).toEqual([
      ["auth", 1],
      [NOT_PLACED_STOP_ID, 16],
    ]);
    const [key] = stops[0]!.hunks;
    const hunk = hunks.find((h) => h.contentHash === key!.contentHash)!;
    expect(hunk.path.endsWith("multi-alg.test.ts")).toBe(true);
    expect(hunk.newRange.start).toBe(430);
  });

  it("keeps a renamed file", () => {
    expect(load("renamed-file").files.map((file) => file.status)).toContain("renamed");
  });

  it("links the two stack layers by branch", () => {
    expect(load("stack-top").baseBranch).toBe(load("stack-bottom-auth").headBranch);
  });
});
