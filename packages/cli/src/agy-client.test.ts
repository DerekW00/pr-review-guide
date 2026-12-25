import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TokenUsage } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createAgyClient, type AgyGuard } from "./agy-client.js";
import {
  ACCOUNT,
  AGY_INIT,
  AGY_KEY,
  AGY_PLAN,
  AGY_USAGE,
  agyAnswer,
  agyFailure,
  agyObject,
  agyResult,
  agyStep,
  agyText,
  fakeAgy,
  type AgyReply,
  type FakeAgy,
} from "./fake-agy.fixtures.js";
import { gather } from "./fake-api.fixtures.js";
import { liveSource, textReplay, type ModelEvent, type ModelRequest } from "./model-client.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { readSettings } from "./settings.js";
import type { Writer } from "./writer.js";
import { CLAUDE_PLAN } from "./writers.fixtures.js";

const ref = { owner: "octo", repo: "widgets", number: 7 };
const FULL = { input: 40, cacheRead: 60, cacheWrite: 0, output: 12 };
const NONE = { input: 0, cacheRead: 0, cacheWrite: 0, output: null };
const KEY = "sentinel-key";
const TOKEN = "antigravity-oauth-token-unified";
const SESSION = "sample-unified-session";
const shape = z.strictObject({ word: z.string() });
const started = { type: "start", usage: NONE, host: AGY_PLAN.goesTo };

let temp: string;
let configDir: string;
let agy: FakeAgy;
let used: TokenUsage[];
let replaced: number;

beforeEach(() => {
  temp = realpathSync(mkdtempSync(join(tmpdir(), "prg-agy-test-")));
  configDir = join(temp, "config");
  mkdirSync(configDir);
  mkdirSync(join(temp, "tmp"));
  writeFileSync(join(configDir, "settings.json"), JSON.stringify({ modelRoute: { "octo/widgets": "cli" } }));
  agy = fakeAgy(temp);
  used = [];
  replaced = 0;
  vi.stubEnv("PATH", agy.path);
  vi.stubEnv("HOME", join(temp, "owner"));
  vi.stubEnv("TMPDIR", join(temp, "tmp"));
  vi.stubEnv("GEMINI_API_KEY", KEY);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(temp, { recursive: true, force: true });
});

const guard: AgyGuard = {
  ready: async () => undefined,
  signInReplaced: () => {
    replaced += 1;
  },
};

function signInFiles(...names: readonly string[]): string {
  const folder = join(temp, "owner", ".gemini", "antigravity-cli");
  mkdirSync(folder, { recursive: true });
  for (const name of names) writeFileSync(join(folder, name), "kept");
  return folder;
}

async function request(extra: Partial<ModelRequest> = {}, writer: Writer = AGY_PLAN): Promise<ModelRequest> {
  return {
    kind: "ask",
    system: "You answer.",
    source: liveSource(await readSettings(configDir), ref, "DIFF", configDir, writer),
    turns: [{ role: "user", text: "What does it do?" }],
    effort: "low",
    maxTokens: 8000,
    json: null,
    ...extra,
  };
}

function call(asked: ModelRequest, signal = new AbortController().signal, with_: AgyGuard = guard) {
  return createAgyClient(configDir, with_, (usage) => used.push(usage)).call(asked, signal);
}

async function run(reply: AgyReply, extra: Partial<ModelRequest> = {}, writer?: Writer) {
  agy.answer(reply);
  const events: ModelEvent[] = [];
  try {
    for await (const event of call(await request(extra, writer))) events.push(event);
    return { events, thrown: null };
  } catch (thrown) {
    return { events, thrown };
  }
}

function codeOf(thrown: unknown): string | null {
  return thrown instanceof ModelFailure || thrown instanceof ModelRefusal ? thrown.code : null;
}

