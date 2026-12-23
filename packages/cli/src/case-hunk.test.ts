import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { hunkTexts, type PrInfo } from "@prg/core";
import { describe, expect, it } from "vitest";
import { fixturesRunner, servePrs, type FixturePr } from "./fixtures-runner.js";
import { listMyPrs, loadHunkAtLine, type Runner } from "./gh.js";

const meetings = new URL("../../../fixtures/meetings/", import.meta.url);
const note = JSON.parse(readFileSync(new URL("case-prs/note-lookup.json", meetings), "utf8")) as PrInfo;
const pr: FixturePr = { ...note, comments: [] };
const [cited] = hunkTexts(note.files[0]!);

const at = { path: "src/notes.ts", line: 7, side: "new" as const };

function recording(inner: Runner) {
  const calls: (readonly string[])[] = [];
  const run: Runner = async (args) => {
    calls.push(args);
    return inner(args);
  };
  return { run, calls };
}

function failing(stderr: string): Runner {
  return async () => ({ code: 1, stdout: "", stderr });
}

function read(run: Runner, where: Parameters<typeof loadHunkAtLine>[3] = at, commit = pr.headSha) {
  return loadHunkAtLine(run, pr.ref, commit, where);
}

describe("loadHunkAtLine", () => {
  it("gives only the hunk that holds the line, by two reads", async () => {
    const { run, calls } = recording(servePrs([], [pr]));
    await expect(read(run)).resolves.toEqual({ text: cited, headSha: pr.headSha });
    expect(cited).toContain("findNote");
    expect(cited).not.toContain("auditTitleChange");
    expect(calls).toHaveLength(2);
    for (const args of calls) expect(args.slice(0, 3)).toEqual(["api", "--method", "GET"]);
  });

  it.each([
    ["a line between two hunks", { ...at, line: 30 }],
    ["a line after the new range", { ...at, line: 11 }],
    ["a file the PR does not change", { ...at, path: "src/other.ts" }],
  ])("gives null for %s", async (_, where) => {
    await expect(read(servePrs([], [pr]), where)).resolves.toBeNull();
  });

  it("reads old line numbers on the old side", async () => {
    const run = servePrs([], [pr]);
    const second = hunkTexts(note.files[0]!)[1];
    await expect(read(run, { ...at, line: 60, side: "old" })).resolves.toMatchObject({ text: second });
    await expect(read(run, { ...at, line: 60, side: "new" })).resolves.toBeNull();
  });

  it("gives the text at the asked commit and the head of a PR that moved", async () => {
    const before = servePrs([], [pr]);
    const after = servePrs([], [{ ...pr, headSha: "f".repeat(40) }]);
    const moved: Runner = (args) => (args[3]?.includes("/compare/") ? before(args) : after(args));
    await expect(read(moved)).resolves.toEqual({ text: cited, headSha: "f".repeat(40) });
  });

  it.each([
    ["a missing PR", servePrs([])],
    ["an HTTP 422 answer", failing("gh: Validation Failed (HTTP 422)")],
    ["a private repository", servePrs([], [{ ...pr, isPrivate: true }])],
  ])("gives null for %s", async (_, run) => {
    await expect(read(run)).resolves.toBeNull();
  });

  it("gives null for a commit that is gone from a PR that still exists", async () => {
    const { run, calls } = recording(servePrs([], [pr]));
    await expect(read(run, at, "a".repeat(40))).resolves.toBeNull();
    expect(calls).toHaveLength(2);
  });

  it("throws when the file may be past the 300 files that GitHub compares", async () => {
    const other = note.files[0]!;
    const others = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ ...other, path: `src/other-${index}.ts` }));
    const serving = (files: PrInfo["files"]) => servePrs([], [{ ...pr, files }]);
    await expect(read(serving(others(300)))).rejects.toMatchObject({ name: "GhError", kind: "other" });
    await expect(read(serving(others(299)))).resolves.toBeNull();
    await expect(read(serving([...others(299), other]))).resolves.toMatchObject({ text: cited });
  });

  it("makes no compare read for a private repository", async () => {
    const { run, calls } = recording(servePrs([], [{ ...pr, isPrivate: true }]));
    await read(run);
    expect(calls).toHaveLength(1);
  });

  it("throws on any other failure", async () => {
    await expect(read(failing("gh: Server Error (HTTP 500)"))).rejects.toMatchObject({
      name: "GhError",
      kind: "other",
    });
  });
});

describe("fixturesRunner with case PRs", () => {
  it("answers their reads and keeps them out of the search", async () => {
    const run = await fixturesRunner(fileURLToPath(meetings));
    const { refs } = await listMyPrs(run, 100, "all");
    expect(refs.map((ref) => ref.number).sort()).toEqual([21, 22]);
    await expect(read(run)).resolves.toEqual({ text: cited, headSha: pr.headSha });
  });
});
