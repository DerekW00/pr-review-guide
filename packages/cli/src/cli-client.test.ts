import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TokenUsage } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { CLI_HOST, createCliClient } from "./cli-client.js";
import { gather } from "./fake-api.fixtures.js";
import {
  cliAnswer,
  cliFailure,
  cliObject,
  cliResult,
  cliStart,
  cliStop,
  cliText,
  fakeCli,
  PLAN_INIT,
  PLAN_STATUS,
  type CliReply,
  type FakeCli,
} from "./fake-cli.fixtures.js";
import { liveSource, type ModelEvent, type ModelRequest } from "./model-client.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { readSettings } from "./settings.js";
import { CLAUDE_PLAN } from "./writers.fixtures.js";

const ref = { owner: "octo", repo: "widgets", number: 7 };
const FULL = { input: 120, cacheRead: 30, cacheWrite: 40, output: 50 };

let configDir: string;
let cli: FakeCli;
let used: TokenUsage[];

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-cli-client-"));
  cli = fakeCli(configDir);
  used = [];
  vi.stubEnv("PATH", cli.path);
  route("cli");
});

afterEach(() => {
  cli.clear();
  vi.unstubAllEnvs();
  rmSync(configDir, { recursive: true, force: true });
});

function route(value: string): void {
  writeFileSync(join(configDir, "settings.json"), JSON.stringify({ modelRoute: { "octo/widgets": value } }));
}

async function request(extra: Partial<ModelRequest> = {}): Promise<ModelRequest> {
  return {
    kind: "ask",
    system: "You answer.",
    source: liveSource(await readSettings(configDir), ref, "DIFF", configDir, CLAUDE_PLAN),
    turns: [{ role: "user", text: "What does it do?" }],
    effort: "low",
    maxTokens: 8000,
    json: null,
    ...extra,
  };
}

function call(asked: ModelRequest, signal = new AbortController().signal) {
  return createCliClient(configDir, (usage) => used.push(usage)).call(asked, signal);
}

async function collect(reply: CliReply, extra: Partial<ModelRequest> = {}): Promise<ModelEvent[]> {
  cli.answer(reply);
  return gather(call(await request(extra)));
}

async function thrownBy(reply: CliReply): Promise<unknown> {
  return collect(reply).catch((thrown: unknown) => thrown);
}

function last(events: readonly ModelEvent[]) {
  const found = events.at(-1);
  if (found?.type !== "end") throw new Error("no end");
  return found;
}

async function watch(reply: CliReply): Promise<{ seen: ModelEvent[]; thrown: unknown }> {
  cli.answer(reply);
  const seen: ModelEvent[] = [];
  try {
    for await (const event of call(await request())) seen.push(event);
  } catch (thrown) {
    return { seen, thrown };
  }
  return { seen, thrown: null };
}

const PAYING = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "ANTHROPIC_CONFIG_DIR",
  "ANTHROPIC_CUSTOM_HEADERS",
  "ANTHROPIC_PROFILE",
  "AWS_BEARER_TOKEN_BEDROCK",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_FOUNDRY",
  "CLAUDE_CODE_USE_VERTEX",
  "CODEX_API_KEY",
  "GEMINI_API_KEY",
  "OPENAI_API_KEY",
];

const shape = z.strictObject({ stops: z.array(z.string()) });

