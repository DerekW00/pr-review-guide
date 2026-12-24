import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { END_STATES, parseFile, RecordEvent, type EndState, type PrInfo, type QueueView } from "@prg/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fixturesRunner } from "./fixtures-runner.js";
import type { Runner } from "./gh.js";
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
  it("lists the fixture units by depth and age and fits them into the day", async () => {
    const view = await queue();

    expect(ids(view)).toEqual([HONO, AUTH, TRIGGER, CLI, DOCS]);
    expect(view.items.map(({ timeBand }) => [timeBand.lowMinutes, timeBand.highMinutes])).toEqual([
      [29, 58],
      [30, 60],
      [5, 10],
      [1, 3],
      [1, 3],
    ]);
    expect(view.items.map(({ fits }) => fits)).toEqual([true, false, false, false, false]);
    expect(view.items[1]?.prs.map(({ ref, title }) => [ref.number, title])).toEqual([
      [13094, "Fix the JWT legacy key algorithm"],
      [13095, "Fix the RSA and curve fields in the JWT key set"],
    ]);
    expect(view).toMatchObject({ dailyMinutes: 60, closedUnits: 0, unread: 0, searchIncomplete: false });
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

  it("uses the daily minutes from the settings", async () => {
    settings({ dailyMinutes: 180 });
    const view = await queue();
    expect(view.dailyMinutes).toBe(180);
    expect(view.items.map(({ fits }) => fits)).toEqual([true, true, true, true, true]);
  });

  it("moves a unit whose depth the owner set", async () => {
    settings();
    await record(HONO, override("Skim"));
    const view = await queue();
    expect(ids(view)).toEqual([AUTH, TRIGGER, CLI, DOCS, HONO]);
    expect(view.items.at(-1)).toMatchObject({ depth: "Skim", overridden: true });
    expect(view.items.slice(0, -1).map(({ overridden }) => overridden)).toEqual([false, false, false, false]);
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
