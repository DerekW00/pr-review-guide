import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import type { Access } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openCodexDesk, SENTINEL, type CodexDesk } from "./codex-desk.fixtures.js";
import { createCodexKit } from "./codex-kit.js";
import { CODEX_KEY, codexAnswer, KEPT_TOOL, type FakeCodexState } from "./fake-codex.fixtures.js";
import { ModelRefusal } from "./model-failure.js";
import { readSettings } from "./settings.js";
import { checksPath } from "./writer-checks.js";

const SHELL = { type: "function", name: "shell" };
const MINUTE = 60_000;

let desk: CodexDesk;

beforeEach(() => {
  desk = openCodexDesk();
});

afterEach(() => {
  vi.useRealTimers();
  desk.close();
});

async function look(access: Access = "plan", again = false, kit = desk.kit) {
  return kit.access(access, { again, settings: await readSettings(desk.configDir) });
}

function count(...args: readonly string[]): number {
  return desk.codex.calls().filter((call) => call.args.join(" ") === args.join(" ")).length;
}

describe("an access", () => {
  it("by plan is ready with the listed models and the efforts that prg knows", async () => {
    expect(await look()).toEqual({
      access: "plan",
      goesTo: "OpenAI, through your Codex sign-in",
      paidBy: "your Codex sign-in",
      ready: true,
      models: [
        { id: "gpt-9-large", label: "GPT-9 Large", efforts: ["low", "medium", "high"] },
        { id: "gpt-9-plan", label: "gpt-9-plan", efforts: ["medium"] },
      ],
    });
    expect(desk.codex.sent()).toEqual([]);
    expect(desk.runsLeft()).toEqual([]);
  });

  it("by key names the variable, shows no key and lists only the models of the API", async () => {
    vi.stubEnv("OPENAI_API_KEY", SENTINEL);
    const view = await look("key");
    expect(view).toMatchObject({ ready: true, goesTo: "OpenAI", paidBy: "the key in OPENAI_API_KEY" });
    expect(view.ready && view.models.map(({ id }) => id)).toEqual(["gpt-9-large"]);
    expect(JSON.stringify(view)).not.toContain(SENTINEL);
    expect(readFileSync(checksPath(desk.configDir), "utf8")).not.toContain(SENTINEL);
  });

  it("by key without a key says which variables to set, and starts no command", async () => {
    const view = await look("key");
    expect(!view.ready && view.why).toContain("CODEX_API_KEY or OPENAI_API_KEY");
    expect(desk.codex.calls()).toEqual([]);
  });

  it("that is not ready says what to run, without the text of codex", async () => {
    desk.codex.set({ status: { code: 1, stderr: "Not logged in as owner@example.com\n" } });
    const view = await look();
    expect(!view.ready && view.why).toContain("`codex login`");
    expect(JSON.stringify(view)).not.toContain("owner@example.com");
  });

  it("has a destination that needs no command", async () => {
    vi.stubEnv("CODEX_API_KEY", SENTINEL);
    expect(await desk.kit.destination("plan")).toEqual({
      goesTo: "OpenAI, through your Codex sign-in",
      paidBy: "your Codex sign-in",
    });
    expect(await desk.kit.destination("key")).toEqual({ goesTo: "OpenAI", paidBy: "the key in CODEX_API_KEY" });
    expect(desk.codex.calls()).toEqual([]);
  });

  it("keeps the result for one minute and the models for ten, unless it is asked again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await look();
    const listed = count("debug", "models");
    await look();
    expect(count("login", "status")).toBe(1);
    vi.advanceTimersByTime(MINUTE);
    await look();
    expect(count("login", "status")).toBe(2);
    expect(count("debug", "models")).toBe(listed);
    await look("plan", true);
    expect(count("login", "status")).toBe(3);
    expect(count("debug", "models")).toBe(listed + 1);
    vi.advanceTimersByTime(10 * MINUTE);
    await look();
    expect(count("debug", "models")).toBe(listed + 2);
  });
});

