import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PrInfo } from "@prg/core";
import { beforeAll, describe, expect, it } from "vitest";
import { fixturesRunner, servePrs, type FixturePr } from "./fixtures-runner.js";
import { listDirectAsks, listMyPrs, loadPr, loadThreads, type Runner } from "./gh.js";

const dir = new URL("../../../fixtures/", import.meta.url);
const fixtures = readdirSync(new URL("prs/", dir)).map(
  (name) => JSON.parse(readFileSync(new URL(`prs/${name}`, dir), "utf8")) as PrInfo,
);

const auth = { owner: "better-auth", repo: "better-auth", number: 13094 };

let run: Runner;

beforeAll(async () => {
  run = await fixturesRunner(fileURLToPath(dir));
});

function counting(inner: Runner) {
  const calls: (readonly string[])[] = [];
  const counted: Runner = async (args) => {
    calls.push(args);
    return inner(args);
  };
  return { run: counted, calls };
}

function comment(index: number) {
  return {
    path: "src/a.ts",
    line: 1,
    side: "RIGHT",
    user: { login: "mira-example" },
    body: `comment ${index}`,
    created_at: "2026-01-01T00:00:00Z",
  };
}

function served(overrides: Partial<FixturePr> = {}): FixturePr {
  return { ...fixtures[0]!, comments: [], ...overrides };
}

describe("fixturesRunner", () => {
  it("lists every fixture as an open PR", async () => {
    const { refs, incomplete } = await listMyPrs(run, 100, "open");
    expect(refs).toHaveLength(6);
    expect(incomplete).toBe(false);
  });

  it("gives each fixture back as an open PR", async () => {
    for (const pr of fixtures) {
      await expect(loadPr(run, pr.ref)).resolves.toEqual({
        pr: { ...pr, author: null, body: null, state: "open", mergedAt: null },
        partial: false,
        repository: `${pr.ref.owner}/${pr.ref.repo}`,
        conflict: false,
        byPerson: false,
      });
    }
  });

  it.each([
    ["an unknown PR", () => loadPr(run, { ...auth, number: 1 })],
    ["the comments of an unknown PR", () => loadThreads(run, { ...auth, number: 1 })],
  ])("answers %s with a 404", async (_, read) => {
    await expect(read()).rejects.toMatchObject({
      name: "GhError",
      kind: "other",
      message: "gh: Not Found (HTTP 404)",
    });
  });

  it("answers any other path with a 404", async () => {
    await expect(run(["api", "--method", "GET", "repos/better-auth/better-auth"])).resolves.toEqual({
      code: 1,
      stdout: "",
      stderr: "gh: Not Found (HTTP 404)",
    });
  });
});

describe("servePrs", () => {
  it("leaves closed PRs out of an open search only", async () => {
    const gh = servePrs([served({ state: "merged" })]);
    await expect(listMyPrs(gh, 100, "open")).resolves.toMatchObject({ refs: [] });
    await expect(listMyPrs(gh, 100, "all")).resolves.toMatchObject({ refs: [fixtures[0]!.ref] });
  });
});

describe("servePrs and review requests", () => {
  it("tells a direct request from a request to a team and from no request", async () => {
    const at = (number: number) => ({ owner: "octo", repo: "widgets", number });
    const [direct, team, none] = [at(1), at(2), at(3)];
    const gh = servePrs([
      served({ ref: direct, state: "open", asks: "you" }),
      served({ ref: team, state: "open", asks: "team" }),
      served({ ref: none, state: "open" }),
      served({ ref: at(4), state: "closed", asks: "you" }),
    ]);
    await expect(listDirectAsks(gh, 100)).resolves.toEqual([direct]);
    await expect(listMyPrs(gh, 100, "open")).resolves.toMatchObject({
      refs: [direct, team, none],
      requested: [direct, team],
    });
  });
});

describe("servePrs and the description", () => {
  it("gives the author and the description of a fixture that has them", async () => {
    const given = served({ author: "mira-example", body: "Why this change" });

    await expect(loadPr(servePrs([given]), given.ref)).resolves.toMatchObject({
      pr: { author: "mira-example", body: "Why this change" },
    });
  });
});

describe("loadThreads", () => {
  it("groups the comments of the fixture into threads, oldest first", async () => {
    const threads = await loadThreads(run, auth);

    expect(threads.map(({ path, side, line, outdated }) => [path.split("/").at(-1), side, line, outdated])).toEqual([
      ["sign.ts", "new", 127, false],
      ["sign.ts", "old", 126, false],
      ["multi-alg.test.ts", "new", 451, false],
      ["adapter.ts", "new", 40, true],
      ["schema.ts", "file", null, false],
    ]);
    expect(threads[0]?.comments.map((each) => each.author)).toEqual(["mira-example", "tobi-example"]);
    expect(threads[4]?.comments).toEqual([
      { author: "ghost", body: "Does this need a migration note?", createdAt: "2026-12-04T18:20:00Z" },
    ]);
  });

  it("reads every page of comments", async () => {
    const comments = Array.from({ length: 101 }, (_, index) => comment(index));
    const { run: gh, calls } = counting(servePrs([served({ comments })]));

    const threads = await loadThreads(gh, fixtures[0]!.ref);

    expect(threads.flatMap((each) => each.comments)).toHaveLength(101);
    expect(calls).toHaveLength(2);
  });

  it("keeps an outdated comment apart from a current one on the same line", async () => {
    const outdated = { ...comment(1), line: null, original_line: 1 };
    const gh = servePrs([served({ comments: [comment(0), outdated] })]);

    await expect(loadThreads(gh, fixtures[0]!.ref)).resolves.toHaveLength(2);
  });
});
