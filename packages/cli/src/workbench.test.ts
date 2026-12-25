import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  END_STATES,
  parseFile,
  queueReasonText,
  RecordEvent,
  type EndState,
  type PrInfo,
  type QueueView,
} from "@prg/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fixturesRunner, servePrs, type FixturePr } from "./fixtures-runner.js";
import type { Runner } from "./gh.js";
import { appendHidden } from "./hidden-store.js";
import { QUEUE_HINTS_FILE } from "./queue-hints.js";
import { appendEvents, recordPath } from "./record-store.js";
import { createWorkbench } from "./workbench.js";

const fixtures = new URL("../../../fixtures/", import.meta.url);

const HONO = "honojs/hono#5670";
const AUTH = "better-auth/better-auth#13094";
const AUTH_TOP = "better-auth/better-auth#13095";
const TRIGGER = "triggerdotdev/trigger.dev#4588";
const CLI = "cli/cli#14116";
const DOCS = "honojs/hono#5527";

let run: Runner;
let configDir: string;

beforeAll(async () => {
  run = await fixturesRunner(fileURLToPath(fixtures));
});

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-queue-"));
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

function queue(runner: Runner = run): Promise<QueueView> {
  return createWorkbench({ run: runner, configDir, now: () => new Date(2026, 11, 22) }).queue();
}

function settings(values: { dailyMinutes?: number; linearReview?: string[] } = {}): void {
  const dir = join(configDir, "records");
  const recordDirs = { "better-auth/better-auth": dir, "honojs/hono": dir };
  writeFileSync(join(configDir, "settings.json"), JSON.stringify({ recordDirs, ...values }));
}

async function record(unit: string, event: object): Promise<void> {
  const full = RecordEvent.parse({ at: "2026-12-22T10:00:00Z", unit, commit: "aaa111", ...event });
  await appendEvents(recordPath(join(configDir, "records"), unit), [full]);
}

function partsOf(name: string) {
  const pr = JSON.parse(readFileSync(new URL(`prs/${name}.json`, fixtures), "utf8")) as PrInfo;
  return pr.files.flatMap(parseFile).map(({ path, contentHash, occurrence }) => ({
    pr: pr.ref.number,
    path,
    contentHash,
    occurrence,
  }));
}

function closeStack(endState: EndState) {
  return {
    type: "unit_closed",
    endState,
    prs: [13094, 13095],
    parts: [...partsOf("stack-bottom-auth"), ...partsOf("stack-top")],
  };
}

function override(depth: string, at = "2026-12-22T10:00:00Z") {
  return { type: "depth_overridden", depth, from: "Critical", reason: "read before", at };
}

function ids({ items }: QueueView) {
  return items.map(({ id }) => id);
}

