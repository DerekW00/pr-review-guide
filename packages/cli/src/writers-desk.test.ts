import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { StoredGuide, type AccessView, type PartKey, type WriterChoice, type WritersSaved } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { breaks, fakeKit, MODELS, says, type FakeKit } from "./fake-kit.fixtures.js";
import { DEEP, partOf, startWorld, STORED, wireOf, writtenGuide, type LiveWorld } from "./live-desk.fixtures.js";
import { STARTED_BEFORE } from "./live-guide.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { writersPath } from "./writers-store.js";

const SENTINEL = "SENTINEL-KEY";
const KEYS = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY", "CODEX_API_KEY", "GEMINI_API_KEY"];
const DEFAULT: WriterChoice = { provider: "claude", access: "plan", model: null };
const CODEX: WriterChoice = { provider: "codex", access: "plan", model: "model-large" };
const CODEX_KEY: WriterChoice = { ...CODEX, access: "key" };
const guide = () => says(wireOf(writtenGuide()));

let world: LiveWorld;
let claude: FakeKit;
let codex: FakeKit;
let part: PartKey;
let printed: string[];

beforeEach(async () => {
  claude = fakeKit("claude", "Claude", [{ id: null, label: "claude-opus-5-6", efforts: ["low", "medium"] }]);
  codex = fakeKit("codex", "Codex");
  world = await startWorld([claude, codex]);
  world.settings("cli");
  part = partOf(await world.unit(), "jwt/adapter.ts");
  printed = [];
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...said: unknown[]) => void printed.push(said.map(String).join(" ")));
  }
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await world.close();
});

async function save(choice: WriterChoice, confirmed = true) {
  const response = await world.send("/api/writers", { ref: DEEP, choice, confirmed });
  const body: WritersSaved & { readonly code?: string; readonly error?: string } = JSON.parse(await response.text());
  if (response.status === 200) world.show(choice);
  return { status: response.status, body };
}

function sent(): number {
  return claude.calls.length + codex.calls.length;
}

function notReady(access: AccessView["access"], why: string): AccessView {
  return { access, goesTo: "Codex Company", paidBy: "your Codex plan", ready: false, why };
}

describe("the writers of a repository", () => {
  it("are shown with the default choice, each access and its models", async () => {
    expect(await world.writers()).toMatchObject({
      choice: DEFAULT,
      chosen: false,
      confirmed: [],
      providers: [
        { provider: "claude", name: "Claude", keptTool: null, accesses: [{ access: "plan", ready: true }, { access: "key" }] },
        {
          provider: "codex",
          accesses: [
            { access: "plan", goesTo: "Codex Company by plan", paidBy: "your Codex plan", ready: true, models: MODELS },
            { access: "key", ready: true },
          ],
        },
      ],
    });
    expect(existsSync(writersPath(world.configDir))).toBe(false);
  });

  it("are checked once a minute, and again when that is asked", async () => {
    const later = (seconds: number) => (world.clock = new Date(world.clock.getTime() + seconds * 1000));
    await Promise.all([world.writers(), world.writers()]);
    expect(codex.checks).toEqual([{ access: "plan", again: false }, { access: "key", again: false }]);
    later(59);
    await world.writers();
    expect(codex.checks).toHaveLength(2);
    later(2);
    await world.writers();
    expect(codex.checks).toHaveLength(4);
    await world.writers(true);
    expect(codex.checks.slice(4)).toEqual([{ access: "plan", again: true }, { access: "key", again: true }]);
  });

  it("stay there when the check of one breaks, and that one is checked anew the next time", async () => {
    const { plan } = codex.states;
    codex.states.plan = () => Promise.reject(new Error("someone@example.com"));
    const broken = await world.writers();
    expect(broken.providers[1]?.accesses).toMatchObject([
      { access: "plan", goesTo: "Codex Company by plan", ready: false, why: expect.stringContaining("could not check") },
      { access: "key", ready: true },
    ]);
    expect(JSON.stringify(broken)).not.toContain("someone");
    codex.states.plan = plan;
    expect((await world.writers()).providers[1]?.accesses[0]?.ready).toBe(true);
  });

  it("are not checked for the page of a unit", async () => {
    await save(CODEX);
    const { length } = codex.checks;
    await world.unit();
    await world.act({ action: "refresh" });
    expect(codex.checks).toHaveLength(length);
  });

  it.each(["off", "agent"])("are refused for the route %s", async (route) => {
    world.settings(route);
    const got = await world.send(`/api/writers?ref=${encodeURIComponent(DEEP)}&again=0`);
    expect([got.status, await got.json()]).toEqual([409, { code: "route_off", error: expect.any(String) }]);
    expect((await save(CODEX)).body.code).toBe("route_off");
    expect(codex.checks).toEqual([]);
  });

  it("need a whole request", async () => {
    const at = `/api/writers?ref=${encodeURIComponent(DEEP)}`;
    expect((await world.send(at)).status).toBe(400);
    for (const choice of [{ ...CODEX, model: null }, { ...CODEX, model: "sk-SENTINEL" }]) {
      expect((await world.send("/api/writers", { ref: DEEP, choice, confirmed: true })).status).toBe(400);
    }
  });
});