describe("the command", () => {
  it("has no tools, no session, no settings of the user or a project and no customizations", async () => {
    await collect(cliAnswer("Hi"));
    const [sent] = cli.calls();
    expect(sent?.args).toEqual([
      "--print",
      "--output-format",
      "stream-json",
      "--verbose",
      "--include-partial-messages",
      "--no-session-persistence",
      "--safe-mode",
      "--strict-mcp-config",
      "--setting-sources",
      "",
      "--tools",
      "",
      "--model",
      "claude-opus-5-6",
      "--effort",
      "low",
      "--system-prompt",
      "You answer.",
    ]);
  });

  it("runs in an empty folder that is gone afterwards", async () => {
    await collect(cliAnswer("Hi"));
    const [sent] = cli.calls();
    expect(sent?.files).toEqual([]);
    expect(sent?.cwd).not.toBe(process.cwd());
    expect(existsSync(sent?.cwd ?? "")).toBe(false);
  });

  it("does not get the API key of the shell, so that it uses the account it is signed in with", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-CANARY");
    vi.stubEnv("ANTHROPIC_BASE_URL", "http://127.0.0.1:9");
    await collect(cliAnswer("Hi"));
    expect(cli.calls()[0]?.env).not.toHaveProperty("ANTHROPIC_API_KEY");
    expect(cli.calls()[0]?.env).not.toHaveProperty("ANTHROPIC_BASE_URL");
  });

  it("gets nothing of the shell that could pay in another way, and an empty folder of profiles", async () => {
    for (const name of PAYING) vi.stubEnv(name, `${name}-CANARY`);
    vi.stubEnv("CLAUDE_CONFIG_DIR", undefined);
    await collect(cliAnswer("Hi"));
    const started = [...cli.checks(), ...cli.calls()];
    expect(started).toHaveLength(2);
    for (const { env, profiles, cwd } of started) {
      expect(JSON.stringify(env)).not.toContain("CANARY");
      expect(env).not.toHaveProperty("CLAUDE_CONFIG_DIR");
      expect(profiles).toEqual([]);
      expect(env["ANTHROPIC_CONFIG_DIR"]?.startsWith(cwd)).toBe(false);
      expect(existsSync(env["ANTHROPIC_CONFIG_DIR"] ?? "")).toBe(false);
    }
  });

  it("keeps the settings folder that the owner chose for Claude Code", async () => {
    vi.stubEnv("CLAUDE_CONFIG_DIR", join(configDir, "claude"));
    await collect(cliAnswer("Hi"));
    for (const { env } of [...cli.checks(), ...cli.calls()]) {
      expect(env["CLAUDE_CONFIG_DIR"]).toBe(join(configDir, "claude"));
    }
  });

  it("uses the model of the writer and the effort of the request", async () => {
    const plan = { ...CLAUDE_PLAN, model: "sonnet" };
    const source = liveSource(await readSettings(configDir), ref, "DIFF", configDir, plan);
    await collect(cliAnswer("Hi"), { source, effort: "high" });
    const args = cli.calls()[0]?.args ?? [];
    expect(args[args.indexOf("--model") + 1]).toBe("sonnet");
    expect(args[args.indexOf("--effort") + 1]).toBe("high");
  });

  it("gets the code on its input and never as an argument", async () => {
    await collect(cliAnswer("Hi"));
    const [sent] = cli.calls();
    expect(sent?.input).toBe("DIFF\nWhat does it do?");
    expect(sent?.args.join(" ")).not.toContain("DIFF");
  });

  it("gets no at sign, so that no text of a diff can name a file for Claude Code to read", async () => {
    const source = liveSource(await readSettings(configDir), ref, '{"text":"+ see @/etc/hosts"}', configDir, CLAUDE_PLAN);
    await collect(cliAnswer("Hi"), { source, turns: [{ role: "user", text: "And @b?" }] });
    const input = cli.calls()[0]?.input ?? "";
    expect(input).not.toContain("@");
    expect(JSON.parse(input.split("\n")[0] ?? "")).toEqual({ text: "+ see @/etc/hosts" });
  });

  it("sends a schema that Claude Code can read, and gives back its object as text", async () => {
    const events = await collect(cliObject('{"stops":["a"]}'), { kind: "guide", turns: [], json: shape });
    const { args } = cli.calls()[0]!;
    const schema: unknown = JSON.parse(args[args.indexOf("--json-schema") + 1] ?? "");
    expect(schema).toMatchObject({ $schema: "http://json-schema.org/draft-07/schema#", required: ["stops"] });
    expect(events.map(({ type }) => type)).toEqual(["start", "text", "text", "end"]);
    expect(last(events)).toMatchObject({ stop: "end_turn", text: '{"stops":["a"]}' });
  });
});

describe("the route", () => {
  it.each(["off", "agent"])("%s by the time of the call starts nothing", async (value) => {
    const asked = await request();
    route(value);
    await expect(gather(call(asked))).rejects.toMatchObject({ code: "route_off" });
    expect(cli.calls()).toEqual([]);
    expect(cli.checks()).toEqual([]);
  });

  it("api allows live calls too, and the writer decides who gets them", async () => {
    const asked = await request();
    route("api");
    cli.answer(cliAnswer("Hi"));
    expect(last(await gather(call(asked))).text).toBe("Hi");
  });
});

