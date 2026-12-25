import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ASK_SYSTEM, GUIDE_SYSTEM, StoredGuide, type PartKey } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cliAnswer, cliFailure, cliObject, fakeCli, type FakeCli } from "./fake-cli.fixtures.js";
import { partOf, startWorld, STORED, wireOf, writtenGuide, type LiveWorld } from "./live-desk.fixtures.js";
import { CLAUDE_PLAN } from "./writers.fixtures.js";

const written = writtenGuide();
const USED = { input: 120, cacheRead: 30, cacheWrite: 40, output: 50 };

let world: LiveWorld;
let cli: FakeCli;
let part: PartKey;

beforeEach(async () => {
  world = await startWorld();
  cli = fakeCli(world.configDir);
  vi.stubEnv("PATH", cli.path);
  world.settings("cli");
  part = partOf(await world.unit(), "jwt/adapter.ts");
});

afterEach(async () => {
  expect(world.api.calls).toEqual([]);
  vi.unstubAllEnvs();
  await world.close();
});

function flag(name: string, call = 0): string | undefined {
  const { args = [] } = cli.calls()[call] ?? {};
  return args[args.indexOf(name) + 1];
}

describe("the route cli", () => {
  it("tells the page the model and where the code goes", async () => {
    expect((await world.unit()).model).toMatchObject({ model: "claude-opus-5-6", hunks: 21, host: CLAUDE_PLAN.goesTo });
    expect(cli.calls()).toEqual([]);
  });

  it("writes a guide that is checked, stored and open", async () => {
    cli.answer(cliObject(wireOf(written)));
    const { frames } = await world.guide();
    expect(frames[0]).toMatchObject({ type: "sent", hunks: 21, effort: "medium", host: CLAUDE_PLAN.goesTo });
    expect(frames.at(-1)).toMatchObject({ type: "done", cached: false, usage: USED, today: { tokens: 0 } });
    expect(flag("--system-prompt")).toBe(GUIDE_SYSTEM);
    const stored = StoredGuide.parse(JSON.parse(readFileSync(join(world.configDir, "guides", STORED), "utf8")));
    expect(stored.origin).toMatchObject({ route: "cli", model: "claude-opus-5-6" });
    expect((await world.unit()).guide).toMatchObject({ state: "open", summary: written.summary, origin: { route: "cli" } });
  });

  it("gives a guide that fails the check one more try, with the problems", async () => {
    cli.answer(cliObject(wireOf({ ...written, summary: "s".repeat(281) })), cliObject(wireOf(written)));
    const { frames } = await world.guide();
    expect(frames.at(-1)).toMatchObject({ type: "done", usage: { input: 240, output: 100 }, today: { tokens: 0 } });
    const again = cli.calls()[1]?.input ?? "";
    expect(again).toContain("<earlier_answer>");
    expect(again).toContain("- summary: longer than 280 characters");
  });

  it("answers a question and a follow-up", async () => {
    cli.answer(cliAnswer("It adds [h1:1]."), cliAnswer("Yes."));
    const first = await world.ask(part);
    const [sent] = first.frames;
    if (sent?.type !== "sent") throw new Error("no sent frame");
    expect(sent).toMatchObject({ host: CLAUDE_PLAN.goesTo, turn: 1 });
    expect(first.frames.at(-1)).toMatchObject({ type: "done", end: "complete" });
    expect(flag("--system-prompt")).toBe(ASK_SYSTEM);
    const second = await world.ask(part, { thread: sent.thread, question: "Is that all?" });
    expect(second.frames.at(-1)).toMatchObject({ type: "done", end: "complete" });
    const input = cli.calls()[1]?.input ?? "";
    expect(input).toContain("It adds [h1:1].");
    expect(input).toContain("Is that all?");
  });

  it("says in its own words why Claude Code gave nothing, and stores nothing", async () => {
    cli.answer({ lines: cliFailure("authentication_failed"), exitCode: 1 });
    const { error, body } = await world.guide();
    expect(error).toMatchObject({ code: "no_key", error: expect.stringContaining("/login") });
    expect(body).not.toContain("SECRET-LINE");
    expect(existsSync(join(world.configDir, "guides", STORED))).toBe(false);
  });

  it("does not run while the route is another one", async () => {
    for (const route of ["off", "agent"]) {
      world.settings(route);
      expect((await world.guide()).error?.code).toBe("route_off");
      expect((await world.ask(part)).error?.code).toBe("route_off");
    }
    expect(cli.calls()).toEqual([]);
  });
});