describe("a saved writer", () => {
  it("is on the page at once and writes the next guide, which names it", async () => {
    const { status, body } = await save(CODEX);
    expect(status).toBe(200);
    expect(body.writers).toMatchObject({ choice: CODEX, chosen: true, confirmed: ["codex:plan"] });
    expect(body.view.model).toMatchObject({
      writer: { choice: CODEX, name: "Codex", paidBy: "your Codex plan", chosen: true },
      model: "model-large",
      askEffort: "low",
      guideEffort: "low",
      host: "Codex Company by plan",
    });
    codex.answer(guide());
    const { frames } = await world.opened();
    expect(frames[0]).toMatchObject({ type: "sent", model: "model-large", effort: "low", host: "Codex Company by plan" });
    expect(frames.at(-1)).toMatchObject({ type: "done", cached: false });
    const stored = StoredGuide.parse(JSON.parse(readFileSync(join(world.configDir, "guides", STORED), "utf8")));
    expect(stored.origin).toMatchObject({ route: "cli", provider: "codex", access: "plan", model: "model-large" });
    expect(claude.calls).toEqual([]);
  });

  it("needs one confirmation for each provider and access", async () => {
    expect((await save(CODEX, false)).body.code).toBe("needs_confirmation");
    expect(existsSync(writersPath(world.configDir))).toBe(false);
    await save(CODEX);
    expect((await save({ ...CODEX, model: "model-small" }, false)).status).toBe(200);
    expect((await save(CODEX_KEY, false)).body.code).toBe("needs_confirmation");
    expect((await save(DEFAULT, false)).body.code).toBe("needs_confirmation");
    await save(CODEX_KEY);
    expect((await save(CODEX, false)).body.writers.confirmed).toEqual(["codex:plan", "codex:key"]);
  });

  it("must be ready and must have the model", async () => {
    expect((await save({ ...CODEX, model: "model-other" })).body.code).toBe("unknown_model");
    expect((await save({ ...CODEX, provider: "antigravity" })).body.code).toBe("not_ready");
    codex.states.plan = async () => notReady("plan", "Sign in on that machine.");
    await world.writers(true);
    const { status, body } = await save(CODEX);
    expect([status, body]).toEqual([409, { code: "not_ready", error: "Sign in on that machine." }]);
    expect(existsSync(writersPath(world.configDir))).toBe(false);
  });

  it("is not saved when GitHub does not answer, and the log holds no message", async () => {
    await world.restart();
    world.beforeRead = () => Promise.reject(new Error(SENTINEL));
    expect((await save(CODEX)).status).toBe(500);
    expect(printed).toHaveLength(1);
    expect(printed[0]).not.toContain(SENTINEL);
    expect(existsSync(writersPath(world.configDir))).toBe(false);
  });

  it("does not count when the route changed since", async () => {
    await save(CODEX);
    world.settings("api");
    expect((await world.unit()).model?.writer).toMatchObject({ choice: { provider: "claude", access: "key" }, chosen: false });
    expect((await world.opened()).error?.code).toBe("writer_not_ready");
    expect(sent()).toBe(0);
  });
});

