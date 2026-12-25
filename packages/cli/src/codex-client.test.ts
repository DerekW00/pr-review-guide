import { mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { WireGuide, type ModelErrorCode } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { openCodexDesk, SENTINEL, unchangedSignIn, type CodexDesk } from "./codex-desk.fixtures.js";
import {
  CODEX_BEGUN,
  CODEX_DONE,
  CODEX_KEY,
  CODEX_MODELS,
  CODEX_PLAN,
  codexAnswer,
  codexFailure,
  codexItem,
  type CodexCall,
  type CodexReply,
} from "./fake-codex.fixtures.js";
import { textReplay } from "./model-client.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { CLAUDE_PLAN } from "./writers.fixtures.js";

const ref = { owner: "octo", repo: "widgets", number: 7 };
const USED = { input: 40, cacheRead: 60, cacheWrite: 0, output: 15 };
const START = {
  type: "start",
  usage: { input: 0, cacheRead: 0, cacheWrite: 0, output: null },
  host: "OpenAI, through your Codex sign-in",
};
const DISABLED =
  "shell_tool unified_exec code_mode_host multi_agent multi_agent_v2 apps plugins remote_plugin hooks browser_use " +
  "browser_use_external browser_use_full_cdp_access in_app_browser computer_use image_generation view_image goals " +
  "sleep_tool memories tool_suggest skill_mcp_dependency_install workspace_dependencies request_permissions_tool " +
  "shell_snapshot";

let desk: CodexDesk;

beforeEach(() => {
  desk = openCodexDesk();
});

afterEach(() => {
  desk.close();
});

async function sent(reply: CodexReply = codexAnswer("Hi"), ...asked: Parameters<CodexDesk["request"]>): Promise<CodexCall> {
  desk.codex.answer(reply);
  expect((await desk.call(await desk.request(...asked))).error).toBeNull();
  const [call] = desk.codex.sent();
  if (!call) throw new Error("nothing was sent");
  return call;
}

async function after(reply: CodexReply) {
  desk.codex.answer(reply);
  const { events, error } = await desk.call(await desk.request());
  return { events, error, failure: codeOf(error) };
}

function codeOf(error: unknown): ModelErrorCode | null {
  return error instanceof ModelFailure || error instanceof ModelRefusal ? error.code : null;
}

function runOf({ cwd }: CodexCall): string {
  return dirname(cwd);
}

describe("the command", () => {
  it("has exactly these arguments, so that codex has no tools, no session and no settings of the owner", async () => {
    const call = await sent(codexAnswer("{}"), { json: z.object({ word: z.string() }) });
    const run = runOf(call);
    const settings = [
      'approval_policy="never"',
      'web_search="disabled"',
      "project_doc_max_bytes=0",
      "include_permissions_instructions=false",
      "include_environment_context=false",
      "include_apps_instructions=false",
      "include_collaboration_mode_instructions=false",
      "skills.include_instructions=false",
      "skills.bundled.enabled=false",
      'history.persistence="none"',
      "agents.enabled=false",
      `model_catalog_json="${run}/catalog.json"`,
      `model_instructions_file="${run}/system.md"`,
    ];
    expect(call.args).toEqual([
      ...["exec", "--json", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--ignore-rules"],
      ...["-s", "read-only"],
      ...settings.flatMap((setting) => ["-c", setting]),
      ...DISABLED.split(" ").flatMap((feature) => ["--disable", feature]),
      ...["-m", "gpt-9-large", "-c", 'model_reasoning_effort="low"'],
      ...["--output-schema", `${run}/schema.json`, "-"],
    ]);
  });

  it("gets the system text, the schema and a list of models without tools as files", async () => {
    const { given } = await sent(codexAnswer("{}"), { json: WireGuide });
    const none = {
      tool_mode: "direct",
      multi_agent_version: null,
      apply_patch_tool_type: null,
      experimental_supported_tools: [],
      supports_search_tool: false,
      shell_type: "disabled",
    };
    expect(given["system.md"]).toBe("You answer.");
    expect(JSON.parse(given["catalog.json"] ?? "")).toEqual({
      models: CODEX_MODELS.models.map((model) => ({ ...model, ...none })),
    });
    const { $schema: _, ...schema } = z.toJSONSchema(WireGuide, { target: "draft-7" });
    expect(JSON.parse(given["schema.json"] ?? "")).toEqual(schema);
  });

  it("has no schema when the answer is plain text", async () => {
    const { args, given } = await sent();
    expect(args).not.toContain("--output-schema");
    expect(Object.keys(given).sort()).toEqual(["catalog.json", "system.md"]);
  });

  it("gets the code only on its input, without an at sign, in an empty folder", async () => {
    const { input, args, files } = await sent(codexAnswer("Hi"), {
      turns: [
        { role: "user", text: "See @/etc/hosts" },
        { role: "assistant", replay: textReplay(ref, "Earlier @b") },
        { role: "user", text: "And now?" },
      ],
    });
    expect(input).toContain("DIFF\nSee \\u0040/etc/hosts\n");
    expect(input).toContain("Earlier \\u0040b");
    expect(input.endsWith("And now?")).toBe(true);
    expect(input).not.toContain("@");
    expect(args.join(" ")).not.toContain("DIFF");
    expect(files).toEqual([]);
  });

  it.each([
    ["max", "high"],
    ["medium", "medium"],
  ] as const)("asks for %s as %s, the nearest effort that the model has", async (effort, given) => {
    expect((await sent(codexAnswer("Hi"), { effort })).args).toContain(`model_reasoning_effort="${given}"`);
  });

  it("goes up to the lowest effort of a model that has nothing lower", async () => {
    const { args } = await sent(codexAnswer("Hi"), {}, { ...CODEX_PLAN, model: "gpt-9-plan" });
    expect(args).toContain('model_reasoning_effort="medium"');
  });
});

describe("the environment", () => {
  it("of a plan call holds a private home with links only, and no key of the shell", async () => {
    vi.stubEnv("CODEX_API_KEY", SENTINEL);
    vi.stubEnv("OPENAI_API_KEY", SENTINEL);
    vi.stubEnv("CODEX_CA_CERTIFICATE", "/ca.pem");
    const call = await sent();
    const home = join(runOf(call), "home");
    expect(call.env).toMatchObject({ CODEX_HOME: home, CODEX_CA_CERTIFICATE: "/ca.pem", HOME: home });
    expect(call.home).toEqual({
      "auth.json": join(desk.owned, "auth.json"),
      "auth.lock": join(desk.owned, "auth.lock"),
    });
    for (const { env } of desk.codex.calls()) expect(Object.values(env)).not.toContain(SENTINEL);
    expect(unchangedSignIn(desk)).toBe(true);
  });

  it("of a plan call uses the usual folder of codex when CODEX_HOME is not set", async () => {
    vi.stubEnv("CODEX_HOME", undefined);
    mkdirSync(join(process.env["HOME"] ?? "", ".codex"));
    expect((await sent()).home["auth.json"]).toBe(join(process.env["HOME"] ?? "", ".codex/auth.json"));
  });

  it("of a key call holds one key and an empty home, and no sign-in", async () => {
    vi.stubEnv("OPENAI_API_KEY", "key-of-openai");
    const call = await sent(codexAnswer("Hi"), {}, CODEX_KEY);
    const home = join(runOf(call), "home");
    expect(call.env).toMatchObject({ HOME: home, CODEX_HOME: home, CODEX_API_KEY: "key-of-openai" });
    expect(call.env).not.toHaveProperty("OPENAI_API_KEY");
    expect(call.home).toEqual({});
    expect(Object.values(call.env)).not.toContain(SENTINEL);
    expect(desk.codex.calls().map(({ args }) => args[0])).not.toContain("login");
  });

  it("of a key call prefers the key that is meant for codex", async () => {
    vi.stubEnv("OPENAI_API_KEY", "key-of-openai");
    vi.stubEnv("CODEX_API_KEY", "key-of-codex");
    expect((await sent(codexAnswer("Hi"), {}, CODEX_KEY)).env["CODEX_API_KEY"]).toBe("key-of-codex");
  });
});

describe("the sign-in check", () => {
  it("runs before every call, with the environment of the call", async () => {
    await sent();
    await sent();
    const status = desk.codex.calls().filter(({ args }) => args.join(" ") === "login status");
    const calls = desk.codex.sent();
    expect(calls).toHaveLength(2);
    expect(status.map(({ env }) => env)).toEqual(calls.map(({ env }) => env));
    expect(status.map(({ home }) => home)).toEqual(calls.map(({ home }) => home));
  });

  it.each([
    ["a stored key", { code: 0, stderr: "Logged in using an API key - sk-pro***cdef\n" }],
    ["no sign-in", { code: 1, stderr: "Not logged in\n" }],
    ["a longer text", { code: 0, stderr: "Logged in using ChatGPT Gateway\n" }],
    ["the right text and a failure", { code: 1, stderr: "Logged in using ChatGPT\n" }],
  ])("sends nothing with %s", async (_, status) => {
    desk.codex.set({ status });
    const { events, error } = await desk.call(await desk.request());
    expect(events).toEqual([]);
    expect(codeOf(error)).toBe("writer_not_ready");
    expect(String(error)).toContain("`codex login`");
    expect(String(error)).not.toContain("sk-pro");
    expect(desk.codex.sent()).toEqual([]);
  });
});

describe("before the call", () => {
  it.each(["login", "debug"])("sends nothing when codex %s replaced the link to the sign-in", async (replacesAt) => {
    desk.codex.set({ replacesAt });
    const { events, error } = await desk.call(await desk.request());
    expect(events).toEqual([]);
    expect(codeOf(error)).toBe("writer_not_ready");
    expect(String(error)).toContain("replaced the link");
    expect(desk.codex.sent()).toEqual([]);
    expect(unchangedSignIn(desk)).toBe(true);
  });

  it("a stop sends nothing, and says so", async () => {
    desk.codex.set({ stuckAt: "debug" });
    const stop = new AbortController();
    const outcome = desk.call(await desk.request(), stop.signal);
    await vi.waitFor(() => expect(desk.codex.calls().map(({ args }) => args[0])).toContain("debug"));
    stop.abort();
    const { events, error } = await outcome;
    expect(events).toEqual([]);
    expect(codeOf(error)).toBe("writer_not_ready");
    expect(desk.codex.sent()).toEqual([]);
    expect(desk.runsLeft()).toEqual([]);
  });
});

describe("the events", () => {
  it("are the start, the whole answer and the end, with cached input counted once", async () => {
    const reply = codexAnswer("Hello");
    const lines = [...CODEX_BEGUN, codexItem("reasoning"), codexItem("error", { severity: "warning" }), "not json"];
    const { events, error } = await after({ lines: [...lines, ...reply.lines.slice(2)] });
    expect(error).toBeNull();
    expect(events).toEqual([
      START,
      { type: "text", text: "Hello" },
      { type: "end", stop: "end_turn", model: "gpt-9-large", text: "Hello", usage: USED, replay: textReplay(ref, "Hello") },
    ]);
    expect(desk.used).toEqual([USED]);
  });

  it("keep only the last message as the answer", async () => {
    const message = (text: string) => codexItem("agent_message", { text });
    const { events } = await after({ lines: [...CODEX_BEGUN, message("I will look."), message("Answer"), CODEX_DONE] });
    expect(events.filter(({ type }) => type === "text")).toEqual([{ type: "text", text: "Answer" }]);
  });

  it.each([
    ["a tool step", codexItem("tool_call", { tool: "shell" })],
    ["a command", { ...codexItem("command_execution"), type: "item.started" }],
    ["an unknown kind of item", codexItem("something_new")],
    ["an error that is not a warning", codexItem("error", { severity: "error" })],
    ["an item without a kind", { type: "item.completed", item: {} }],
  ])("end the call and drop the answer at %s", async (_, line) => {
    const lines = [...CODEX_BEGUN, line, codexItem("agent_message", { text: "Bad" }), CODEX_DONE];
    const { events, failure } = await after({ lines, then: "hang" });
    expect(events).toEqual([START]);
    expect(failure).toBe("api_error");
    expect(desk.codex.running()).toEqual([]);
    expect(desk.runsLeft()).toEqual([]);
  });
});

describe("a failure", () => {
  const status = (code: string) => `unexpected status ${code}: SECRET-LINE, url: https://example.com/v1/responses`;

  it.each<[string, ModelErrorCode]>([
    [status("401 Unauthorized"), "key_refused"],
    [status("403 Forbidden"), "key_refused"],
    ["exceeded retry limit, last status: 429 Too Many Requests. SECRET-LINE", "rate_limited"],
    ["You’ve hit your usage limit. SECRET-LINE", "rate_limited"],
    ["Quota exceeded. Check your plan and billing details. SECRET-LINE", "spend_cap"],
    ["The model `gpt-9-large` does not exist or you do not have access to it. SECRET-LINE", "model_unknown"],
    ["Selected model is at capacity. SECRET-LINE", "overloaded"],
    ['{"error":{"type":"invalid_request_error","message":"SECRET-LINE"}}', "request_refused"],
  ])("that is a clear refusal does not count as sent: %s", async (message, code) => {
    const { events, error, failure } = await after(codexFailure(message));
    expect(failure).toBe(code);
    expect(events).toEqual([]);
    expect(JSON.stringify([error, String(error)])).not.toContain("SECRET-LINE");
  });

  it.each<[string, ModelErrorCode, CodexReply]>([
    ["a cut stream", "network", codexFailure("stream disconnected before completion: SECRET-LINE")],
    ["high demand", "overloaded", codexFailure("We’re currently experiencing high demand, SECRET-LINE")],
    ["an unknown text", "api_error", codexFailure("SECRET-LINE")],
    ["no last event", "api_error", { lines: CODEX_BEGUN, exitCode: 0 }],
    [
      "a refusal after a cut stream",
      "rate_limited",
      codexFailure(
        "exceeded retry limit, last status: 429 Too Many Requests",
        "Reconnecting... 1/5 (stream disconnected before completion: closed)",
      ),
    ],
  ])("that may have been billed counts as sent: %s", async (_, code, reply) => {
    const { events, error, failure } = await after(reply);
    expect(failure).toBe(code);
    expect(events).toEqual([START]);
    expect(JSON.stringify([error, String(error)])).not.toContain("SECRET-LINE");
    expect(desk.runsLeft()).toEqual([]);
  });

  it("before the first event says that this codex did not take the call", async () => {
    const { events, failure } = await after({ lines: [], exitCode: 2 });
    expect(failure).toBe("writer_not_ready");
    expect(events).toEqual([]);
  });

  it("of a missing command names the command", async () => {
    const request = await desk.request();
    vi.stubEnv("PATH", desk.configDir);
    const { events, error } = await desk.call(request);
    expect(codeOf(error)).toBe("writer_not_ready");
    expect(String(error)).toContain("no codex command");
    expect(events).toEqual([]);
  });

  it("of a key that is not there starts no command", async () => {
    const { error } = await desk.call(await desk.request({}, CODEX_KEY));
    expect(codeOf(error)).toBe("no_key");
    expect(desk.codex.calls()).toEqual([]);
  });

  it("of a model that codex does not list sends nothing", async () => {
    const { error } = await desk.call(await desk.request({}, { ...CODEX_PLAN, model: "gpt-0" }));
    expect(codeOf(error)).toBe("model_unknown");
    expect(desk.codex.sent()).toEqual([]);
  });

  it("of a route that is off, or of a writer that is not codex, starts no command", async () => {
    const [other, request] = [await desk.request({}, CLAUDE_PLAN), await desk.request()];
    expect(codeOf((await desk.call(other)).error)).toBe("writer_changed");
    desk.route("off");
    expect(codeOf((await desk.call(request)).error)).toBe("route_off");
    expect(desk.codex.calls()).toEqual([]);
  });
});

describe("the private folder", () => {
  it("is only for the owner and is gone after the call", async () => {
    let mode = 0;
    desk.codex.answer(codexAnswer("Hi"));
    const client = desk.kit.client(() => {
      mode = statSync(join(process.env["TMPDIR"] ?? "", desk.runsLeft()[0] ?? "")).mode & 0o777;
    });
    for await (const _ of client.call(await desk.request(), new AbortController().signal));
    expect(mode).toBe(0o700);
    expect(desk.runsLeft()).toEqual([]);
    expect(unchangedSignIn(desk)).toBe(true);
  });

  it("is gone after a stop, and so is the command", async () => {
    desk.codex.answer({ lines: [...CODEX_BEGUN, codexItem("reasoning")], then: "hang" });
    const stop = new AbortController();
    const events = [];
    for await (const event of desk.kit.client(() => undefined).call(await desk.request(), stop.signal)) {
      events.push(event);
      stop.abort();
    }
    expect(events).toEqual([START]);
    expect(desk.codex.running()).toEqual([]);
    expect(desk.runsLeft()).toEqual([]);
  });
});

describe("a sign-in that is no longer a link", () => {
  it("drops the answer, and prg offers the sign-in no more", async () => {
    const { events, error, failure } = await after({ ...codexAnswer("Hi"), then: "replace-sign-in" });
    expect(events).toEqual([START]);
    expect(failure).toBe("writer_not_ready");
    expect(String(error)).toContain("`codex login`");
    desk.codex.answer(codexAnswer("Hi"));
    expect((await desk.call(await desk.request())).events).toEqual([]);
    expect(desk.codex.sent()).toHaveLength(1);
  });
});
