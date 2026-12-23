import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { hunkKey, hunkTexts, parseFile, type ChangedFile, type HunkKey, type PrInfo } from "@prg/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { servePrs, type FixturePr } from "./fixtures-runner.js";
import { ghRunner, loadHunkAt, type Runner } from "./gh.js";

vi.mock("node:child_process", () => ({ execFile: vi.fn() }));

const spawn = vi.mocked(execFile);

beforeEach(() => {
  spawn.mockReset();
  spawn.mockImplementation(((...params: unknown[]) => {
    (params.at(-1) as (error: null, stdout: string, stderr: string) => void)(null, "{}", "");
  }) as unknown as typeof execFile);
});

const fixture = JSON.parse(
  readFileSync(new URL("../../../fixtures/prs/sql-migration.json", import.meta.url), "utf8"),
) as PrInfo;

const pr: FixturePr = { ...fixture, comments: [] };

const twice: ChangedFile = {
  path: "src/a.ts",
  previousPath: null,
  status: "modified",
  patch: "@@ -1,2 +1,2 @@\n first\n-a\n+b\n@@ -20,2 +20,2 @@\n second\n-a\n+b",
  additions: 2,
  deletions: 2,
};

function keyOf(file: ChangedFile, index: number): HunkKey {
  return hunkKey(parseFile(file)[index]!);
}

function recording(inner: Runner) {
  const calls: (readonly string[])[] = [];
  const run: Runner = async (args) => {
    calls.push(args);
    return inner(args);
  };
  return { run, calls };
}

function failingCompare(stderr: string): Runner {
  const served = servePrs([pr]);
  return async (args) =>
    args[3]?.includes("/compare/") ? { code: 1, stdout: "", stderr } : served(args);
}

const file = fixture.files[0]!;
const part = keyOf(file, 0);

describe("loadHunkAt", () => {
  it("gives the text of the hunk at the commit", async () => {
    await expect(loadHunkAt(servePrs([pr]), pr.ref, pr.headSha, part)).resolves.toBe(hunkTexts(file)[0]);
  });

  it("gives the occurrence that was asked for", async () => {
    const gh = servePrs([{ ...pr, files: [twice] }]);
    await expect(loadHunkAt(gh, pr.ref, pr.headSha, keyOf(twice, 1))).resolves.toBe(hunkTexts(twice)[1]);
  });

  it.each([
    ["an unknown commit", servePrs([pr]), "a".repeat(40)],
    ["an HTTP 422 answer", failingCompare("gh: Validation Failed (HTTP 422)"), pr.headSha],
    [
      "a commit that has the path with other content",
      servePrs([{ ...pr, files: [{ ...twice, path: file.path }] }]),
      pr.headSha,
    ],
  ])("gives null for %s", async (_, gh, commit) => {
    await expect(loadHunkAt(gh, pr.ref, commit, part)).resolves.toBeNull();
  });

  const others = (count: number): ChangedFile[] =>
    Array.from({ length: count }, (_, index) => ({ ...twice, path: `src/other-${index}.ts` }));

  it("rejects when the file may be past the 300 files that GitHub compares", async () => {
    await expect(
      loadHunkAt(servePrs([{ ...pr, files: others(300) }]), pr.ref, pr.headSha, part),
    ).rejects.toMatchObject({ name: "GhError", kind: "other" });
  });

  it.each([
    ["299 files without the file", others(299)],
    ["300 files with the file and other content", [...others(299), { ...twice, path: file.path }]],
  ])("gives null for %s", async (_, files) => {
    await expect(loadHunkAt(servePrs([{ ...pr, files }]), pr.ref, pr.headSha, part)).resolves.toBeNull();
  });

  it("makes no call for a commit that is not a SHA", async () => {
    const { run, calls } = recording(servePrs([pr]));
    await expect(loadHunkAt(run, pr.ref, "main...x/../y", part)).resolves.toBeNull();
    expect(calls).toEqual([]);
  });

  it.each([
    ["gh: Server Error (HTTP 500)", "other"],
    ["gh: Bad credentials (HTTP 401)", "auth"],
  ])("rejects on %j", async (stderr, kind) => {
    await expect(loadHunkAt(failingCompare(stderr), pr.ref, pr.headSha, part)).rejects.toMatchObject({
      name: "GhError",
      kind,
    });
  });

  it("makes two reads that ghRunner accepts", async () => {
    const { run, calls } = recording(servePrs([pr]));
    await loadHunkAt(run, pr.ref, pr.headSha, part);
    const { owner, repo, number } = pr.ref;
    expect(calls).toEqual([
      ["api", "--method", "GET", `repos/${owner}/${repo}/pulls/${number}`],
      ["api", "--method", "GET", `repos/${owner}/${repo}/compare/${"0".repeat(40)}...${pr.headSha}`],
    ]);
    await Promise.all(calls.map((args) => ghRunner(args)));
    expect(spawn).toHaveBeenCalledTimes(2);
  });
});

describe("ghRunner guard on a compare path", () => {
  const path = `repos/o/r/compare/${"0".repeat(40)}...${"a".repeat(40)}`;

  it.each([
    [["api", "--method", "GET", "repos/o/r/compare/main...someone:branch"]],
    [["api", "--method", "GET", "repos/o/r/compare/main...{branch}"]],
    [["api", "--method", "POST", path]],
    [["api", "--method", "GET", path, "-f"]],
  ])("rejects %j before any process starts", async (args) => {
    await expect(ghRunner(args)).rejects.toMatchObject({ name: "GhError" });
    expect(spawn).not.toHaveBeenCalled();
  });
});