describe("queue", () => {
  it("lists the fixture units by depth and age", async () => {
    const view = await queue();

    expect(ids(view)).toEqual([HONO, AUTH, TRIGGER, CLI, DOCS]);
    expect(view.items.map(({ timeBand }) => [timeBand.lowMinutes, timeBand.highMinutes])).toEqual([
      [29, 58],
      [30, 60],
      [5, 10],
      [1, 3],
      [1, 3],
    ]);
    expect(view.items.map(({ minutes }) => minutes)).toEqual(
      [50, 40, 10, 5, 5].map((shown) => ({ shown, units: 0 })),
    );
    expect(view.items[1]?.prs.map(({ ref, title }) => [ref.number, title])).toEqual([
      [13094, "Fix the JWT legacy key algorithm"],
      [13095, "Fix the RSA and curve fields in the JWT key set"],
    ]);
    expect(view).toMatchObject({ closedUnits: 0, unread: 0, searchIncomplete: false });
  });

  it("carries the links of each unit and layer, with Linear only for listed repositories", async () => {
    settings({ linearReview: ["Better-Auth/BETTER-AUTH"] });
    const bench = createWorkbench({ run, configDir, now: () => new Date(2026, 11, 22) });
    const auth = {
      github: "https://github.com/better-auth/better-auth/pull/13094",
      linear: "https://linear.review/better-auth/better-auth/pull/13094",
    };
    const links = new Map((await bench.queue()).items.map((item) => [item.id, item.links]));
    expect(links.get(AUTH)).toEqual(auth);
    expect(links.get(HONO)).toEqual({ github: "https://github.com/honojs/hono/pull/5670" });

    const view = await bench.unit({ owner: "better-auth", repo: "better-auth", number: 13094 });
    expect(view.layers.map((layer) => layer.links)).toEqual([
      auth,
      {
        github: "https://github.com/better-auth/better-auth/pull/13095",
        linear: "https://linear.review/better-auth/better-auth/pull/13095",
      },
    ]);
    const other = await bench.unit({ owner: "honojs", repo: "hono", number: 5670 });
    expect(other.layers.map((layer) => layer.links)).toEqual([{ github: "https://github.com/honojs/hono/pull/5670" }]);
  });

  it("reads a settings file that still has the old daily minutes, and lists the same units", async () => {
    settings({ dailyMinutes: 1 });
    expect(ids(await queue())).toEqual([HONO, AUTH, TRIGGER, CLI, DOCS]);
  });

  it("moves a unit whose depth the owner set", async () => {
    settings();
    await record(HONO, override("Skim"));
    const view = await queue();
    expect(ids(view)).toEqual([AUTH, TRIGGER, CLI, DOCS, HONO]);
    expect(view.items.at(-1)).toMatchObject({ depth: "Skim", overridden: true });
    expect(view.items.slice(0, -1).map(({ overridden }) => overridden)).toEqual([false, false, false, false]);
  });

  it("gives the queue and the unit page the same minutes, at the depth that the owner set", async () => {
    settings();
    const bench = createWorkbench({ run, configDir, now: () => new Date(2026, 11, 22) });
    const both = async () => {
      const row = (await bench.queue()).items.find(({ id }) => id === HONO);
      return [row?.minutes, (await bench.unit({ owner: "honojs", repo: "hono", number: 5670 })).minutes];
    };
    expect(await both()).toEqual([{ shown: 50, units: 0 }, { shown: 50, units: 0 }]);
    await record(HONO, override("Skim"));
    expect(await both()).toEqual([{ shown: 40, units: 0 }, { shown: 40, units: 0 }]);
  });

  it("drops an override when the rules now give a higher depth", async () => {
    settings();
    await record(HONO, { ...override("Skim"), from: "Deep" });
    const view = await queue();
    expect(view.items[0]).toMatchObject({ id: HONO, depth: "Critical", overridden: false });
  });

  it("reads the events of several records together in time order", async () => {
    settings();
    await record(AUTH, override("Skim", "2026-12-22T11:00:00Z"));
    await record(AUTH_TOP, override("Deep", "2026-12-22T09:00:00Z"));
    const view = await queue();
    expect(view.items.find(({ id }) => id === AUTH)?.depth).toBe("Skim");
  });

  it.each(END_STATES)("leaves out a unit closed as %s", async (endState) => {
    settings();
    await record(AUTH, closeStack(endState));
    const view = await queue();
    expect(ids(view)).toEqual([HONO, TRIGGER, CLI, DOCS]);
    expect(view.closedUnits).toBe(1);
  });

  it.each(END_STATES)("lists a unit closed as %s again when a part changed after the close", async (endState) => {
    settings();
    const closed = closeStack(endState);
    await record(AUTH, { ...closed, parts: closed.parts.slice(1) });
    const view = await queue();
    expect(ids(view)).toContain(AUTH);
    expect(view.closedUnits).toBe(0);
  });

  it("finds a record through the top PR of a stack", async () => {
    settings();
    await record(AUTH_TOP, closeStack("can_explain"));
    const view = await queue();
    expect(ids(view)).not.toContain(AUTH);
    expect(view.closedUnits).toBe(1);
  });

  it("lists a unit again when a PR joined after the close", async () => {
    settings();
    await record(AUTH, {
      type: "unit_closed",
      endState: "open_gaps",
      prs: [13094],
      parts: partsOf("stack-bottom-auth"),
    });
    const view = await queue();
    expect(ids(view)).toContain(AUTH);
    expect(view.closedUnits).toBe(0);
  });

  it("counts a PR it cannot read and lists the other units", async () => {
    const view = await queue(async (args) =>
      args[3] === "repos/honojs/hono/pulls/5670"
        ? { code: 1, stdout: "", stderr: "gh: Not Found (HTTP 404)" }
        : run(args),
    );
    expect(ids(view)).toEqual([AUTH, TRIGGER, CLI, DOCS]);
    expect(view.unread).toBe(1);
  });

  it("says when the search was incomplete", async () => {
    const view = await queue(async (args) => {
      const answer = await run(args);
      if (!args[3]?.startsWith("search/")) return answer;
      return { ...answer, stdout: JSON.stringify({ ...JSON.parse(answer.stdout), incomplete_results: true }) };
    });
    expect(view.searchIncomplete).toBe(true);
  });
});

