import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PrInfo, PrRef } from "@prg/core";
import { describe, expect, it } from "vitest";
import { GhError, type Runner } from "./gh.js";
import { loadPrs, PARTLY_READ, triagePr, triageUnits } from "./load-units.js";
import { packLoader, readBasePack } from "./rule-packs.js";

function fixture(name: string): PrInfo {
  const url = new URL(`../../../fixtures/prs/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as PrInfo;
}

function ref(number: number): PrRef {
  return { owner: "octocat", repo: "hello-world", number };
}

const pull = JSON.stringify({
  state: "open",
  created_at: "2026-01-01T00:00:00Z",
  merged_at: null,
  changed_files: 0,
  title: "Add the feature",
  head: { ref: "feature", sha: "abc123", repo: null },
  base: { ref: "main" },
});

const answerPr: Runner = async (args) => ({
  code: 0,
  stdout: args[3]?.includes("/files") ? "[]" : pull,
  stderr: "",
});

function failingAt(number: number, fail: () => ReturnType<Runner>): Runner {
  return async (args) => (args[3]?.split("?")[0]?.split("/")[4] === String(number) ? fail() : answerPr(args));
}

describe("loadPrs", () => {
  it("skips a PR that cannot be read and keeps the input order", async () => {
    const run = failingAt(2, async () => ({ code: 1, stdout: "", stderr: "gh: Not Found (HTTP 404)" }));
    const { loaded, unread } = await loadPrs(run, [ref(1), ref(2), ref(3)]);
    expect(loaded.map(({ pr }) => pr.ref.number)).toEqual([1, 3]);
    expect(unread).toBe(1);
  });

  it.each(["auth", "missing"] as const)("rejects when gh fails with kind %s", async (kind) => {
    const run = failingAt(2, async () => {
      throw new GhError(kind, "gh failed");
    });
    await expect(loadPrs(run, [ref(1), ref(2), ref(3)])).rejects.toMatchObject({ kind });
  });

  it("reads at most 6 PRs at a time", async () => {
    const open = new Set<string>();
    let most = 0;
    const run: Runner = async (args) => {
      const number = args[3]?.split("?")[0]?.split("/")[4] ?? "";
      open.add(number);
      most = Math.max(most, open.size);
      await new Promise((resolve) => setTimeout(resolve, 1));
      const answer = await answerPr(args);
      if (args[3]?.includes("/files")) open.delete(number);
      return answer;
    };
    const { loaded } = await loadPrs(run, Array.from({ length: 20 }, (_, index) => ref(index + 1)));
    expect(loaded).toHaveLength(20);
    expect(most).toBe(6);
  });
});

describe("triagePr", () => {
  it("lists a partial read as not checked", () => {
    const pack = { rules: [] };
    const pr = fixture("docs-only");
    expect(triagePr(pr, true, pack).notChecked).toContain(PARTLY_READ);
    expect(triagePr(pr, false, pack).notChecked).not.toContain(PARTLY_READ);
  });
});

describe("triageUnits", () => {
  it("gives one unit for a stack, bottom layer first, at the deepest depth", async () => {
    const packFor = packLoader(await readBasePack(), join(tmpdir(), "prg-no-config"));
    const loaded = ["stack-top", "stack-bottom-auth"].map((name) => ({ pr: fixture(name), partial: false, repository: "better-auth/better-auth", conflict: name === "stack-top", byPerson: name === "stack-top" }));
    const units = await triageUnits(loaded, packFor);
    expect(units).toHaveLength(1);
    expect(units[0]).toMatchObject({ id: "better-auth/better-auth#13094", depth: "Deep" });
    expect(units[0]?.layers.map(({ pr }) => pr.ref.number)).toEqual([13094, 13095]);
    expect(units[0]?.layers.map(({ conflict, byPerson }) => [conflict, byPerson])).toEqual([[false, false], [true, true]]);
  });
});