describe("the call", () => {
  it("has the flags of a call without tools, with the private settings folder first", async () => {
    await run(agyAnswer("Hi"));
    const [sent] = agy.calls("call");
    const settings = join(sent?.cwd ?? "", "..", "g");
    expect(sent?.args).toEqual([
      `--gemini_dir=${settings}`,
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
      "--agent",
      "prgtext",
      "--disable-slash-commands",
      "--no-server",
      "--model",
      "gemini-test-low",
      "--print-timeout",
      "5m",
    ]);
    expect(agy.calls("status")[0]?.args).toEqual([expect.stringMatching(/^--gemini_dir=/), "login", "--status"]);
  });

  it("starts in a folder that holds only the agent file, whose body is the system text", async () => {
    await run(agyAnswer("Hi"));
    const [sent] = agy.calls("call");
    expect(sent?.files).toEqual([".agents"]);
    expect(sent?.agent).toBe(
      "---\nname: prgtext\ndescription: text only\nexcludeDefaultComponents: true\ntools: []\nmainAgent: true\nsubagent: false\n---\nYou answer.\n",
    );
  });

  it("lists finish and gives the schema only when an object is wanted, and gives a guide more time", async () => {
    await run(agyObject({ word: "ok" }), { json: shape, kind: "guide", effort: "high" });
    const [sent] = agy.calls("call");
    expect(sent?.agent).toContain("\ntools: [finish]\n");
    const args = sent?.args ?? [];
    expect(args.slice(args.indexOf("--model"), -1)).toEqual([
      "--model",
      "gemini-test-high",
      "--print-timeout",
      "15m",
      "--json-schema",
    ]);
    expect(JSON.parse(args.at(-1) ?? "")).toEqual({
      type: "object",
      properties: { word: { type: "string" } },
      required: ["word"],
      additionalProperties: false,
    });
  });

  it("gets the text on its input as one line, without an at sign, and never as an argument", async () => {
    const source = liveSource(await readSettings(configDir), ref, "DIFF\n+ see @/etc/hosts", configDir, AGY_PLAN);
    const turns = [
      { role: "user", text: "And @b?" },
      { role: "assistant", replay: textReplay(ref, "EARLIER") },
      { role: "user", text: "Why?" },
    ] as const;
    await run(agyAnswer("Hi"), { source, turns });
    const [sent] = agy.calls("call");
    expect(sent?.input.trimEnd().split("\n")).toHaveLength(1);
    expect(sent?.input).not.toContain("@");
    const line = z.object({ event: z.literal("user"), message: z.object({ role: z.literal("user"), content: z.string() }) });
    const { content } = line.parse(JSON.parse(sent?.input ?? "")).message;
    expect(content).toMatch(/^DIFF\n\+ see \\u0040\/etc\/hosts\nAnd \\u0040b\?\n[^]*EARLIER[^]*\nWhy\?$/);
    expect(sent?.args.join(" ")).not.toContain("DIFF");
  });

  it("uses the plan with links to the sign-in files that exist, and without the key", async () => {
    const folder = signInFiles(TOKEN, SESSION, "history.db");
    await run(agyAnswer("Hi"));
    for (const each of agy.calls()) {
      expect(each.links).toEqual({ [TOKEN]: join(folder, TOKEN), [SESSION]: join(folder, SESSION) });
      expect(each.variables).not.toContain("GEMINI_API_KEY");
      expect(each.variables).toContain("AGY_CLI_DISABLE_AUTO_UPDATE");
      expect(each.home).toBe(join(temp, "owner"));
    }
    expect(readFileSync(join(folder, TOKEN), "utf8")).toBe("kept");
  });

  it.each([
    ["set", "192.0.2.1 1 192.0.2.2 22", true],
    ["not set", undefined, false],
  ])("tells the plan that prg runs over SSH only when it does: %s", async (_name, value, told) => {
    signInFiles(TOKEN);
    vi.stubEnv("SSH_CONNECTION", value);
    await run(agyAnswer("Hi"));
    expect(agy.calls().map(({ variables }) => variables.includes("SSH_CONNECTION"))).toEqual([told, told]);
    await run(agyAnswer("Hi"), {}, AGY_KEY);
    expect(agy.calls().slice(2).some(({ variables }) => variables.includes("SSH_CONNECTION"))).toBe(false);
  });

  it("uses the key with the setting for one run, a private home and no sign-in file", async () => {
    signInFiles(TOKEN, SESSION);
    vi.stubEnv("GOOGLE_API_KEY", "other-sentinel");
    const { events } = await run(agyAnswer("Hi"), {}, AGY_KEY);
    expect(events[0]).toMatchObject({ type: "start", host: "Google" });
    const [status, sent] = agy.calls();
    expect(status?.args.slice(1)).toEqual(["--settings", '{"modelProvider":"gemini"}', "login", "--status"]);
    expect(sent?.args.slice(1, 3)).toEqual(["--settings", '{"modelProvider":"gemini"}']);
    expect(sent).toMatchObject({ key: KEY, links: {}, home: join(sent?.cwd ?? "", "..", "home") });
    expect(sent?.variables).not.toContain("GOOGLE_API_KEY");
    expect(`${sent?.args.join(" ")}${sent?.input}${sent?.agent}`).not.toContain(KEY);
  });

  it("leaves no folder behind after an answer, a failure or a stop", async () => {
    signInFiles(TOKEN);
    await run(agyAnswer("Hi"));
    await run({ lines: [], exitCode: 1 });
    agy.answer({ lines: [AGY_INIT, agyStep(0, "user_input"), agyText(1, "Hel")], then: "hang" });
    const caller = new AbortController();
    const events: ModelEvent[] = [];
    for await (const event of call(await request(), caller.signal)) {
      events.push(event);
      if (event.type === "text") caller.abort();
    }
    expect(events.map(({ type }) => type)).toEqual(["start", "text"]);
    expect(readdirSync(join(temp, "tmp"))).toEqual([]);
    const pid = agy.calls("call").at(-1)?.pid ?? 0;
    expect(() => process.kill(pid, 0)).toThrow();
  });
});

