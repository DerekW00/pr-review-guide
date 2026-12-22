import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEPTHS, parseRulePack, triage, type AreaHit, type PrInfo } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GhError, type Runner } from "./gh.js";
import { runTune } from "./tune.js";

const root = new URL("../../../", import.meta.url);
const prsDir = new URL("fixtures/prs/", root);
const fixtures = readdirSync(prsDir).map(
  (name) => JSON.parse(readFileSync(new URL(name, prsDir), "utf8")) as PrInfo,
);
const defaultRulesPath = fileURLToPath(new URL("rules/default.json", root));

const titleOf = (pr: PrInfo) => `Secret title of change ${pr.ref.number}`;

function fakeGh(prs: readonly PrInfo[], reported: (pr: PrInfo) => number = (pr) => pr.files.length): Runner {
  return async (args) => {
    const url = new URL(args[3] ?? "", "https://api.github.com/");
    let body: unknown;
    if (url.pathname === "/search/issues") {
      body = {
        incomplete_results: false,
        items: prs.map((pr) => ({
          number: pr.ref.number,
          created_at: pr.createdAt,
          title: titleOf(pr),
          repository_url: `https://api.github.com/repos/${pr.ref.owner}/${pr.ref.repo}`,
        })),
      };
    } else {
      const [, , owner, repo, , number, tail] = url.pathname.split("/");
      const pr = prs.find(
        (p) => p.ref.owner === owner && p.ref.repo === repo && String(p.ref.number) === number,
      );
      if (!pr) return { code: 1, stdout: "", stderr: "gh: Not Found (HTTP 404)" };
      body =
        tail === "files"
          ? pr.files.map((file) => ({
              filename: file.path,
              ...(file.previousPath === null ? {} : { previous_filename: file.previousPath }),
              status: file.status,
              ...(file.patch === null ? {} : { patch: file.patch }),
              additions: file.additions,
              deletions: file.deletions,
            }))
          : {
              title: titleOf(pr),
              state: "closed",
              created_at: pr.createdAt,
              merged_at: pr.mergedAt,
              changed_files: reported(pr),
              head: {
                ref: pr.headBranch,
                sha: pr.headSha,
                repo: pr.headOwner === null ? null : { owner: { login: pr.headOwner } },
              },
              base: { ref: pr.baseBranch },
            };
    }
    return { code: 0, stdout: JSON.stringify(body), stderr: "" };
  };
}

function failing(error: GhError): Runner {
  return async () => {
    throw error;
  };
}

let configDir: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-tune-"));
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

function tune(run: Runner = fakeGh(fixtures), rules?: string) {
  return runTune(run, { limit: 100, configDir, ...(rules === undefined ? {} : { rules }) });
}

function depthRows(text: string) {
  return DEPTHS.map((depth) => {
    const row = new RegExp(`^${depth}\\s+(\\d+)\\s+(\\d+)%$`, "m").exec(text);
    expect(row, depth).not.toBeNull();
    return { depth, units: Number(row?.[1]), share: Number(row?.[2]) };
  });
}

function writeJson(path: string, value: unknown): string {
  writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value));
  return path;
}

function writePrivate(pr: PrInfo, value: unknown): void {
  mkdirSync(join(configDir, "rules"), { recursive: true });
  writeJson(join(configDir, "rules", `${pr.ref.owner}__${pr.ref.repo}.json`), value);
}

function fixture(repo: string, number: number): PrInfo {
  const found = fixtures.find((pr) => pr.ref.repo === repo && pr.ref.number === number);
  if (!found) throw new Error(`no fixture ${repo} ${number}`);
  return found;
}

const docs = () => fixture("hono", 5527);
const everyMarkdown = { id: "private-docs", area: "money", label: "Confirmed", reason: "x", exts: ["md"] };

function large(number: number, path: string): PrInfo {
  const patch = `@@ -1,0 +1,900 @@\n${Array.from({ length: 900 }, (_, i) => `+line ${i}`).join("\n")}`;
  return {
    ...docs(),
    ref: { ...docs().ref, number },
    files: [{ path, previousPath: null, status: "modified", patch, additions: 900, deletions: 0 }],
  };
}