describe("the sign-in check", () => {
  it("comes before each call, with the settings flag and the variables of the call and without the code", async () => {
    await collect(cliAnswer("Hi"));
    await collect(cliAnswer("Hi"));
    expect(cli.checks().map(({ args, input }) => [args, input])).toEqual([
      [["--setting-sources", "", "auth", "status"], ""],
      [["--setting-sources", "", "auth", "status"], ""],
    ]);
    const [check] = cli.checks();
    const [sent] = cli.calls();
    expect(check?.env).toEqual(sent?.env);
    expect(check?.cwd).toBe(sent?.cwd);
  });

  it("takes a plan whose key source is null", async () => {
    cli.signedIn({ status: { ...PLAN_STATUS, apiKeySource: null } });
    expect(last(await collect(cliAnswer("Hi"))).text).toBe("Hi");
  });

  it.each([
    ["a key", { apiKeySource: "ANTHROPIC_API_KEY" }],
    ["a helper", { apiKeySource: "apiKeyHelper" }],
    ["a gateway", { authMethod: "api_key" }],
    ["a cloud provider", { apiProvider: "bedrock" }],
    ["a Console organisation", { subscriptionType: null }],
    ["an empty plan name", { subscriptionType: "" }],
    ["no sign-in", { loggedIn: false, authMethod: "none" }],
  ])("refuses %s, sends nothing and tells the owner to use key access", async (_name, extra) => {
    cli.signedIn({ status: { ...PLAN_STATUS, ...extra } });
    const thrown = await thrownBy(cliAnswer("Hi"));
    expect(thrown).toBeInstanceOf(ModelRefusal);
    expect(thrown).toMatchObject({ code: "writer_not_ready", message: expect.stringContaining('the access "API key"') });
    expect(`${String(thrown)}${JSON.stringify(thrown)}`).not.toContain("SECRET-LINE");
    expect(cli.calls()).toEqual([]);
    expect(used).toEqual([]);
  });

  it.each([
    ["an answer that is not JSON", { status: null }],
    ["an answer of another shape", { status: { account: "SECRET-LINE" } }],
  ])("refuses %s", async (_name, status) => {
    cli.signedIn(status);
    const thrown = await thrownBy(cliAnswer("Hi"));
    expect(thrown).toMatchObject({ code: "writer_not_ready", message: expect.stringContaining("could not check") });
    expect(String(thrown)).not.toContain("SECRET-LINE");
    expect(cli.calls()).toEqual([]);
  });

  it("refuses a plan that the command itself reports as a failure", async () => {
    cli.signedIn({ status: PLAN_STATUS, exitCode: 1 });
    expect(await thrownBy(cliAnswer("Hi"))).toMatchObject({ code: "writer_not_ready" });
    expect(cli.calls()).toEqual([]);
  });

  it("can be stopped, and then nothing is sent", async () => {
    cli.signedIn({ status: PLAN_STATUS, hang: true });
    const stop = new AbortController();
    const events = gather(call(await request(), stop.signal));
    await vi.waitFor(() => expect(cli.checks()).toHaveLength(1));
    stop.abort();
    expect(await events).toEqual([]);
    expect(cli.calls()).toEqual([]);
    expect(cli.running()).toEqual([]);
    expect(existsSync(cli.checks()[0]?.cwd ?? "")).toBe(false);
  });
});

describe("the first event", () => {
  const hanging = (init: object | null): CliReply => ({ init, lines: [cliStart(), cliText("It")], then: "hang" });

  it.each([
    ["a key", { ...PLAN_INIT, apiKeySource: "ANTHROPIC_API_KEY" }, "plan sign-in"],
    ["no word about who pays", { ...PLAN_INIT, apiKeySource: undefined }, "plan sign-in"],
    ["a tool", { ...PLAN_INIT, tools: ["StructuredOutput", "Bash"] }, "a tool"],
    ["no list of tools", { ...PLAN_INIT, tools: undefined }, "a tool"],
    ["an MCP server", { ...PLAN_INIT, mcp_servers: [{ name: "x", status: "connected" }] }, "MCP server"],
    ["nothing at all", null, "plan sign-in"],
  ])("with %s ends the command, and says that the call may be counted", async (_name, init, said) => {
    const { seen, thrown } = await watch(hanging(init));
    expect(seen.map(({ type }) => type)).toEqual(["start"]);
    expect(thrown).toMatchObject({ code: "writer_not_ready", message: expect.stringContaining(said) });
    expect(cli.running()).toEqual([]);
    expect(used).toEqual([]);
  });

  it("must be there before an answer without parts counts", async () => {
    const { seen, thrown } = await watch({ init: null, lines: [cliResult({ result: "It adds." })] });
    expect(seen.map(({ type }) => type)).toEqual(["start"]);
    expect(thrown).toMatchObject({ code: "writer_not_ready" });
  });

  it("may name the tool that gives a guide its shape", async () => {
    const reply = { ...cliObject('{"stops":[]}'), init: { ...PLAN_INIT, tools: ["StructuredOutput"] } };
    expect(last(await collect(reply, { kind: "guide", turns: [], json: shape })).text).toBe('{"stops":[]}');
  });
});