describe("a request with an old writer", () => {
  it("sends nothing and keeps no trace of a question", async () => {
    await save(CODEX);
    for (const old of [DEFAULT, CODEX_KEY, { ...CODEX, model: "model-small" }]) {
      world.show(old);
      for (const got of [await world.guide(), await world.guide(true), await world.opened(), await world.ask(part)]) {
        expect([got.status, got.error?.code]).toEqual([409, "writer_changed"]);
      }
    }
    expect(sent()).toBe(0);
    expect(world.events()).toEqual([]);
  });

  it("does not start after it waited for the guide of another unit", async () => {
    await save(CODEX);
    let finish = () => {};
    const held = new Promise<void>((resolve) => (finish = resolve));
    codex.answer(async function* (request, onUsage) {
      yield* says("{}")(request, onUsage);
      await held;
    });
    const first = world.opened();
    await vi.waitFor(() => expect(codex.calls).toHaveLength(1));
    const second = world.guide(false, "honojs/hono#5527");
    await new Promise((resolve) => setTimeout(resolve, 100));
    await world.choose(CODEX_KEY);
    await world.stopGuide();
    finish();
    await first;
    expect((await second).error?.code).toBe("writer_changed");
    expect(sent()).toBe(1);
  });

  it("leaves a running guide with its writer, also for its second try", async () => {
    await save(CODEX);
    let finish = () => {};
    const held = new Promise<void>((resolve) => (finish = resolve));
    codex.answer(async function* (request, onUsage) {
      await held;
      yield* says("{}")(request, onUsage);
    }, guide());
    const running = world.guide();
    await vi.waitFor(() => expect(codex.calls).toHaveLength(1));
    await save(DEFAULT);
    finish();
    expect((await running).frames.at(-1)).toMatchObject({ type: "done" });
    expect(codex.calls.map(({ source }) => source.writer.choice)).toEqual([CODEX, CODEX]);
    expect(claude.calls).toEqual([]);
  });

  it("names the writer of a running guide to a page that joins it with another one", async () => {
    await save(CODEX);
    let finish = () => {};
    const held = new Promise<void>((resolve) => (finish = resolve));
    codex.answer(async function* (request, onUsage) {
      await held;
      yield* guide()(request, onUsage);
    });
    const running = world.guide();
    await vi.waitFor(() => expect(codex.calls).toHaveLength(1));
    const same = world.opened();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await save(DEFAULT);
    const joined = world.opened();
    await new Promise((resolve) => setTimeout(resolve, 50));
    finish();
    expect((await joined).frames[0]).toEqual({
      type: "joined",
      writer: { choice: CODEX, name: "Codex", paidBy: "your Codex plan", chosen: true },
      model: "model-large",
      effort: "low",
      host: "Codex Company by plan",
    });
    expect((await joined).frames.at(-1)).toMatchObject({ type: "done" });
    for (const { frames } of [await running, await same]) {
      expect(frames.map(({ type }) => type)).not.toContain("joined");
    }
    expect(sent()).toBe(1);
  });

  it("ends a question thread", async () => {
    await save(CODEX);
    codex.answer(says("It."));
    const [first] = (await world.ask(part)).frames;
    if (first?.type !== "sent") throw new Error("no sent frame");
    await save(CODEX_KEY);
    expect((await world.ask(part, { thread: first.thread })).error?.code).toBe("thread_ended");
    expect(sent()).toBe(1);
  });
});

