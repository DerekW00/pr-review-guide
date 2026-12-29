import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  end,
  event,
  gather,
  open,
  refuse,
  start,
  startFakeApi,
  stream,
  text,
  useKey,
  type FakeApi,
} from "./fake-api.fixtures.js";
import { breaks, fakeKit, says, USED, type Script } from "./fake-kit.fixtures.js";
import { createLiveModel, type LiveRequest } from "./live-model.js";
import { liveSource, type ModelEvent } from "./model-client.js";
import { ModelFailure } from "./model-failure.js";
import { appendUsage, modelUsagePath } from "./model-usage.js";
import { providerKits } from "./provider-kits.js";
import { LiveRouteOff, readSettings } from "./settings.js";
import { CLAUDE_KEY, CLAUDE_PLAN } from "./writers.fixtures.js";

const ref = { owner: "octo", repo: "widgets", number: 7 };
const now = () => new Date(2026, 11, 23, 10);

let configDir: string;
let api: FakeApi;

beforeEach(async () => {
  configDir = mkdtempSync(join(tmpdir(), "prg-live-"));
  api = await startFakeApi();
  useKey(api.origin, configDir);
  settings({ "octo/widgets": "api" });
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await api.close();
  rmSync(configDir, { recursive: true, force: true });
});

function settings(modelRoute: Record<string, string>, model: object = {}): void {
  writeFileSync(join(configDir, "settings.json"), JSON.stringify({ modelRoute, model }));
}

async function request(): Promise<LiveRequest> {
  return {
    kind: "ask",
    system: "You answer.",
    source: liveSource(await readSettings(configDir), ref, "DIFF", configDir, CLAUDE_KEY),
    turns: [{ role: "user", text: "Why?" }],
    effort: "low",
    maxTokens: 8000,
    json: null,
    confirm: async () => undefined,
  };
}

function call(asked: LiveRequest, signal = new AbortController().signal) {
  return createLiveModel(configDir, now, providerKits(configDir)).call(asked, signal);
}

function logged(): unknown[] {
  if (!existsSync(modelUsagePath(configDir))) return [];
  const lines = readFileSync(modelUsagePath(configDir), "utf8").trimEnd().split("\n");
  return lines.map((line) => JSON.parse(line) as unknown);
}

const FULL = { input: 120, cacheRead: 30, cacheWrite: 40, output: 50 };

describe("the route", () => {
  it.each([
    [{}],
    [{ "octo/widgets": "off" }],
    [{ "octo/widgets": "agent" }],
    [{ "Octo/Widgets": "api", "octo/widgets": "off" }],
    [{ "Octo/Widgets": "api", "octo/widgets": "agent" }],
  ])("%j set after the source was made lets no request out", async (route) => {
    const asked = await request();
    api.answer(stream(start(), text(0, "It"), end("end_turn")));
    await gather(call(asked));
    expect(api.calls).toHaveLength(1);
    settings(route);
    await expect(gather(call(asked))).rejects.toBeInstanceOf(LiveRouteOff);
    expect(api.calls).toHaveLength(1);
  });
});

describe("a source that is no longer confirmed", () => {
  it("is not sent", async () => {
    const confirm = () => Promise.reject(new Error("moved"));
    await expect(gather(call({ ...(await request()), confirm }))).rejects.toThrow("moved");
    expect(api.calls).toHaveLength(0);
  });
});

describe("an earlier answer", () => {
  it("of another pull request is not sent", async () => {
    settings({ "octo/widgets": "api", "octo/gears": "api" });
    api.answer(stream(start(), text(0, "It"), end("end_turn")));
    const asked = await request();
    const answer = (await gather(call(asked))).at(-1);
    if (answer?.type !== "end") throw new Error("no end");
    const other = liveSource(await readSettings(configDir), { ...ref, repo: "gears" }, "DIFF", configDir, CLAUDE_KEY);
    const mixed = call({ ...asked, source: other, turns: [{ role: "assistant", replay: answer.replay }] });
    await expect(gather(mixed)).rejects.toThrow("another pull request");
    expect(api.calls).toHaveLength(1);
  });
});