describe("the check before the call", () => {
  it.each([
    ["no sign-in", "Error: not signed in; run 'agy login' to sign in"],
    ["a key", "Signed in via Gemini API key (GEMINI_API_KEY)."],
    ["a gateway", "Signed in via Enterprise LLM Gateway."],
    ["a text after the expected one", `Signed in as ${ACCOUNT} (Google OAuth). Billing: project`],
  ])("sends nothing for a plan when agy reports %s", async (_what, planStatus) => {
    agy.behave({ planStatus });
    const { events, thrown } = await run(agyAnswer("Hi"));
    expect(codeOf(thrown)).toBe("writer_not_ready");
    expect(events).toEqual([]);
    expect(agy.calls("call")).toEqual([]);
    expect(String(thrown)).not.toContain(ACCOUNT);
  });

  it("sends nothing with a key when agy reports the account", async () => {
    agy.behave({ keyStatus: `Signed in as ${ACCOUNT} (Google OAuth).` });
    const { thrown } = await run(agyAnswer("Hi"), {}, AGY_KEY);
    expect(codeOf(thrown)).toBe("writer_not_ready");
    expect(String(thrown)).not.toContain(ACCOUNT);
    expect(agy.calls("call")).toEqual([]);
  });

  it("starts no command when the guard, the settings or the choice says no", async () => {
    agy.answer(agyAnswer("Hi"));
    const refusal = new ModelRefusal("writer_not_ready", "no");
    const refusing = { ...guard, ready: () => Promise.reject(refusal) };
    await expect(gather(call(await request(), undefined, refusing))).rejects.toBe(refusal);
    expect(codeOf((await run(agyAnswer("Hi"), {}, CLAUDE_PLAN)).thrown)).toBe("writer_changed");
    const asked = await request();
    writeFileSync(join(configDir, "settings.json"), "{}");
    await expect(gather(call(asked))).rejects.toMatchObject({ code: "route_off" });
    expect(agy.calls()).toEqual([]);
  });

  it("says that agy is not installed", async () => {
    vi.stubEnv("PATH", join(temp, "tmp"));
    const { events, thrown } = await run(agyAnswer("Hi"));
    expect(events).toEqual([]);
    expect(thrown).toMatchObject({ code: "writer_not_ready", message: expect.stringContaining("found no agy") });
  });
});

