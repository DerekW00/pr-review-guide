import { execFile } from "node:child_process";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GhError, ghRunner, listDirectAsks, listMyPrs, loadStanding, loadPr, loadThreads, type Runner } from "./gh.js";

vi.mock("node:child_process", () => ({ execFile: vi.fn() }));

const spawn = vi.mocked(execFile);

type Callback = (error: object | null, stdout: string, stderr: string) => void;

function spawnAnswers(error: object | null, stdout = "", stderr = ""): void {
  spawn.mockImplementation(((...params: unknown[]) => {
    (params.at(-1) as Callback)(error, stdout, stderr);
  }) as unknown as typeof execFile);
}

beforeEach(() => {
  spawn.mockReset();
  spawnAnswers(null, "[]");
});

const ref = { owner: "octocat", repo: "hello-world", number: 7 };

function item(number: number, day: number, repo = "hello-world") {
  return {
    number,
    repository_url: `https://api.github.com/repos/octocat/${repo}`,
    created_at: `2026-01-${String(day).padStart(2, "0")}T00:00:00Z`,
  };
}

function pull(overrides: object = {}) {
  return {
    state: "open",
    created_at: "2026-01-01T00:00:00Z",
    merged_at: null,
    changed_files: 1,
    title: "Add the feature",
    head: { ref: "feature", sha: "abc123", repo: { owner: { login: "octocat" } } },
    base: { ref: "main", repo: { full_name: "octocat/hello-world" } },
    ...overrides,
  };
}

function apiFile(filename: string, overrides: object = {}) {
  return {
    filename,
    status: "modified",
    additions: 1,
    deletions: 1,
    patch: "@@ -1 +1 @@\n-a\n+b",
    ...overrides,
  };
}

function apiFiles(count: number) {
  return Array.from({ length: count }, (_, index) => apiFile(`src/f${index}.ts`));
}

interface World {
  readonly search?: Record<string, readonly object[]>;
  readonly incomplete?: (qualifier: string, page: number) => boolean;
  readonly pull?: object;
  readonly files?: readonly object[];
}

function fakeGh(world: World) {
  const calls: (readonly string[])[] = [];
  const run: Runner = async (args) => {
    calls.push(args);
    const url = new URL(args[3] ?? "", "https://api.github.com/");
    const page = Number(url.searchParams.get("page") ?? 1);
    const slice = (all: readonly object[]) => all.slice((page - 1) * 100, page * 100);
    let body: unknown;
    if (url.pathname === "/search/issues") {
      const query = url.searchParams.get("q") ?? "";
      const found = Object.entries(world.search ?? {}).find(([key]) => query.includes(`${key}:@me`));
      body = {
        incomplete_results: world.incomplete?.(found?.[0] ?? "", page) ?? false,
        items: slice(found?.[1] ?? []),
      };
    } else if (url.pathname.endsWith("/files")) {
      body = slice(world.files ?? []);
    } else if (url.pathname.endsWith("/comments")) {
      body = [];
    } else {
      body = world.pull ?? pull();
    }
    return { code: 0, stdout: JSON.stringify(body), stderr: "" };
  };
  return { run, calls };
}

function answering(code: number, stderr: string, stdout = ""): Runner {
  return async () => ({ code, stdout, stderr });
}

describe("call shapes", () => {
  it("only reads with gh api --method GET", async () => {
    const { run, calls } = fakeGh({ search: { author: [item(1, 1)] }, files: apiFiles(101) });
    await listMyPrs(run, 100, "all");
    await listDirectAsks(run, 100);
    await loadPr(run, ref);
    await loadThreads(run, ref);
    await loadStanding(run, ref);
    expect(calls.length).toBeGreaterThan(5);
    for (const args of calls) {
      expect(args).toEqual(["api", "--method", "GET", expect.stringMatching(/^(repos\/|search\/issues\?)/)]);
    }
    await Promise.all(calls.map((args) => ghRunner(args)));
    expect(spawn).toHaveBeenCalledTimes(calls.length);
  });
});