describe("the daily limit", () => {
  it("is off unless the settings name one, whatever the day has used", async () => {
    settings({ "octo/widgets": "api" });
    await appendUsage(configDir, now(), { input: 60_000_000, cacheRead: 0, cacheWrite: 0, output: 0, access: "key" });
    api.answer(stream(start(), text(0, "It"), end("end_turn")));
    expect((await gather(call(await request()))).at(-1)).toMatchObject({ type: "end" });
  });

  it("blocks before the call once the day has used it", async () => {
    settings({ "octo/widgets": "api" }, { dailyTokens: 240 });
    const answer = stream(start(), text(0, "It"), end("end_turn"));
    api.answer(answer, answer);
    await gather(call(await request()));
    await expect(gather(call(await request()))).rejects.toMatchObject({ code: "daily_limit" });
    expect(api.calls).toHaveLength(1);
  });

  it("does not cut a call that goes over it", async () => {
    settings({ "octo/widgets": "api" }, { dailyTokens: 1 });
    api.answer(stream(start(), text(0, "It"), end("end_turn")));
    expect((await gather(call(await request()))).at(-1)).toMatchObject({ type: "end" });
  });

  it("counts what a running call has reported", async () => {
    settings({ "octo/widgets": "api" }, { dailyTokens: 190 });
    api.answer(open(start(), text(0, "It")));
    const stop = new AbortController();
    const live = createLiveModel(configDir, now, providerKits(configDir));
    const running = live.call(await request(), stop.signal)[Symbol.asyncIterator]();
    await running.next();
    const second = live.call({ ...(await request()), kind: "guide" }, stop.signal);
    await expect(gather(second)).rejects.toMatchObject({ code: "daily_limit" });
    expect(api.calls).toHaveLength(1);
    stop.abort();
    await running.return?.();
  });

  it("of 0 blocks every call", async () => {
    settings({ "octo/widgets": "api" }, { dailyTokens: 0 });
    await expect(gather(call(await request()))).rejects.toMatchObject({ code: "daily_limit" });
    expect(api.calls).toHaveLength(0);
  });
});

describe("the usage log", () => {
  it("holds the line of a call before its end is given out", async () => {
    api.answer(stream(start(), text(0, "It"), end("end_turn")));
    for await (const event of call(await request())) {
      expect(logged()).toHaveLength(event.type === "end" ? 1 : 0);
    }
    expect(logged()).toMatchObject([FULL]);
  });

  it("holds the input of a call that was stopped or that broke", async () => {
    const stop = new AbortController();
    api.answer(open(start(), text(0, "It")), stream(start()));
    for await (const event of call(await request(), stop.signal)) if (event.type === "text") stop.abort();
    await expect(gather(call(await request()))).rejects.toMatchObject({ code: "network" });
    expect(logged()).toMatchObject([
      { ...FULL, output: null },
      { ...FULL, output: null },
    ]);
  });

  it("holds the output that a broken call reported", async () => {
    const reported = event({
      type: "message_delta",
      delta: { stop_reason: "end_turn", stop_sequence: null },
      usage: { output_tokens: 50 },
    });
    api.answer(stream(start(), text(0, "It"), reported));
    await expect(gather(call(await request()))).rejects.toMatchObject({ code: "network" });
    expect(logged()).toMatchObject([FULL]);
  });

  it("holds the full usage of a call that was stopped after the API had finished it", async () => {
    const stop = new AbortController();
    api.answer(stream(start(), text(0, "It"), end("end_turn")));
    const seen: string[] = [];
    for await (const each of call(await request(), stop.signal)) {
      seen.push(each.type);
      await new Promise((resolve) => setTimeout(resolve, 50));
      stop.abort();
    }
    expect(seen).toEqual(["start"]);
    expect(logged()).toMatchObject([FULL]);
  });

  it("holds nothing for a call that was refused", async () => {
    api.answer(refuse(401, "authentication_error"));
    await expect(gather(call(await request()))).rejects.toMatchObject({ code: "key_refused" });
    expect(logged()).toEqual([]);
  });
});