describe("the reason of each row", () => {
  const at = (number: number) => ({ owner: "octo", repo: "widgets", number });
  const opened = (number: number, more: Partial<FixturePr> = {}): FixturePr => ({
    ref: at(number),
    title: `Change ${number}`,
    author: "mona",
    body: null,
    headOwner: "octo",
    headBranch: `change-${number}`,
    baseBranch: "main",
    headSha: "a".repeat(40),
    state: "open",
    createdAt: new Date(2026, 11, 20, 12).toISOString(),
    mergedAt: null,
    files: [],
    comments: [],
    ...more,
  });
  const noon = new Date(2026, 11, 25, 12);

  function hints(folder: string, prs: Readonly<Record<number, object>>, readAt = noon): string {
    const dir = join(configDir, folder);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, QUEUE_HINTS_FILE), JSON.stringify({ version: 1, readAt: readAt.toISOString(), prs }));
    return dir;
  }

  function load(prs: readonly FixturePr[] | Runner, now = noon, recordDirs: Readonly<Record<string, string>> = {}) {
    const runner = typeof prs === "function" ? prs : servePrs(prs);
    writeFileSync(join(configDir, "settings.json"), JSON.stringify({ recordDirs }));
    return createWorkbench({ run: runner, configDir, now: () => now }).queue();
  }

  function rows({ items }: QueueView) {
    return items.map((item) => [item.prs[0]?.ref.number, queueReasonText(item)]);
  }

  const asking = [
    opened(1),
    opened(2, { asks: "team" }),
    opened(3, { asks: "you" }),
    opened(4, { asks: "you", author: "update-bot[bot]", authorType: "Bot" }),
  ];

  it("names the person who asked the reader directly, and not a team request or a bot", async () => {
    const view = await load(asking);
    expect(rows(view)).toEqual([
      [3, "mona asks for your review"],
      [1, "open for 5 days"],
      [2, "open for 5 days"],
      [4, "open for 5 days"],
    ]);
    expect(view.askedUnread).toBe(false);
  });

  it("uses the requests to the reader or a team when the direct ones cannot be read", async () => {
    const served = servePrs(asking);
    const view = await load(async (args) =>
      args[3]?.includes("user-review-requested")
        ? { code: 1, stdout: "", stderr: "gh: Validation Failed (HTTP 422)" }
        : served(args),
    );
    expect(rows(view)).toEqual([
      [2, "asks you or your team"],
      [3, "asks you or your team"],
      [1, "open for 5 days"],
      [4, "open for 5 days"],
    ]);
    expect(view.askedUnread).toBe(true);
  });

  it("searches for direct requests for the queue only", async () => {
    const queries: string[] = [];
    const served = servePrs(asking);
    const recording: Runner = (args) => {
      if (args[3]?.includes("user-review-requested")) queries.push(args[3]);
      return served(args);
    };
    writeFileSync(join(configDir, "settings.json"), JSON.stringify({ recordDirs: { "octo/widgets": join(configDir, "records") } }));
    const bench = createWorkbench({ run: recording, configDir, now: () => noon });
    await bench.unit(at(1));
    expect(queries).toHaveLength(0);
    await bench.queue();
    expect(queries).toHaveLength(1);
  });

  it("counts the PRs that wait, and shows only a conflict of the bottom one", async () => {
    const stack = (bottom: number, conflicting: number) => [
      opened(bottom, { mergeable: bottom !== conflicting }),
      opened(bottom + 1, { baseBranch: `change-${bottom}`, mergeable: bottom + 1 !== conflicting }),
    ];
    const view = await load([opened(1), ...stack(10, 11), ...stack(20, 20)]);
    expect(rows(view)).toEqual([
      [10, "1 PR waits for this"],
      [20, "1 PR waits for this · conflict"],
      [1, "open for 5 days"],
    ]);
  });

  it("puts a stack first when the ticket of one of its PRs is due, and none is due without the file", async () => {
    const prs = [opened(1), opened(2), opened(3, { baseBranch: "change-2" }), opened(4, { asks: "you" })];
    const dirs = { "octo/widgets": join(configDir, "records") };
    const without = await load(prs, noon, dirs);
    expect(without.items.map(({ reason }) => reason.kind)).toEqual(["asked", "waiting", "age"]);
    expect(without).not.toHaveProperty("ticketNotices");
    hints("records", { 3: { label: "W-9", due: "2026-12-26" } });
    const view = await load(prs, noon, dirs);
    expect(rows(view)[0]).toEqual([2, "due tomorrow (W-9)"]);
    expect(view).not.toHaveProperty("ticketNotices");
  });

  it("uses the dates of a repository for its own PRs only", async () => {
    const gears = { owner: "octo", repo: "gears", number: 1 };
    const widgets = hints("widgets", { 1: { label: "W-9", due: "2026-12-26" } });
    const view = await load([opened(1), opened(1, { ref: gears })], noon, { "octo/widgets": widgets, "octo/gears": join(configDir, "gears") });
    expect(view.items.map((item) => [item.id, queueReasonText(item)])).toEqual([
      ["octo/widgets#1", "due tomorrow (W-9)"],
      ["octo/gears#1", "open for 5 days"],
    ]);
  });

  it("does not use dates from a folder of two repositories, because the file names none", async () => {
    const dir = hints("records", { 1: { label: "W-9", due: "2026-12-26" } });
    const view = await load([opened(1)], noon, { "octo/widgets": dir, "octo/gears": `${dir}/` });
    expect(rows(view)).toEqual([[1, "open for 5 days"]]);
    expect(view.ticketNotices).toEqual([
      "Ticket dates not used: the record folder is set for more than one repository",
    ]);
  });

  it("says once that the dates are too old, and lists the units without them", async () => {
    const dir = hints("records", { 1: { label: "W-9", due: "2026-12-26" } }, new Date(2026, 11, 21, 12));
    const view = await load([opened(1), opened(2)], noon, { "octo/widgets": dir });
    expect(rows(view)).toEqual([[1, "open for 5 days"], [2, "open for 5 days"]]);
    expect(view.ticketNotices).toEqual(["Ticket dates not used: the file is from 21 Dec"]);
  });

  it("gives a hidden unit its reason too", async () => {
    await appendHidden(configDir, noon, [at(3)], true);
    const view = await load(asking);
    expect(view.hidden.map(queueReasonText)).toEqual(["mona asks for your review"]);
  });

  describe("on the local day of the reader", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    const prs = [opened(1, { createdAt: "2026-12-20T20:00:00Z" })];
    const withDue = (now: Date) =>
      load(prs, now, { "octo/widgets": hints("records", { 1: { label: "W-9", due: "2026-12-26" } }, now) });

    it.each([
      ["2026-12-25T04:59:00Z", "open for 4 days", undefined],
      ["2026-12-25T05:00:00Z", "open for 5 days", "due tomorrow (W-9)"],
      ["2026-12-26T04:59:00Z", "open for 5 days", "due tomorrow (W-9)"],
      ["2026-12-26T05:00:00Z", "open for 6 days", "due today (W-9)"],
      ["2026-12-27T05:00:00Z", "open for 7 days", "overdue since 26 Dec (W-9)"],
    ])("in New York at %s it says %s", async (now, age, dueText = age) => {
      vi.stubEnv("TZ", "America/New_York");
      expect(rows(await load(prs, new Date(now)))).toEqual([[1, age]]);
      expect(rows(await withDue(new Date(now)))).toEqual([[1, dueText]]);
    });

    it("follows the reader to another time zone at the same moment", async () => {
      const now = new Date("2026-12-25T16:00:00Z");
      vi.stubEnv("TZ", "America/New_York");
      expect(rows(await withDue(now))).toEqual([[1, "due tomorrow (W-9)"]]);
      vi.stubEnv("TZ", "Asia/Tokyo");
      expect(rows(await withDue(now))).toEqual([[1, "due today (W-9)"]]);
    });

    it("counts whole days over a change to summer time", async () => {
      vi.stubEnv("TZ", "America/New_York");
      const beforeChange = [opened(1, { createdAt: "2026-03-08T04:30:00Z" })];
      expect(rows(await load(beforeChange, new Date("2026-03-09T04:30:00Z")))).toEqual([[1, "open for 2 days"]]);
    });
  });
});