describe("the answer", () => {
  it("streams the text and ends with the model, the usage and a replay", async () => {
    const { events } = await run(agyAnswer("Hello ", "there"));
    expect(events).toMatchObject([
      started,
      { type: "text", text: "Hello " },
      { type: "text", text: "there" },
      { type: "end", stop: "end_turn", model: "gemini-test", text: "Hello there", usage: FULL },
    ]);
    expect(used.at(-1)).toEqual(FULL);
  });

  it("is the structured output when a schema is used, not the text before it", async () => {
    const lines = [
      AGY_INIT,
      agyStep(0, "user_input"),
      agyText(1, "Here it is: "),
      agyStep(2, "finish"),
      agyResult({ response: "Here it is: {}", structured_output: { word: "ok" } }),
    ];
    const { events } = await run({ lines }, { json: shape });
    expect(events.at(-1)).toMatchObject({ type: "end", stop: "end_turn", text: '{"word":"ok"}' });
  });

  it("stops at the second user_input step, before agy asks the model again", async () => {
    const twice = [agyStep(0, "user_input"), agyText(1, "no object", { usage: AGY_USAGE }), agyStep(2, "user_input")];
    const { events } = await run({ lines: [AGY_INIT, ...twice], then: "hang" }, { json: shape });
    expect(events.at(-1)).toMatchObject({ type: "end", stop: "schema_failed", text: "no object", usage: FULL });
  });

  it("has failed the schema when agy reports success without an object", async () => {
    const { events } = await run(agyAnswer("no object"), { json: shape });
    expect(events.at(-1)).toMatchObject({ type: "end", stop: "schema_failed" });
  });

  it("takes back the text of an attempt that agy repeats, and counts both", async () => {
    const lines = [
      AGY_INIT,
      agyStep(0, "user_input"),
      agyText(1, "Hal", { state: "ERROR", usage: AGY_USAGE }),
      agyStep(2, "error_message"),
      agyText(3, "Hello", { usage: AGY_USAGE }),
      agyResult({ response: "Hello", usage: undefined }),
    ];
    const { events } = await run({ lines });
    expect(events.map(({ type }) => type)).toEqual(["start", "text", "restart", "text", "end"]);
    expect(events.at(-1)).toMatchObject({ text: "Hello", usage: { input: 80, cacheRead: 120, output: 24 } });
  });

  it.each([
    ["exceeded the output token limit", "max_tokens"],
    ["was blocked by content safety filters", "refusal"],
  ])("ends when each attempt %s", async (words, stop) => {
    const error = `agent executor error: A response attempt ${words}\nOutput retries exhausted after 4 attempts`;
    const { events } = await run(agyFailure(error, { status: "UNKNOWN", error_code: 2 }));
    expect(events.at(-1)).toMatchObject({ type: "end", stop });
  });
});

describe("the watch on the steps", () => {
  it.each([
    ["a tool step", [AGY_INIT, agyText(1, "Hel"), agyStep(2, "tool", { state: "ACTIVE", tool_name: "read_file" })]],
    ["an unknown step", [AGY_INIT, agyText(1, "Hel"), agyStep(2, "new_kind")]],
    ["a step that cannot be read", [AGY_INIT, agyText(1, "Hel"), { event: "step_update", step_update: { kind: "tool" } }]],
    ["another agent", [{ event: "init", init: { agent: "default" } }]],
    ["a step before the agent is named", [agyText(1, "Hel")]],
  ])("ends the call at %s and gives no answer", async (_what, lines) => {
    const { events, thrown } = await run({ lines: [...lines, agyText(3, "SECRET"), agyResult()], then: "hang" });
    expect(thrown).toMatchObject({ code: "api_error", message: expect.stringContaining("does not allow") });
    expect(events[0]).toEqual(started);
    expect(events.some(({ type }) => type === "end")).toBe(false);
    expect(JSON.stringify(events)).not.toContain("SECRET");
    const shown = events.some(({ type }) => type === "text");
    expect(events.at(-1)?.type).toBe(shown ? "restart" : "start");
    const pid = agy.calls("call")[0]?.pid ?? 0;
    expect(() => process.kill(pid, 0)).toThrow();
  });

  it("discards the answer when the sign-in is no longer a link, and tells the kit", async () => {
    const folder = signInFiles(TOKEN);
    const { events, thrown } = await run({ ...agyAnswer("Hello"), then: "replace-links" });
    expect(events.map(({ type }) => type)).toEqual(["start", "text", "restart"]);
    expect(thrown).toMatchObject({ code: "api_error" });
    expect(replaced).toBe(1);
    expect(readFileSync(join(folder, TOKEN), "utf8")).toBe("kept");
  });
});