describe("ghRunner guard", () => {
  const get = ["api", "--method", "GET", "repos/o/r/pulls/1"];

  it.each([
    [["api", "--method", "POST", "repos/o/r/pulls"]],
    [["api", "-X", "POST", "repos/o/r/pulls"]],
    [["api", "-X", "DELETE", "repos/o/r"]],
    [[...get, "-X", "PATCH"]],
    [[...get, "-f", "title=x"]],
    [[...get, "-F", "title=x"]],
    [[...get, "--input", "body.json"]],
    [[...get, "--method", "POST"]],
    [["pr", "merge", "1"]],
    [["pr", "review", "1", "--approve"]],
    [["pr", "comment", "1", "--body", "x"]],
    [["api", "repos/o/r"]],
    [["api", "--method", "GET", "graphql"]],
    [["api", "--method", "GET", "user"]],
    [["api", "--method", "GET", "--input"]],
    [["api", "--method", "GET", "search/issuesx"]],
    [["api", "--method", "GET", "repos/o/r/../../../graphql"]],
    [["api", "--method", "GET", "repos/o/r/%2e%2e/x"]],
    [["api", "--method", "GET", "repos/{owner}/{repo}"]],
    [["api", "--method", "GET", "https://api.github.com/repos/o/r"]],
    [["auth", "status", "--show-token"]],
    [["auth", "token"]],
    [["auth", "logout"]],
    [[]],
  ])("rejects %j before any process starts", async (args) => {
    await expect(ghRunner(args)).rejects.toThrow(GhError);
    expect(spawn).not.toHaveBeenCalled();
  });

  it("hands gh exactly the checked arguments and no shell", async () => {
    await ghRunner(get);
    expect(spawn).toHaveBeenCalledTimes(1);
    const [command, args, options] = spawn.mock.calls[0] ?? [];
    expect(command).toBe("gh");
    expect(args).toEqual(["api", "--method", "GET", "repos/o/r/pulls/1"]);
    expect(options).toBeDefined();
    expect(options).not.toHaveProperty("shell");
  });

  it("runs gh auth status", async () => {
    await ghRunner(["auth", "status"]);
    expect(spawn).toHaveBeenCalledWith("gh", ["auth", "status"], expect.anything(), expect.any(Function));
  });

  it("returns the exit code and output of a failed command", async () => {
    spawnAnswers({ code: 4 }, "out", "err");
    await expect(ghRunner(get)).resolves.toEqual({ code: 4, stdout: "out", stderr: "err" });
  });

  it("reports a missing gh", async () => {
    spawnAnswers({ code: "ENOENT" });
    await expect(ghRunner(get)).rejects.toMatchObject({ name: "GhError", kind: "missing" });
  });

  it("gives gh 60 seconds", async () => {
    await ghRunner(get);
    expect(spawn.mock.calls[0]?.[2]).toMatchObject({ timeout: 60_000 });
  });

  it("reports a gh that ran out of time", async () => {
    spawnAnswers({ killed: true, code: null, signal: "SIGTERM" });
    await expect(ghRunner(get)).rejects.toMatchObject({ name: "GhError", kind: "other" });
  });

  it("reports a process that did not finish", async () => {
    spawnAnswers({ code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER", message: "maxBuffer exceeded" });
    await expect(ghRunner(get)).rejects.toMatchObject({ name: "GhError", kind: "other" });
  });
});

describe("errors", () => {
  it.each([
    [4, "To get started with GitHub CLI, please run:  gh auth login", "auth"],
    [1, "You are not logged into any GitHub hosts.", "auth"],
    [1, "gh: Bad credentials (HTTP 401)", "auth"],
    [1, "gh: Not Found (HTTP 404)", "other"],
  ])("exit %i with %j is kind %s", async (code, stderr, kind) => {
    await expect(listMyPrs(answering(code, stderr), 10, "all")).rejects.toMatchObject({ kind });
    await expect(loadPr(answering(code, stderr), ref)).rejects.toMatchObject({ kind });
  });

  it("keeps the message on one line", async () => {
    const error = await loadPr(answering(1, "first\nsecond\n"), ref).catch((e: unknown) => e);
    expect(error).toMatchObject({ message: "first" });
  });

  it.each(["not json", '{"unexpected":true}'])("rejects the response %j", async (stdout) => {
    await expect(loadPr(answering(0, "", stdout), ref)).rejects.toMatchObject({ kind: "other" });
  });
});

describe("loadStanding", () => {
  it("gives the head SHA with one read", async () => {
    const { run, calls } = fakeGh({});
    await expect(loadStanding(run, ref)).resolves.toMatchObject({ headSha: "abc123", repository: "octocat/hello-world" });
    expect(calls.map((args) => args[3])).toEqual(["repos/octocat/hello-world/pulls/7"]);
  });
});

describe("listMyPrs", () => {
  it("merges the four searches, newest first, without duplicates", async () => {
    const { run, calls } = fakeGh({
      search: {
        author: [item(1, 3)],
        assignee: [item(1, 3), item(2, 1)],
        "review-requested": [item(1, 4, "other"), item(1, 3)],
        "reviewed-by": [item(9, 2), item(1, 3)],
      },
    });
    await expect(listMyPrs(run, 100, "all").then(({ refs }) => refs)).resolves.toEqual([
      { owner: "octocat", repo: "other", number: 1 },
      { owner: "octocat", repo: "hello-world", number: 1 },
      { owner: "octocat", repo: "hello-world", number: 9 },
      { owner: "octocat", repo: "hello-world", number: 2 },
    ]);
    const queries = calls.map((args) => new URL(args[3] ?? "", "https://x/").searchParams);
    expect(queries.map((q) => q.get("q"))).toEqual([
      "is:pr author:@me",
      "is:pr assignee:@me",
      "is:pr review-requested:@me",
      "is:pr reviewed-by:@me",
    ]);
    for (const q of queries) {
      expect([q.get("sort"), q.get("order")]).toEqual(["created", "desc"]);
    }
  });

  it("reads further pages up to the limit", async () => {
    const author = Array.from({ length: 250 }, (_, index) => item(250 - index, 1));
    const { run, calls } = fakeGh({ search: { author } });
    const { refs } = await listMyPrs(run, 150, "all");
    expect(refs).toHaveLength(150);
    expect(calls).toHaveLength(5);
  });

  it("asks only for open PRs, and not for reviewed ones, in the open scope", async () => {
    const { run, calls } = fakeGh({ search: {} });
    await listMyPrs(run, 100, "open");
    expect(calls.map((args) => new URL(args[3] ?? "", "https://x/").searchParams.get("q"))).toEqual([
      "is:pr is:open author:@me",
      "is:pr is:open assignee:@me",
      "is:pr is:open review-requested:@me",
    ]);
  });

  it.each([
    ["no page", () => false, false],
    ["the last page of one search", (qualifier: string, page: number) => qualifier === "author" && page === 2, true],
    ["the last search", (qualifier: string) => qualifier === "reviewed-by", true],
  ])("is incomplete as GitHub says for %s", async (_, incomplete, expected) => {
    const author = Array.from({ length: 101 }, (_, index) => item(index + 1, 1));
    const { run } = fakeGh({ search: { author, "reviewed-by": [item(1, 1)] }, incomplete });
    await expect(listMyPrs(run, 200, "all")).resolves.toMatchObject({ incomplete: expected });
  });
});

describe("listDirectAsks", () => {
  it("asks only for open PRs that name the reader, with one search", async () => {
    const { run, calls } = fakeGh({ search: { "user-review-requested": [item(3, 1)] } });
    await expect(listDirectAsks(run, 100)).resolves.toEqual([{ owner: "octocat", repo: "hello-world", number: 3 }]);
    expect(calls.map((args) => new URL(args[3] ?? "", "https://x/").searchParams.get("q"))).toEqual([
      "is:pr is:open user-review-requested:@me",
    ]);
  });

  it("gives nothing when GitHub refuses the search or answers only a part", async () => {
    await expect(listDirectAsks(answering(1, "gh: Validation Failed (HTTP 422)"), 100)).resolves.toBeNull();
    await expect(listDirectAsks(fakeGh({ incomplete: () => true }).run, 100)).resolves.toBeNull();
  });

  it("does not hide that gh is signed out", async () => {
    await expect(listDirectAsks(answering(4, "gh auth login"), 100)).rejects.toMatchObject({ kind: "auth" });
  });
});

describe("loadPr", () => {
  it.each([
    [false, true],
    [true, false],
    [null, false],
    [undefined, false],
  ])("reads mergeable %s as conflict %s", async (mergeable, conflict) => {
    const { run } = fakeGh({ pull: pull({ mergeable }), files: apiFiles(1) });
    await expect(loadPr(run, ref)).resolves.toMatchObject({ conflict });
  });

  it.each([
    [{ login: "mona", type: "User" }, true],
    [{ login: "update-bot[bot]", type: "Bot" }, false],
    [{ login: "mona" }, false],
    [null, false],
  ])("reads whether a person wrote the PR from %j", async (user, byPerson) => {
    const { run } = fakeGh({ pull: pull({ user }), files: apiFiles(1) });
    await expect(loadPr(run, ref)).resolves.toMatchObject({ byPerson });
  });

  it("builds a PrInfo", async () => {
    const { run } = fakeGh({
      pull: pull({ state: "closed", merged_at: "2026-01-02T00:00:00Z", changed_files: 3 }),
      files: [
        apiFile("a.ts", { status: "changed" }),
        apiFile("new.ts", { status: "renamed", previous_filename: "old.ts", additions: 0, deletions: 0, patch: undefined }),
        apiFile("copy.ts", { status: "copied", previous_filename: "a.ts" }),
      ],
    });
    await expect(loadPr(run, ref)).resolves.toEqual({
      partial: false,
      repository: "octocat/hello-world",
      conflict: false,
      byPerson: false,
      pr: {
        ref,
        title: "Add the feature",
        author: null,
        body: null,
        headOwner: "octocat",
        headBranch: "feature",
        baseBranch: "main",
        headSha: "abc123",
        state: "merged",
        createdAt: "2026-01-01T00:00:00Z",
        mergedAt: "2026-01-02T00:00:00Z",
        files: [
          { path: "a.ts", previousPath: null, status: "modified", patch: "@@ -1 +1 @@\n-a\n+b", additions: 1, deletions: 1 },
          { path: "new.ts", previousPath: "old.ts", status: "renamed", patch: null, additions: 0, deletions: 0 },
          { path: "copy.ts", previousPath: null, status: "added", patch: "@@ -1 +1 @@\n-a\n+b", additions: 1, deletions: 1 },
        ],
      },
    });
  });

  it.each([
    ["a description and an author", { body: "## Why\n\ntext", user: { login: "mira-example" } }, "mira-example", "## Why\n\ntext"],
    ["a null description and no account", { body: null, user: null }, null, null],
  ])("reads %s", async (_, extra, author, body) => {
    const { run } = fakeGh({ pull: pull(extra), files: apiFiles(1) });
    await expect(loadPr(run, ref)).resolves.toMatchObject({ pr: { author, body } });
  });

  it("has no head owner when the head repository is deleted", async () => {
    const { run } = fakeGh({
      pull: pull({ head: { ref: "feature", sha: "abc123", repo: null } }),
      files: apiFiles(1),
    });
    await expect(loadPr(run, ref)).resolves.toMatchObject({ pr: { headOwner: null } });
  });

  it.each(["open", "closed"])("keeps the state %s when not merged", async (state) => {
    const { run } = fakeGh({ pull: pull({ state }), files: apiFiles(1) });
    await expect(loadPr(run, ref)).resolves.toMatchObject({ pr: { state } });
  });

  it("reads every page of files with per_page=100 and is not partial when all files arrive", async () => {
    const { run, calls } = fakeGh({ pull: pull({ changed_files: 201 }), files: apiFiles(201) });
    const { pr, partial } = await loadPr(run, ref);
    expect(pr.files).toHaveLength(201);
    expect(partial).toBe(false);
    expect(calls.map((args) => args[3])).toEqual([
      "repos/octocat/hello-world/pulls/7",
      "repos/octocat/hello-world/pulls/7/files?per_page=100&page=1",
      "repos/octocat/hello-world/pulls/7/files?per_page=100&page=2",
      "repos/octocat/hello-world/pulls/7/files?per_page=100&page=3",
    ]);
  });

  it.each([
    ["exactly 100 files", 100, apiFiles(100), false],
    ["fewer files than GitHub reports", 3, apiFiles(2), true],
    ["a changed file with no patch", 1, [apiFile("big.ts", { patch: undefined })], true],
    ["a patch with fewer lines than reported", 1, [apiFile("cut.ts", { additions: 9 })], true],
    ["a binary file", 1, [apiFile("a.png", { additions: 0, deletions: 0, patch: undefined })], false],
  ])("%s", async (_, changed, files, partial) => {
    const { run } = fakeGh({ pull: pull({ changed_files: changed }), files });
    await expect(loadPr(run, ref)).resolves.toMatchObject({ partial });
  });
});