describe("the first use of a repository", () => {
  it("sends nothing by itself, before and after a restart", async () => {
    for (const restart of [false, true]) {
      if (restart) await world.restart();
      const got = await world.opened();
      expect([got.status, got.error]).toEqual([
        409,
        { code: "writer_not_ready", error: expect.stringContaining("until you press the button") },
      ]);
    }
    expect(sent()).toBe(0);
    expect(existsSync(writersPath(world.configDir))).toBe(false);
  });

  it("ends with the press, which confirms the writer of the line, and not with a question", async () => {
    claude.answer(says("It."));
    expect((await world.ask(part)).status).toBe(200);
    expect((await world.opened()).error?.code).toBe("writer_not_ready");
    claude.answer(guide());
    expect((await world.guide()).frames.at(-1)).toMatchObject({ type: "done" });
    expect(await world.writers()).toMatchObject({ choice: DEFAULT, chosen: true, confirmed: ["claude:plan"] });
    expect((await world.unit()).model?.writer.chosen).toBe(true);
    expect((await world.opened()).frames).toMatchObject([{ type: "done", cached: true }]);
    expect(sent()).toBe(2);
  });
});

describe("a call that ran out of time", () => {
  it.each([
    ["after its start", new ModelFailure("timed_out"), true],
    ["without a start", new ModelFailure("timed_out"), false],
    ["in the words of the provider", new ModelRefusal("timed_out", "It took too long."), false],
  ])("%s does not start again on reload, also after a restart", async (_name, error, billed) => {
    await save(CODEX);
    codex.answer(breaks(error, billed), guide());
    expect((await world.opened()).error?.code).toBe("timed_out");
    expect((await world.opened()).error?.code).toBe("timed_out");
    await world.restart();
    expect((await world.opened()).error?.error).toBe(STARTED_BEFORE);
    expect(sent()).toBe(1);
  });
});

describe("a writers file that cannot be read", () => {
  it("lets no call out, and says so", async () => {
    await save(CODEX);
    writeFileSync(writersPath(world.configDir), "{");
    for (const got of [await world.guide(), await world.opened(), await world.ask(part)]) {
      expect(got.error).toMatchObject({ code: "writer_not_ready", error: expect.stringContaining("writers.json") });
    }
    expect(await save(CODEX)).toMatchObject({ status: 409, body: { code: "writer_not_ready" } });
    expect(sent()).toBe(0);
    expect(readFileSync(writersPath(world.configDir), "utf8")).toBe("{");
  });

  it("leaves the page of the unit usable, with the default writer and no choice", async () => {
    await save(CODEX);
    writeFileSync(writersPath(world.configDir), "{");
    expect((await world.unit()).model?.writer).toMatchObject({ choice: DEFAULT, chosen: false });
    const { openHunks } = await world.unit();
    expect((await world.act({ action: "mark", part, mark: "explained" })).openHunks).toBeLessThan(openHunks);
  });
});

describe("a writer whose destination is not known", () => {
  it("leaves the page of the unit usable, without a model and without the line for a route", async () => {
    claude.destination = () => Promise.reject(new Error("broken"));
    const view = await world.unit();
    expect(view.openHunks).toBeGreaterThan(0);
    expect(view.model).toBeUndefined();
    expect(view.settingsFile).toBeUndefined();
  });
});

describe("a key in the environment", () => {
  it("never reaches a response, a log or the config folder", async () => {
    for (const name of KEYS) vi.stubEnv(name, SENTINEL);
    const leak = () => new Error(`refused ${KEYS.map((name) => process.env[name]).join(" ")}`);
    codex.states.key = () => Promise.reject(leak());
    codex.destination = () => Promise.reject(leak());
    const got: unknown[] = [await world.writers(), await save(CODEX_KEY), await save(CODEX)];
    const unit = await world.send(`/api/unit?ref=${encodeURIComponent(DEEP)}`);
    got.push(unit.status, await unit.text(), await world.guide(), await world.ask(part));
    world.show(CODEX);
    codex.destination = async () => ({ goesTo: "Codex Company", paidBy: "the key in CODEX_API_KEY" });
    codex.answer(breaks(leak(), false), breaks(leak(), true), breaks(leak(), false));
    got.push(await world.guide(true), await world.guide(true), await world.ask(part));
    expect(codex.calls).toHaveLength(3);
    for (const each of [JSON.stringify(got), ...printed, world.kept()]) expect(each).not.toContain(SENTINEL);
  });
});