describe("the daily limit and who pays", () => {
  const kit = fakeKit("claude", "Claude");
  const SENT = { input: Math.ceil("You answer.DIFFWhy?".length / 4), cacheRead: 0, cacheWrite: 0, output: null };

  async function asked(access: "plan" | "key"): Promise<LiveRequest> {
    const writer = access === "plan" ? CLAUDE_PLAN : CLAUDE_KEY;
    return { ...(await request()), source: liveSource(await readSettings(configDir), ref, "DIFF", configDir, writer) };
  }

  async function run(access: "plan" | "key", ...scripts: Script[]): Promise<ModelEvent[]> {
    kit.answer(...scripts);
    return gather(createLiveModel(configDir, now, [kit]).call(await asked(access), new AbortController().signal));
  }

  it("counts calls with a key only", async () => {
    settings({ "octo/widgets": "api" }, { dailyTokens: 150 });
    await run("plan", says("It."));
    await run("plan", says("It."));
    await run("key", says("It."));
    await expect(run("key", says("It."))).rejects.toMatchObject({ code: "daily_limit" });
    expect((await run("plan", says("It."))).at(-1)).toMatchObject({ type: "end" });
    expect(logged()).toMatchObject(["plan", "plan", "key", "plan"].map((access) => ({ ...USED, access })));
  });

  it("of 0 blocks a plan too", async () => {
    settings({ "octo/widgets": "api" }, { dailyTokens: 0 });
    const before = kit.calls.length;
    await expect(run("plan", says("It."))).rejects.toMatchObject({ code: "daily_limit" });
    expect(kit.calls).toHaveLength(before);
  });

  it.each<[string, "plan" | "key", Error, boolean, readonly unknown[]]>([
    ["stays when no usage arrives", "key", new ModelFailure("timed_out"), true, [{ ...SENT, access: "key" }]],
    ["stays when it is not clear what the provider did", "key", new ModelFailure("network"), false, [SENT]],
    ["stays when a refusal comes after the start", "key", new ModelFailure("rate_limited"), true, [SENT]],
    ["is dropped when the provider refused the call", "key", new ModelFailure("key_refused"), false, []],
    ["is dropped when the writer changed", "key", new ModelFailure("writer_changed"), false, []],
    ["is dropped when the PR moved", "key", new ModelFailure("moved"), false, []],
    ["is not made for a plan", "plan", new ModelFailure("timed_out"), true, []],
  ])("starts with an estimate that %s", async (_name, access, error, billed, lines) => {
    await expect(run(access, breaks(error, billed))).rejects.toBe(error);
    expect(logged()).toHaveLength(lines.length);
    expect(logged()).toMatchObject(lines);
  });

  it("drops the estimate of a call that was stopped before it was sent", async () => {
    const stop = new AbortController();
    kit.answer(async function* () {
      stop.abort();
      throw new ModelFailure("writer_not_ready");
    });
    const live = createLiveModel(configDir, now, [kit]);
    expect(await gather(live.call(await asked("key"), stop.signal))).toEqual([]);
    expect(logged()).toEqual([]);
  });

  it("counts the estimate of a call that has reported nothing yet", async () => {
    settings({ "octo/widgets": "api" }, { dailyTokens: SENT.input });
    const live = createLiveModel(configDir, now, [kit]);
    const stop = new AbortController();
    kit.answer(async function* () {
      yield { type: "restart" };
      await new Promise((resolve) => stop.signal.addEventListener("abort", resolve));
    }, says("It."));
    const running = live.call(await asked("key"), stop.signal)[Symbol.asyncIterator]();
    await running.next();
    await expect(gather(live.call(await asked("key"), stop.signal))).rejects.toMatchObject({ code: "daily_limit" });
    stop.abort();
    await running.return?.();
  });
});