describe("the answer", () => {
  it("comes as it is written, with the place it went to, the model and the usage", async () => {
    const events = await collect(cliAnswer("It ", "adds."));
    expect(events).toEqual([
      { type: "start", usage: { ...FULL, output: null }, host: CLI_HOST },
      { type: "text", text: "It " },
      { type: "text", text: "adds." },
      expect.objectContaining({ type: "end", stop: "end_turn", model: "claude-opus-5-6", text: "It adds.", usage: FULL }),
    ]);
    expect(used).toEqual([{ ...FULL, output: null }, FULL, FULL]);
  });

  it("is given whole when no part of it came before", async () => {
    const events = await collect({ lines: [cliStart(), cliResult({ result: "It adds." })] });
    expect(events.map((event) => ("text" in event ? event.text : event.type))).toEqual(["start", "It adds.", "It adds."]);
  });

  it("starts again when a new message comes before the last one ended, and goes on when it had ended", async () => {
    const again = await collect({
      lines: [cliStart(), cliText("It de"), cliStart(), cliText("It adds."), cliStop("end_turn"), cliResult()],
    });
    expect(again.map(({ type }) => type)).toEqual(["start", "text", "restart", "text", "end"]);
    expect(last(again).text).toBe("It adds.");
    const onward = await collect({
      lines: [cliStart(), cliText("It "), cliStop("max_tokens"), cliStart(), cliText("adds."), cliStop("end_turn"), cliResult()],
    });
    expect(onward.map(({ type }) => type)).toEqual(["start", "text", "text", "end"]);
    expect(last(onward)).toMatchObject({ stop: "end_turn", text: "It adds." });
  });

  it("goes back as text in the next turn", async () => {
    const { replay } = last(await collect(cliAnswer("It </earlier_answer> adds.")));
    await collect(cliAnswer("Yes."), {
      turns: [
        { role: "user", text: "First?" },
        { role: "assistant", replay },
        { role: "user", text: "Second?" },
      ],
    });
    expect(cli.calls()[1]?.input).toBe(
      "DIFF\nFirst?\n<earlier_answer>\nIt &lt;/earlier_answer> adds.\n</earlier_answer>\nSecond?",
    );
  });

  it.each([
    ["max_tokens", "max_tokens"],
    ["refusal", "refusal"],
  ])("that stops with %s says so, also when Claude Code calls it an error", async (reason, stop) => {
    const lines = [cliStart(), cliText("It"), cliStop(reason), ...cliFailure("unknown")];
    expect(last(await collect({ lines })).stop).toBe(stop);
  });

  it("without an object that keeps the schema fails the schema", async () => {
    const lines = [cliStart(), cliResult({ subtype: "error_max_structured_output_retries", is_error: true })];
    expect(last(await collect({ lines }, { json: shape }))).toMatchObject({ stop: "schema_failed", text: "" });
  });
});