describe("the tool check", () => {
  it("runs once for each version, with a fake key and an empty home, against the server of prg only", async () => {
    vi.stubEnv("OPENAI_API_KEY", SENTINEL);
    await look();
    await look("key");
    desk.codex.answer(codexAnswer("Hi"), codexAnswer("Hi"));
    await desk.call(await desk.request());
    await desk.call(await desk.request({}, CODEX_KEY));
    await look("plan", false, createCodexKit(desk.configDir));
    const [check, ...more] = desk.codex.checks();
    expect(more).toEqual([]);
    expect(check?.home).toEqual({});
    expect(check?.env["HOME"]).toBe(check?.env["CODEX_HOME"]);
    expect(check?.env["NO_PROXY"]).toBe("127.0.0.1");
    expect(Object.values(check?.env ?? {})).not.toContain(SENTINEL);
    expect(check?.args.find((arg) => arg.startsWith("openai_base_url="))).toMatch(/"http:\/\/127\.0\.0\.1:\d+\/v1"$/);

    desk.codex.set({ version: "9.2.0" });
    await look("plan", true);
    expect(desk.codex.checks()).toHaveLength(2);
  });

  it("uses the arguments of a real call, and only adds the address", async () => {
    desk.codex.answer(codexAnswer("Hi"));
    await desk.call(await desk.request());
    const [check] = desk.codex.checks();
    const [call] = desk.codex.sent();
    const plain = (args: readonly string[] = [], run = "") => args.map((arg) => arg.replaceAll(run, "RUN"));
    const added = plain(check?.args, check?.cwd.replace(/\/work$/, ""));
    const address = added.findIndex((arg) => arg.startsWith("openai_base_url="));
    added.splice(address - 1, 2);
    added.splice(added.indexOf("--output-schema"), 2);
    expect(added).toEqual(plain(call?.args, call?.cwd.replace(/\/work$/, "")));
  });

  it("is kept in a file for the owner only, next to the checks of other writers", async () => {
    writeFileSync(checksPath(desk.configDir), JSON.stringify({ antigravity: { "1.0.0": "kept" }, codex: { "9.0.0": "old" } }));
    await look();
    const checks: unknown = JSON.parse(readFileSync(checksPath(desk.configDir), "utf8"));
    expect(checks).toEqual({
      antigravity: { "1.0.0": "kept" },
      codex: { "9.0.0": "old", "9.1.0": expect.stringMatching(/^[0-9a-f]{64}$/) },
    });
    expect(statSync(checksPath(desk.configDir)).mode & 0o777).toBe(0o600);
  });

  it("runs again when the kept check was made with other arguments", async () => {
    writeFileSync(checksPath(desk.configDir), JSON.stringify({ codex: { "9.1.0": "other" } }));
    await look();
    expect(desk.codex.checks()).toHaveLength(1);
  });

  it.each<[string, FakeCodexState["proof"]]>([
    ["one more tool in the input", { additional: [KEPT_TOOL, SHELL] }],
    ["one more tool in the kept group", { additional: [{ ...KEPT_TOOL, tools: [...KEPT_TOOL.tools, SHELL] }] }],
    ["one more tool in the usual place", { tools: [SHELL], additional: [KEPT_TOOL] }],
    ["a tool without a name", { tools: [{ type: "web_search" }], additional: [KEPT_TOOL] }],
    ["not the expected tool", { additional: [] }],
    ["the content of a file that the prompt names", { additional: [KEPT_TOOL], then: "expand" }],
    ["no request", { additional: [KEPT_TOOL], then: "no-request" }],
    ["a request without the prompt", { additional: [KEPT_TOOL], then: "other-prompt" }],
    ["another tool in a request without the prompt", { additional: [KEPT_TOOL], then: "other-request" }],
    ["a tool step", { additional: [KEPT_TOOL], then: "tool-step" }],
  ])("switches codex off at %s", async (_, proof) => {
    desk.codex.set({ proof });
    desk.codex.answer(codexAnswer("Hi"));
    const view = await look();
    expect(!view.ready && view.why).toBe(
      "prg could not confirm that this version of codex (9.1.0) runs without tools. The other writers still work.",
    );
    const { events, error } = await desk.call(await desk.request());
    expect(events).toEqual([]);
    expect(error instanceof ModelRefusal && error.code).toBe("writer_not_ready");
    expect(desk.codex.sent()).toEqual([]);
    expect(existsSync(checksPath(desk.configDir))).toBe(false);
    expect(desk.runsLeft()).toEqual([]);
  });
});

describe("the check of an access", () => {
  it.each(["login", "debug"])("notices that codex %s replaced the link to the sign-in", async (replacesAt) => {
    desk.codex.set({ replacesAt });
    const view = await look();
    expect(!view.ready && view.why).toContain("replaced the link");
    desk.codex.set({ replacesAt: undefined });
    const { error } = await desk.call(await desk.request());
    expect(error instanceof ModelRefusal && error.code).toBe("writer_not_ready");
    expect(desk.codex.sent()).toEqual([]);
  });
});

describe("a kept view", () => {
  it("does not outlive the loss of the sign-in link", async () => {
    expect((await look()).ready).toBe(true);
    desk.codex.answer({ ...codexAnswer("Hi"), then: "replace-sign-in" });
    await desk.call(await desk.request());
    const view = await look();
    expect(!view.ready && view.why).toContain("replaced the link");
  });
});