function decidedBy(text: string): string[] {
  return /^Decided by \(units\):\n((?: {2}.*\n)*)(?=Stacks:)/m.exec(text)?.[1]?.trimEnd().split("\n") ?? [];
}

async function decidedByRules(prs: readonly PrInfo[], rules: readonly unknown[]) {
  const { text } = await tune(fakeGh(prs), writeJson(join(configDir, "pack.json"), { rules }));
  return decidedBy(text);
}

describe("runTune", () => {
  it("lists the four depths with shares that add to 100%", async () => {
    const { exitCode, text } = await tune();
    expect(exitCode).toBe(0);
    const rows = depthRows(text);
    expect(rows.reduce((sum, row) => sum + row.share, 0)).toBe(100);
    expect(rows.reduce((sum, row) => sum + row.units, 0)).toBe(5);
  });

  it.each([1, 3, 6, 7])("keeps the shares adding to 100 for %i units", async (count) => {
    const prs = Array.from({ length: count }, (_, i) => ({
      ...docs(),
      ref: { ...docs().ref, number: i + 1 },
      files: fixtures[i % fixtures.length]?.files ?? [],
    }));
    const { text } = await tune(fakeGh(prs));
    expect(depthRows(text).reduce((sum, row) => sum + row.share, 0)).toBe(100);
  });

  it("counts the two-PR stack as one unit", async () => {
    const { text } = await tune();
    expect(text).toContain("Units: 5 (from 6 PRs)");
    expect(text).toContain("Stacks: 1");
    expect(text).toContain("Partly read: 0");
  });

  it("rates a stack by its deepest layer", async () => {
    const top = fixture("better-auth", 13095);
    const onlyTop = { ...everyMarkdown, area: "ci", exts: undefined, paths: [".changeset/jwt-jwks-rsa-crv.md"] };
    writePrivate(top, { rules: [onlyTop] });
    const { text } = await tune(fakeGh([fixture("better-auth", 13094), top]));
    expect(text).toContain("Units: 1 (from 2 PRs)");
    expect(depthRows(text).find((row) => row.depth === "Critical")?.units).toBe(1);
  });

  it("rates a stack by its bottom layer when that one is deeper", async () => {
    const bottomOnly = { ...everyMarkdown, exts: undefined, paths: ["packages/better-auth/src/plugins/jwt/sign.ts"] };
    const rules = writeJson(join(configDir, "pack.json"), { rules: [bottomOnly] });
    const prs = [fixture("better-auth", 13094), fixture("better-auth", 13095)];
    const { text } = await tune(fakeGh(prs), rules);
    expect(text).toContain("Units: 1 (from 2 PRs)");
    expect(depthRows(text).find((row) => row.depth === "Critical")?.units).toBe(1);
  });

  it("counts the units whose depth came from size and not from a rule", async () => {
    const { text } = await tune(fakeGh([docs(), large(1, "src/a.ts"), large(2, "Dockerfile")]));
    expect(depthRows(text).map((row) => row.units)).toEqual([1, 0, 1, 1]);
    expect(text).toContain("Depth from size alone: 1");
  });

  it("puts a unit raised only by size under size at its depth", async () => {
    await expect(decidedByRules([large(1, "src/a.ts")], [])).resolves.toEqual([
      "  Standard  none",
      "  Deep      size 1",
      "  Critical  none",
    ]);
  });

  it("puts a unit with a Confirmed hit under the rule and not under size", async () => {
    await expect(decidedByRules([docs()], [everyMarkdown])).resolves.toEqual([
      "  Standard  none",
      "  Deep      none",
      "  Critical  private-docs 1",
    ]);
  });

  it("counts a unit once under each rule that gives its depth", async () => {
    const rows = await decidedByRules([docs()], [everyMarkdown, { ...everyMarkdown, id: "also-docs" }]);
    expect(rows).toContain("  Critical  also-docs 1, private-docs 1");
  });

  it("leaves out a rule whose hit gives less than the unit depth", async () => {
    const lower = { ...everyMarkdown, id: "lower-docs", area: "stored-data" };
    const rows = await decidedByRules([docs()], [everyMarkdown, lower]);
    expect(rows).toEqual(["  Standard  none", "  Deep      none", "  Critical  private-docs 1"]);
  });

  it("counts a stack once for a rule that hits both layers", async () => {
    const everyFile = { ...everyMarkdown, id: "every-file", exts: undefined, paths: ["**"] };
    const stack = [fixture("better-auth", 13094), fixture("better-auth", 13095)];
    const rows = await decidedByRules([...stack, docs()], [everyFile]);
    expect(rows).toContain("  Critical  every-file 2");
  });

  const onPath = (id: string, area: string, path: string, label = "Confirmed") => ({
    ...everyMarkdown,
    id,
    area,
    label,
    exts: undefined,
    paths: [path],
  });

  it("puts a unit under the rule and not under size when both give its depth", async () => {
    const rows = await decidedByRules([large(1, "src/a.ts")], [onPath("data-a", "stored-data", "src/a.ts")]);
    expect(rows).toEqual(["  Standard  none", "  Deep      data-a 1", "  Critical  none"]);
  });

  it("leaves a lower hit out of a unit decided by size", async () => {
    const likely = onPath("data-a", "stored-data", "src/a.ts", "Likely");
    const rows = await decidedByRules([large(1, "src/a.ts")], [likely]);
    expect(rows).toEqual(["  Standard  none", "  Deep      size 1", "  Critical  none"]);
  });

  it("leaves a lower hit out when size and another rule both give the unit depth", async () => {
    const rows = await decidedByRules(
      [large(1, "src/a.ts")],
      [onPath("data-a", "stored-data", "src/a.ts"), onPath("data-b", "stored-data", "src/a.ts", "Likely")],
    );
    expect(rows).toEqual(["  Standard  none", "  Deep      data-a 1", "  Critical  none"]);
  });

  it.each([
    ["bottom", "packages/better-auth/src/plugins/jwt/sign.ts", "packages/better-auth/src/plugins/jwt/jwt.test.ts"],
    ["top", "packages/better-auth/src/plugins/jwt/jwt.test.ts", "packages/better-auth/src/plugins/jwt/sign.ts"],
  ])("lists only the deeper rule of a stack when the %s layer hits it", async (_, deeper, lower) => {
    const stack = [fixture("better-auth", 13094), fixture("better-auth", 13095)];
    const rows = await decidedByRules(stack, [
      onPath("critical-one", "money", deeper),
      onPath("deep-one", "stored-data", lower),
    ]);
    expect(rows).toEqual(["  Standard  none", "  Deep      none", "  Critical  critical-one 1"]);
  });

  it("decides with the area depths of the private file", async () => {
    writePrivate(docs(), { areaDepths: { money: "Deep" }, rules: [everyMarkdown] });
    const rows = await decidedByRules([docs()], []);
    expect(rows).toEqual(["  Standard  none", "  Deep      private-docs 1", "  Critical  none"]);
  });

  it("sorts size after a rule with the same count and an earlier name", async () => {
    const prs = [large(1, "src/a.ts"), large(2, "yarn.lock")];
    const rows = await decidedByRules(prs, [onPath("aa-lock", "stored-data", "yarn.lock")]);
    expect(rows).toContain("  Deep      aa-lock 1, size 1");
  });

  it("orders the deciders by count and then by name, size among them", async () => {
    const lockfile = { ...everyMarkdown, id: "zz-lock", area: "stored-data", exts: undefined, paths: ["yarn.lock"] };
    const early = { ...lockfile, id: "aa-lock" };
    const prs = [large(1, "src/a.ts"), large(2, "src/b.ts"), large(3, "yarn.lock")];
    const rows = await decidedByRules(prs, [lockfile, early]);
    expect(rows).toContain("  Deep      size 2, aa-lock 1, zz-lock 1");
  });

  it("names no owner, repository, path or branch in the deciders", async () => {
    const block = decidedBy((await tune()).text).join("\n");
    expect(block).toMatch(/ \d/);
    const secrets = fixtures.flatMap((pr) => [
      pr.ref.owner,
      pr.ref.repo,
      pr.headBranch,
      pr.baseBranch,
      ...pr.files.map((file) => file.path),
    ]);
    for (const secret of secrets) expect(block).not.toContain(secret);
  });

  it("lists rule ids by number of hits, at most 10", async () => {
    const extra = Array.from({ length: 12 }, (_, i) => ({ ...everyMarkdown, id: `extra-${i}` }));
    writePrivate(docs(), { rules: extra });
    const { text } = await tune();
    const rows = [...(text.split("Top rules by hits:\n")[1] ?? "").matchAll(/^ {2}(\S+) +(\d+)$/gm)];
    expect(rows).toHaveLength(10);
    const counts = rows.map((row) => Number(row[2]));
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });

  it("prints no repository name, title, path or branch name", async () => {
    const { text } = await tune();
    const secrets = fixtures.flatMap((pr) => [
      pr.ref.owner,
      pr.ref.repo,
      titleOf(pr),
      pr.headBranch,
      pr.baseBranch,
      ...pr.files.flatMap((file) => [file.path, ...(file.previousPath === null ? [] : [file.previousPath])]),
    ]);
    for (const secret of secrets) expect(text).not.toContain(secret);
  });

  it("counts a unit with a partly read PR", async () => {
    const top = fixture("better-auth", 13095);
    const { text } = await tune(fakeGh(fixtures, (pr) => pr.files.length + (pr === top ? 1 : 0)));
    expect(text).toContain("Partly read: 1");
  });

  it("skips a PR that cannot be read and rates the rest", async () => {
    const gh = fakeGh(fixtures);
    const { exitCode, text } = await tune(async (args) =>
      args[3] === "repos/honojs/hono/pulls/5527"
        ? { code: 1, stdout: "", stderr: "gh: Not Found (HTTP 404)" }
        : gh(args),
    );
    expect(exitCode).toBe(0);
    expect(text).toContain("Units: 4 (from 5 PRs)");
    expect(text).toContain("Could not read: 1");
  });

  it("says that every PR was read", async () => {
    const { text } = await tune();
    expect(text).toContain("Could not read: 0");
    expect(text).not.toContain("Search incomplete");
  });

  it("says when GitHub returned only part of the list", async () => {
    const gh = fakeGh(fixtures);
    const { text } = await tune(async (args) => {
      const answer = await gh(args);
      return { ...answer, stdout: answer.stdout.replace('"incomplete_results":false', '"incomplete_results":true') };
    });
    expect(text).toContain("Search incomplete: GitHub returned only part of the list");
  });

  it("merges the private file of a repository over the default pack", async () => {
    writePrivate(docs(), { rules: [everyMarkdown] });
    const { text } = await tune(fakeGh([docs()]));
    expect(depthRows(text).find((row) => row.depth === "Critical")?.units).toBe(1);
    expect(text).toContain("private-docs");
  });

  it("applies a private file to its own repository only", async () => {
    writePrivate(docs(), { rules: [everyMarkdown] });
    const { text } = await tune(fakeGh([fixture("cli", 14116)]));
    expect(text).not.toContain("private-docs");
  });

  it("replaces a default rule with the private rule of the same id", async () => {
    const ci = fixture("hono", 5670);
    writePrivate(ci, { rules: [{ id: "ci-file", area: "ci", label: "Possible", reason: "x", paths: [".github/**"] }] });
    const { text } = await tune(fakeGh([ci]));
    expect(depthRows(text).find((row) => row.depth === "Critical")?.units).toBe(0);
  });

  it("takes area depths from the private file and keeps the others", async () => {
    const ci = fixture("hono", 5670);
    writePrivate(docs(), { areaDepths: { money: "Deep" }, rules: [everyMarkdown] });
    const { text } = await tune(fakeGh([docs(), ci]));
    const rows = depthRows(text);
    expect(rows.find((row) => row.depth === "Deep")?.units).toBe(1);
    expect(rows.find((row) => row.depth === "Critical")?.units).toBe(1);
  });

  it("uses the --rules file in place of the default pack", async () => {
    const rules = writeJson(join(configDir, "pack.json"), { rules: [everyMarkdown] });
    const { exitCode, text } = await tune(fakeGh([fixture("hono", 5670), docs()]), rules);
    expect(exitCode).toBe(0);
    expect(text).toContain("private-docs");
    expect(text).not.toContain("ci-file");
  });

  it.each([
    [new GhError("missing", "gh is not installed or not on PATH"), "gh is not installed"],
    [new GhError("auth", "gh: Bad credentials (HTTP 401)"), "gh auth login"],
    [new GhError("other", "gh returned an unexpected response for repos/honojs/hono/pulls/1"), "gh request failed"],
  ])("exits 2 with one line on %o", async (error, expected) => {
    const { exitCode, text } = await tune(failing(error));
    expect(exitCode).toBe(2);
    expect(text).toContain(expected);
    expect(text).not.toContain("\n");
    expect(text).not.toContain("honojs");
  });

  it("names the HTTP status of a failed read", async () => {
    const run: Runner = async () => ({ code: 1, stdout: "", stderr: "gh: Not Found (HTTP 404)\n" });
    await expect(tune(run)).resolves.toEqual({ exitCode: 2, text: "gh request failed (HTTP 404)" });
  });

  it.each([
    ["a bad pattern", { rules: [{ ...everyMarkdown, id: "broken-rule", addedLine: "(" }] }, '"broken-rule"'],
    ["an unknown key", { rules: [everyMarkdown, { ...everyMarkdown, id: "typo-rule", path: [] }] }, '"typo-rule"'],
    ["a rule with no id", { rules: [{ area: "ci" }] }, "rule 1"],
    ["a bad area depth", { areaDepths: { ci: "Huge" }, rules: [] }, "areaDepths.ci"],
    ["text that is not JSON", "{", "not JSON"],
  ])("exits 2 for a --rules file with %s", async (_, value, expected) => {
    const rules = writeJson(join(configDir, "pack.json"), value);
    const { exitCode, text } = await tune(fakeGh(fixtures), rules);
    expect(exitCode).toBe(2);
    expect(text).toContain(expected);
    expect(text).not.toContain("\n");
  });

  it("exits 2 for a --rules file that does not exist", async () => {
    const { exitCode, text } = await tune(fakeGh(fixtures), join(configDir, "absent.json"));
    expect(exitCode).toBe(2);
    expect(text).not.toContain(configDir);
  });

  it("reads no PR when a private file is bad", async () => {
    writePrivate(docs(), "{");
    const paths: string[] = [];
    const gh = fakeGh(fixtures);
    const { exitCode } = await tune((args) => {
      paths.push(args[3] ?? "");
      return gh(args);
    });
    expect(exitCode).toBe(2);
    expect(paths.filter((path) => /^repos\/.*\/pulls/.test(path))).toEqual([]);
  });

  it("exits 2 for a bad private file without naming the repository", async () => {
    writePrivate(docs(), { rules: [{ ...everyMarkdown, id: "broken-rule", label: "Sure" }] });
    const { exitCode, text } = await tune();
    expect(exitCode).toBe(2);
    expect(text).toContain('"broken-rule"');
    expect(text).not.toContain("hono");
  });
});

describe("rules/default.json areaDepths", () => {
  it("rates each area as triage does with no map", () => {
    const { areaDepths } = parseRulePack(JSON.parse(readFileSync(defaultRulesPath, "utf8")));
    expect(areaDepths).toEqual({
      ci: "Critical",
      auth: "Critical",
      money: "Critical",
      "stored-data": "Deep",
      "public-api": "Deep",
      "tests-weakened": "Deep",
    });
    for (const area of Object.keys(areaDepths ?? {})) {
      const hit: AreaHit = { area, label: "Confirmed", path: "a", line: 0, side: "file", ruleId: "r", reason: "x" };
      expect(triage([], [], [hit]).depth).toBe(areaDepths?.[area]);
    }
  });
});