describe("a failure", () => {
  it.each([
    ["key_refused", "Error 401, Message: SECRET-LINE", { status: "UNAUTHENTICATED", error_code: 401 }],
    ["key_refused", "Error 400, Message: API key not valid. SECRET-LINE", { status: "INVALID_ARGUMENT", error_code: 400 }],
    ["request_refused", "Error 400, Message: SECRET-LINE", { status: "INVALID_ARGUMENT", error_code: 400 }],
    ["model_unknown", "Error 404, Message: SECRET-LINE", { status: "NOT_FOUND", error_code: 404 }],
    ["rate_limited", "quota SECRET-LINE", { status: "RESOURCE_EXHAUSTED" }],
    ["overloaded", "busy SECRET-LINE", { status: "UNAVAILABLE", error_code: 503 }],
  ])("becomes %s for: %s, without a start, because the provider refused", async (code, error, details) => {
    const { events, thrown } = await run(agyFailure(error, details));
    expect(codeOf(thrown)).toBe(code);
    expect(events).toEqual([]);
    expect(String(thrown)).not.toContain("SECRET-LINE");
  });

  it("names an unknown model, which agy refuses by itself", async () => {
    const error = 'invalid model selection (--model "gemini-test-low"): not recognized';
    const lines = [agyResult({ status: "ERROR", error, finished_reason: "error" })];
    const { events, thrown } = await run({ lines, exitCode: 1 });
    expect(codeOf(thrown)).toBe("model_unknown");
    expect(events).toEqual([]);
  });

  it("without a reason comes after a start, because the call may be billed", async () => {
    const { events, thrown } = await run({ lines: ["not json"], stderr: `${ACCOUNT}\n`, exitCode: 1 });
    expect(events).toEqual([started]);
    expect(codeOf(thrown)).toBe("api_error");
    expect(String(thrown)).not.toContain(ACCOUNT);
  });

  it("is a timeout when agy gives part of an answer at its limit and calls it a success", async () => {
    const cut = agyResult({ response: "Hel", finished_reason: "print_timeout" });
    const { events, thrown } = await run({ lines: [AGY_INIT, agyStep(0, "user_input"), agyText(1, "Hel"), cut] });
    expect(codeOf(thrown)).toBe("timed_out");
    expect(events.some(({ type }) => type === "end")).toBe(false);
  });

  it("is a timeout when agy does not end, five seconds after its own limit", async () => {
    const inRealTime = setTimeout;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      agy.answer({ lines: [AGY_INIT, agyStep(0, "user_input")], then: "hang" });
      const events: ModelEvent[] = [];
      const ending = (async () => {
        for await (const event of call(await request())) events.push(event);
      })().catch((thrown: unknown) => thrown);
      await vi.waitFor(() => expect(agy.calls("call")).toHaveLength(1), { timeout: 3000 });
      await vi.advanceTimersByTimeAsync(5 * 60_000 + 1000);
      await new Promise((resolve) => inRealTime(resolve, 300));
      const pid = agy.calls("call")[0]?.pid ?? 0;
      expect(process.kill(pid, 0)).toBe(true);
      await vi.advanceTimersByTimeAsync(4000);
      expect(codeOf(await ending)).toBe("timed_out");
      expect(events).toEqual([started]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ends the retries of agy at the third error in a row", async () => {
    const errors = [1, 2, 3].map((index) => agyStep(index, "error_message"));
    const { events, thrown } = await run({ lines: [AGY_INIT, agyStep(0, "user_input"), ...errors], then: "hang" });
    expect(thrown).toMatchObject({ code: "api_error", message: expect.stringContaining("three tries") });
    expect(events).toEqual([started]);
  });
});

it("keeps the key out of the config folder", async () => {
  await run(agyAnswer("Hi"), {}, AGY_KEY);
  expect(readdirSync(configDir)).toEqual(["settings.json"]);
  expect(existsSync(join(temp, "owner"))).toBe(false);
});