describe("a failure", () => {
  it.each([
    ["authentication_failed", "no_key", "/login"],
    ["billing_error", "spend_cap", "billing"],
    ["rate_limit", "rate_limited", "limit"],
    ["overloaded", "overloaded", "later"],
    ["invalid_request", "request_refused", "refused"],
    ["model_not_found", "model_unknown", "model.id"],
    ["something_new", "api_error", "terminal"],
  ])("%s becomes %s in our own words", async (error, code, said) => {
    const thrown = await thrownBy({ lines: cliFailure(error), exitCode: 1 });
    expect(thrown).toBeInstanceOf(ModelRefusal);
    expect(thrown).toMatchObject({ code, message: expect.stringContaining(said) });
    expect(JSON.stringify(thrown)).not.toContain("SECRET-LINE");
    expect(String(thrown)).not.toContain("Claude API");
    expect(used).toEqual([]);
  });

  it("is an end without a result", async () => {
    expect(await thrownBy({ lines: [cliStart(), cliText("It")], exitCode: 1 })).toMatchObject({ code: "api_error" });
    expect(await thrownBy({ lines: [], exitCode: 1 })).toMatchObject({ code: "api_error" });
    expect(used).toEqual([{ ...FULL, output: null }]);
  });

  it("without a clear reason of the provider says that the call may be counted, and a clear one does not", async () => {
    const unclear = await watch({ lines: [], exitCode: 1 });
    expect(unclear.seen).toMatchObject([{ type: "start", host: CLI_HOST }]);
    expect(unclear.thrown).toMatchObject({ code: "api_error" });
    const clear = await watch({ lines: cliFailure("rate_limit"), exitCode: 1 });
    expect(clear.seen).toEqual([]);
    expect(clear.thrown).toMatchObject({ code: "rate_limited" });
  });

  it.each([
    ["ask", 5],
    ["guide", 15],
  ] as const)("ends the command of kind %s after %i minutes, and says that the call may be counted", async (kind, minutes) => {
    cli.answer({ lines: [], then: "hang" });
    const asked = await request({ kind });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const events = call(asked)[Symbol.asyncIterator]();
      const first = events.next();
      while (cli.calls().length === 0) await new Promise((resolve) => setImmediate(resolve));
      vi.advanceTimersByTime(minutes * 60_000 - 1);
      expect(cli.running()).not.toEqual([]);
      vi.advanceTimersByTime(1);
      expect(await first).toMatchObject({ value: { type: "start" } });
      await expect(events.next()).rejects.toMatchObject({ code: "timed_out" });
      expect(cli.running()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("names the command that is not there", async () => {
    const empty = join(configDir, "empty");
    mkdirSync(empty);
    vi.stubEnv("PATH", empty);
    const thrown: unknown = await gather(call(await request())).catch((error: unknown) => error);
    expect(thrown).toMatchObject({ code: "no_key", message: expect.stringContaining("no claude command") });
    expect(thrown).not.toBeInstanceOf(ModelFailure);
  });
});

describe("a stop", () => {
  it.each(["hang", "ignore-stop"] as const)("ends the command and removes its folder: %s", async (then) => {
    cli.answer({ lines: [cliStart(), cliText("It")], then });
    const stop = new AbortController();
    const seen: string[] = [];
    for await (const { type } of call(await request(), stop.signal)) {
      seen.push(type);
      if (type === "text") stop.abort();
    }
    expect(seen).toEqual(["start", "text"]);
    expect(cli.stopped()).toBe(true);
    expect(existsSync(cli.calls()[0]?.cwd ?? "")).toBe(false);
  });

  it.each(["hang", "ignore-stop"] as const)("ends the program behind a shell script too: %s", async (then) => {
    cli.wrap();
    cli.answer({ lines: [cliStart(), cliText("It")], then });
    const stop = new AbortController();
    for await (const { type } of call(await request(), stop.signal)) if (type === "text") stop.abort();
    expect(cli.running()).toEqual([]);
    expect(existsSync(cli.calls()[0]?.cwd ?? "")).toBe(false);
  });

  it("does not wait for ever for a program that left the group and holds the output", async () => {
    cli.answer({ lines: [cliStart(), cliText("It")], then: "leave-helper" });
    const stop = new AbortController();
    for await (const { type } of call(await request(), stop.signal)) if (type === "text") stop.abort();
    expect(cli.running()).toEqual([cli.calls()[0]?.helper]);
    expect(existsSync(cli.calls()[0]?.cwd ?? "")).toBe(false);
  });

  it("before the call starts nothing", async () => {
    expect(await gather(call(await request(), AbortSignal.abort()))).toEqual([]);
    expect(cli.calls()).toEqual([]);
  });

  it("comes with a reader that leaves", async () => {
    cli.answer({ lines: [cliStart(), cliText("It")], then: "hang" });
    for await (const _ of call(await request())) break;
    expect(cli.stopped()).toBe(true);
  });
});
