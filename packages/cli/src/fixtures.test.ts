import { readdirSync, readFileSync } from "node:fs";
import {
  defaultStops,
  hunkKey,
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

describe("licenses of copied fixture code", () => {
  const rows = readFileSync(new URL("fixtures/LICENSES.md", root), "utf8")
    .split("\n")
    .map((line) => line.split("|").map((cell) => cell.trim()));
  const names = Object.keys(expected).map(load).map(({ ref }) => `${ref.owner}/${ref.repo}`);

  it.each([...new Set(names)])("has the full license text of %s", (name) => {
    const [, , , copyright = "", , link = ""] = rows.find((row) => row[1] === name) ?? [];
    const [, path = ""] = /^\[.+\]\((licenses\/.+\.txt)\)$/.exec(link) ?? [];
    const license = readFileSync(new URL(`fixtures/${path}`, root), "utf8");
    expect(license.split("\n").map((line) => line.trim())).toContain(copyright.replaceAll("`", ""));
    expect(license).toMatch(/WARRANTIES OR CONDITIONS OF ANY KIND|WITHOUT WARRANTY OF ANY KIND/);
  });
});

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

  it.each(["stack-bottom-auth", "stack-top"])("%s has an auth stop that holds the source hunks", (name) => {
    const pr = load(name);
    const hunks = pr.files.flatMap(parseFile);
    const stops = defaultStops(hunks, matchRules([...pr.files], hunks, pack), pack.areaDepths);
    const source = hunks.filter((hunk) => hunk.path.includes("/jwt/") && !hunk.path.endsWith(".test.ts"));

    expect(stops.map((stop) => stop.id)).toEqual(["auth", NOT_PLACED_STOP_ID]);
    expect(source.length).toBeGreaterThan(0);
    expect(stops[0]?.hunks).toEqual(source.map(hunkKey));
  });

  it("keeps a renamed file", () => {
    expect(load("renamed-file").files.map((file) => file.status)).toContain("renamed");
  });

  it("links the two stack layers by branch", () => {
    expect(load("stack-top").baseBranch).toBe(load("stack-bottom-auth").headBranch);
  });
});
