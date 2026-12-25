import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { UserError } from "./errors.js";
import {
  block,
  CANARY,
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
  type Reply,
} from "./fake-api.fixtures.js";
import {
  createModelClient,
  keyAccess,
  liveSource,
  modelHost,
  type LiveSource,
  type ModelEvent,
  type ModelRequest,
} from "./model-client.js";
import { ModelFailure } from "./model-failure.js";
import { readSettings, type Settings } from "./settings.js";
import { CLAUDE_KEY } from "./writers.fixtures.js";

const ref = { owner: "octo", repo: "widgets", number: 7 };

let configDir: string;
let api: FakeApi;
let base: Settings;

beforeEach(async () => {
  configDir = mkdtempSync(join(tmpdir(), "prg-model-"));
  api = await startFakeApi();
  useKey(api.origin, configDir);
  settings();
  base = await readSettings(configDir);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await api.close();
  rmSync(configDir, { recursive: true, force: true });
});

function settings(model: Partial<Settings["model"]> = {}, route = "api"): void {
  writeFileSync(join(configDir, "settings.json"), JSON.stringify({ modelRoute: { "octo/widgets": route }, model }));
}

function request(extra: Partial<ModelRequest> = {}): ModelRequest {
  return {
    kind: "ask",
    system: "You answer.",
    source: liveSource(base, ref, "DIFF", configDir, CLAUDE_KEY),
    turns: [{ role: "user", text: "What does it do?" }],
    effort: "low",
    maxTokens: 8000,
    json: null,
    ...extra,
  };
}

async function collect(
  extra: Partial<ModelRequest> = {},
  model: Partial<Settings["model"]> = {},
): Promise<ModelEvent[]> {
  settings(model);
  return gather(createModelClient(configDir).call(request(extra), new AbortController().signal));
}

async function failureOf(reply: Reply): Promise<ModelFailure> {
  api.answer(reply);
  const error: unknown = await collect().catch((thrown: unknown) => thrown);
  if (!(error instanceof ModelFailure)) throw new Error("no ModelFailure");
  return error;
}

function last(events: readonly ModelEvent[]) {
  const found = events.at(-1);
  if (found?.type !== "end") throw new Error("no end");
  return found;
}

describe("liveSource", () => {
  it.each([
    {},
    { "octo/gears": "api" },
    { "octo/widgets": "agent" },
    { "octo/widgets": "off" },
    { "octo/widgets": "api", "Octo/Widgets": "agent" },
    { "octo/widgets": "api", "Octo/Widgets": "off" },
  ] as const)("refuses the route %j", (modelRoute) => {
    expect(() => liveSource({ ...base, modelRoute }, ref, "DIFF", configDir, CLAUDE_KEY)).toThrow(UserError);
  });

  it("takes the route api without case", () => {
    const source = liveSource({ ...base, modelRoute: { "OCTO/Widgets": "api" } }, ref, "DIFF", configDir, CLAUDE_KEY);
    expect(source).toMatchObject({ ref, text: "DIFF" });
  });
});

describe("a LiveSource", () => {
  it("cannot be copied with another text", () => {
    const copy = { ...request().source, text: "OTHER" };
    const accepted: typeof copy extends LiveSource ? true : false = false;
    expect(accepted).toBe(false);
  });

  it.each(["off", "agent"])("is not sent when the route is %s by then", async (route) => {
    const asked = request();
    settings({}, route);
    const sent = gather(createModelClient(configDir).call(asked, new AbortController().signal));
    await expect(sent).rejects.toMatchObject({ code: "route_off" });
    expect(api.calls).toHaveLength(0);
  });
});

describe("the request", () => {
  it("holds the source once, the settings and no key of ours", async () => {
    api.answer(stream(start(), text(0, "Hi"), end("end_turn")));
    await collect();
    expect(api.calls).toHaveLength(1);
    const [call] = api.calls;
    expect(call?.path).toBe("/v1/messages");
    expect(call?.headers["anthropic-beta"]).toBe("server-side-fallback-2026-07-01");
    expect(call?.body).toEqual({
      model: "claude-opus-5-6",
      max_tokens: 8000,
      stream: true,
      system: "You answer.",
      cache_control: { type: "ephemeral" },
      output_config: { effort: "low" },
      fallbacks: "default",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "DIFF" },
            { type: "text", text: "What does it do?" },
          ],
        },
      ],
    });
  });

  it("asks for no fallback when the setting is off", async () => {
    api.answer(stream(start(), end("end_turn")));
    await collect({}, { fallback: "off" });
    expect(api.calls[0]?.body).not.toHaveProperty("fallbacks");
  });

  it("sends a schema and gives back the text to parse", async () => {
    api.answer(stream(start(), text(0, '{"stops":', "[]}"), end("end_turn")));
    const events = await collect({
      kind: "guide",
      turns: [],
      json: z.strictObject({ stops: z.array(z.string().max(80)), raise: z.string().nullable() }),
    });
    expect(api.calls[0]?.body).toMatchObject({
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: { type: "object", additionalProperties: false } },
      },
      messages: [{ role: "user", content: [{ type: "text", text: "DIFF" }] }],
    });
    expect(last(events)).toMatchObject({ stop: "end_turn", text: '{"stops":[]}' });
  });
});

describe("a schema that JSON Schema cannot hold", () => {
  it("is an error of the caller, not of the key", async () => {
    const run = collect({ json: z.string().transform(Number) });
    await expect(run).rejects.not.toBeInstanceOf(ModelFailure);
    expect(api.calls).toHaveLength(0);
  });
});

describe("the events", () => {
  it("are the start, the text as it comes, and the end with the usage", async () => {
    api.answer(stream(start(), event({ type: "ping" }), text(0, "It ", "adds."), end("end_turn")));
    expect(await collect()).toMatchObject([
      {
        type: "start",
        usage: { input: 120, cacheRead: 30, cacheWrite: 40, output: null },
        host: new URL(api.origin).host,
      },
      { type: "text", text: "It " },
      { type: "text", text: "adds." },
      {
        type: "end",
        stop: "end_turn",
        model: "claude-opus-5-6",
        text: "It adds.",
        usage: { input: 120, cacheRead: 30, cacheWrite: 40, output: 50 },
      },
    ]);
  });

  it.each([
    ["max_tokens", "max_tokens"],
    ["model_context_window_exceeded", "max_tokens"],
    ["refusal", "refusal"],
    ["schema_enforcement_failed", "schema_failed"],
    ["pause_turn", "other"],
  ])("give the stop reason %s as %s", async (reason, stop) => {
    api.answer(stream(start(), text(0, "It"), end(reason)));
    expect(last(await collect()).stop).toBe(stop);
  });

  it("send the answer back unchanged on the next turn", async () => {
    const thinking = { type: "thinking", thinking: "", signature: "c2ln" };
    api.answer(stream(start(), block(0, thinking), text(1, "It adds."), end("end_turn")));
    const { replay } = last(await collect());
    api.answer(stream(start(), end("end_turn")));
    await collect({
      turns: [
        { role: "user", text: "What does it do?" },
        { role: "assistant", replay },
        { role: "user", text: "And then?" },
      ],
    });
    expect(api.calls[1]?.body["messages"]).toEqual([
      ...(api.calls[0]?.body["messages"] as unknown[]),
      { role: "assistant", content: [thinking, { type: "text", text: "It adds.", citations: null }] },
      { role: "user", content: [{ type: "text", text: "And then?" }] },
    ]);
    expect(JSON.stringify(replay)).toBe("{}");
  });

  it("name the model that answered, count each attempt and drop the thinking before a fallback", async () => {
    const attempt = { cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    const fallback = {
      type: "fallback",
      from: { model: "claude-opus-5-6" },
      to: { model: "claude-opus-4-8" },
    };
    const late = { type: "thinking", thinking: "", signature: "bmV3" };
    api.answer(
      stream(
        start(),
        block(0, { type: "thinking", thinking: "", signature: "b2xk" }),
        text(1, "{"),
        block(2, fallback),
        block(3, late),
        text(4, "{}"),
        end("end_turn", {
          input_tokens: 200,
          output_tokens: 20,
          iterations: [
            { type: "message", model: "claude-opus-5-6", input_tokens: 100, output_tokens: 5, ...attempt },
            { type: "fallback_message", model: "claude-opus-4-8", input_tokens: 200, output_tokens: 20, ...attempt },
          ],
        }),
      ),
      stream(start(), end("end_turn")),
    );
    const ended = last(await collect({ json: z.strictObject({}) }));
    expect(ended).toMatchObject({
      model: "claude-opus-4-8",
      text: "{}",
      usage: { input: 300, cacheRead: 0, cacheWrite: 0, output: 25 },
    });
    await collect({ turns: [{ role: "assistant", replay: ended.replay }] });
    expect(api.calls[1]?.body["messages"]).toMatchObject([
      { role: "user" },
      { role: "assistant", content: [{ type: "text", text: "{" }, fallback, late, { type: "text", text: "{}" }] },
    ]);
  });
});

describe("a failure", () => {
  it.each([
    [400, "invalid_request_error", "request_refused"],
    [401, "authentication_error", "key_refused"],
    [402, "billing_error", "spend_cap"],
    [403, "permission_error", "key_refused"],
    [404, "not_found_error", "model_unknown"],
    [413, "request_too_large", "request_refused"],
    [429, "rate_limit_error", "rate_limited"],
    [500, "api_error", "api_error"],
    [503, "overloaded_error", "overloaded"],
    [504, "timeout_error", "api_error"],
    [529, "overloaded_error", "overloaded"],
    [529, "", "overloaded"],
    [418, "new_error", "api_error"],
  ])("with status %i and type %j is %s, after one request", async (status, type, code) => {
    expect((await failureOf(refuse(status, type))).code).toBe(code);
    expect(api.calls).toHaveLength(1);
  });

  it("holds the seconds to wait, and only a number", async () => {
    const wait = (value: string) => refuse(429, "rate_limit_error", { headers: { "retry-after": value } });
    expect(await failureOf(wait("17"))).toMatchObject({ code: "rate_limited", retryAfterSeconds: 17 });
    expect((await failureOf(wait(CANARY))).retryAfterSeconds).toBeUndefined();
  });

  it("tells the spend cap from the rate limit", async () => {
    const details = { error_code: "enforced_spend_limit_reached" };
    expect((await failureOf(refuse(429, "rate_limit_error", { details }))).code).toBe("spend_cap");
  });

  it.each([
    ["overloaded_error", "overloaded"],
    ["api_error", "api_error"],
  ])("in the stream with type %s is %s", async (type, code) => {
    const reply = stream(start(), text(0, "It"), event({ type: "error", error: { type, message: CANARY } }));
    expect((await failureOf(reply)).code).toBe(code);
  });

  it("is network when the stream breaks, ends early or holds no JSON", async () => {
    const broken: Reply = (response) => {
      open(start(), text(0, "It"))(response);
      setTimeout(() => response.destroy(), 20);
    };
    expect((await failureOf(broken)).code).toBe("network");
    expect((await failureOf(stream(start(), text(0, "It")))).code).toBe("network");
    expect((await failureOf(stream(`event: message_start\ndata: ${CANARY}\n\n`))).code).toBe("network");
  });

  it("is network when nothing listens", async () => {
    await api.close();
    expect((await failureOf(refuse(500, "api_error"))).code).toBe("network");
    api = await startFakeApi();
  });

  it.each([["no key", undefined], ["a key that no header can hold", `${CANARY}\nx`]])(
    "is no_key with %s, and sends nothing",
    async (_name, key) => {
      vi.stubEnv("ANTHROPIC_API_KEY", key);
      expect((await failureOf(refuse(500, "api_error"))).code).toBe("no_key");
      expect(api.calls).toHaveLength(0);
    },
  );

  it("holds nothing that the API said", async () => {
    const error = await failureOf(refuse(401, "authentication_error"));
    expect(error.cause).toBeUndefined();
    expect(`${error.stack}${JSON.stringify(error)}${JSON.stringify(error.view())}`).not.toContain("CANARY");
  });
});

const FALLBACK = {
  type: "fallback",
  from: { model: "claude-opus-5-6" },
  to: { model: "claude-opus-4-8" },
};

function cut(index: number, part: string): string {
  return (
    event({ type: "content_block_start", index, content_block: { type: "text", text: "", citations: null } }) +
    event({ type: "content_block_delta", index, delta: { type: "text_delta", text: part } }) +
    event({ type: "content_block_stop", index, incomplete: true })
  );
}

describe("a second model that takes over", () => {
  it("is told when the text of the first one is not part of the answer", async () => {
    api.answer(stream(start(), cut(0, "It deletes "), block(0, FALLBACK), text(1, "It adds."), end("end_turn")));
    const events = await collect();
    expect(events.map((each) => (each.type === "text" ? each.text : each.type))).toEqual([
      "start",
      "It deletes ",
      "restart",
      "It adds.",
      "end",
    ]);
    expect(last(events).text).toBe("It adds.");
  });

  it("is no restart when the text before it stays in the answer", async () => {
    api.answer(stream(start(), text(0, "One."), block(1, FALLBACK), text(2, "Two."), end("end_turn")));
    const events = await collect();
    expect(events.map((each) => each.type)).toEqual(["start", "text", "text", "end"]);
    expect(last(events).text).toBe("One.Two.");
  });
});

describe("a complete message", () => {
  it("ends the call although the API keeps the connection open", async () => {
    api.answer(open(start(), text(0, "It"), end("end_turn")));
    expect(last(await collect())).toMatchObject({ stop: "end_turn", usage: { output: 50 } });
    await api.calls[0]?.closed;
  });
});

describe("a stop", () => {
  it("gives out nothing that was already received", async () => {
    api.answer(stream(start(), text(0, "It ", "adds."), end("end_turn")));
    const stop = new AbortController();
    const seen: string[] = [];
    for await (const each of createModelClient(configDir).call(request(), stop.signal)) {
      seen.push(each.type);
      await new Promise((resolve) => setTimeout(resolve, 50));
      stop.abort();
    }
    expect(seen).toEqual(["start"]);
  });

  it("ends the events without an end and closes the call", async () => {
    api.answer(open(start(), text(0, "It")));
    const stop = new AbortController();
    const seen: string[] = [];
    for await (const each of createModelClient(configDir).call(request(), stop.signal)) {
      seen.push(each.type);
      if (each.type === "text") stop.abort();
    }
    expect(seen).toEqual(["start", "text"]);
    await api.calls[0]?.closed;
  });

  it("before the first event ends the call too", async () => {
    api.answer(() => undefined);
    const stop = new AbortController();
    const events = gather(createModelClient(configDir).call(request(), stop.signal));
    await vi.waitFor(() => expect(api.calls).toHaveLength(1));
    stop.abort();
    await expect(events).resolves.toEqual([]);
    await api.calls[0]?.closed;
  });

  it("happens when the reader leaves the loop", async () => {
    api.answer(open(start(), text(0, "It")));
    for await (const each of createModelClient(configDir).call(request(), new AbortController().signal)) {
      if (each.type === "start") break;
    }
    await api.calls[0]?.closed;
  });

  it("before the call sends nothing", async () => {
    const events = await gather(createModelClient(configDir).call(request(), AbortSignal.abort()));
    expect(events).toEqual([]);
    expect(api.calls).toHaveLength(0);
  });
});

describe("the source files", () => {
  const packages = fileURLToPath(new URL("../../", import.meta.url));
  const sources = readdirSync(packages, { recursive: true, encoding: "utf8" })
    .filter((path) => /^\w+\/src\/.*\.tsx?$/.test(path))
    .map((path) => ({ path, source: readFileSync(join(packages, path), "utf8") }));

  it("load the SDK in one file only", () => {
    const loads = /(?:from|import|require)\s*\(?\s*["']@anthropic-ai\//;
    expect(sources.filter(({ source }) => loads.test(source)).map(({ path }) => path)).toEqual([
      "cli/src/model-client.ts",
    ]);
  });

  it("read a key in one file only", () => {
    const reads = /process\.env(?:\.|\[["'])ANTHROPIC|apiKey\s*:|authToken\s*:/;
    expect(sources.filter(({ source }) => reads.test(source)).map(({ path }) => path)).toEqual([
      "cli/src/model-client.ts",
    ]);
  });
});

const REMOTE = "http://api.example.test";

function profile(baseUrl: string): void {
  vi.stubEnv("ANTHROPIC_API_KEY", undefined);
  vi.stubEnv("ANTHROPIC_BASE_URL", undefined);
  for (const [folder, content] of [
    ["configs", { base_url: baseUrl, authentication: { type: "user_oauth" } }],
    ["credentials", { type: "oauth_token", access_token: CANARY }],
  ] as const) {
    mkdirSync(join(configDir, folder), { mode: 0o700 });
    writeFileSync(join(configDir, folder, "default.json"), JSON.stringify(content), { mode: 0o600 });
  }
}

function setHost(from: "the variable" | "a profile", baseUrl: string): void {
  if (from === "a profile") profile(baseUrl);
  else vi.stubEnv("ANTHROPIC_BASE_URL", baseUrl);
}

describe("who pays", () => {
  const TOKEN = "token-CANARY";

  async function sentHeaders() {
    api.answer(stream(start(), text(0, "It"), end("end_turn")));
    await collect();
    return api.calls[0]?.headers;
  }

  it("is the key, also when there is a token and a profile", async () => {
    profile(api.origin);
    vi.stubEnv("ANTHROPIC_BASE_URL", api.origin);
    vi.stubEnv("ANTHROPIC_API_KEY", CANARY);
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", TOKEN);
    expect(await keyAccess()).toMatchObject({ payer: "ANTHROPIC_API_KEY", problem: null });
    const { authorization = "", "x-api-key": key = "" } = (await sentHeaders()) ?? {};
    expect(`${authorization}${String(key)}`).toContain(CANARY);
    expect(`${authorization}${String(key)}`).not.toContain(TOKEN);
  });

  it("is the token when there is no key, also when there is a profile", async () => {
    profile(api.origin);
    vi.stubEnv("ANTHROPIC_API_KEY", " ");
    vi.stubEnv("ANTHROPIC_BASE_URL", api.origin);
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", TOKEN);
    expect(await keyAccess()).toMatchObject({ payer: "ANTHROPIC_AUTH_TOKEN", problem: null });
    expect((await sentHeaders())?.authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("is the profile when there is neither", async () => {
    profile(api.origin);
    expect(await keyAccess()).toMatchObject({ payer: "profile", problem: null });
    expect((await sentHeaders())?.authorization).toBe(`Bearer ${CANARY}`);
  });

  it("is nobody when there is nothing", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);
    expect(await keyAccess()).toMatchObject({ payer: null });
  });
});

describe("the model", () => {
  it("is the one of the writer", async () => {
    api.answer(stream(start(), end("end_turn")));
    const writer = { ...CLAUDE_KEY, model: "claude-sonnet-5-5" };
    await collect({ source: liveSource(base, ref, "DIFF", configDir, writer) });
    expect(api.calls[0]?.body["model"]).toBe("claude-sonnet-5-5");
  });
});

describe.each(["the variable", "a profile"] as const)("the host from %s", (from) => {
  it.each([REMOTE, "http://127.0.0.1.example.test", "http://localhost.example.test"])(
    "is refused when it is %s",
    async (baseUrl) => {
      const real = vi.spyOn(globalThis, "fetch");
      setHost(from, baseUrl);
      const error: unknown = await collect().catch((thrown: unknown) => thrown);
      expect(error).toBeInstanceOf(UserError);
      expect((error as UserError).message).toContain("https");
      expect((error as UserError).message).toContain(new URL(baseUrl).host);
      expect(real).not.toHaveBeenCalled();
    },
  );

  it("may use http on this machine, and is named", async () => {
    setHost(from, api.origin);
    api.answer(stream(start(), text(0, "It"), end("end_turn")));
    await collect();
    expect(api.calls).toHaveLength(1);
    expect(await modelHost()).toBe(new URL(api.origin).host);
  });

  it("is named without a request and without a password in it", async () => {
    const real = vi.spyOn(globalThis, "fetch");
    setHost(from, "https://me:CANARY@gateway.example.test/claude");
    expect(await modelHost()).toBe("gateway.example.test");
    setHost("the variable", "https://api.anthropic.com");
    expect(await modelHost()).toBeNull();
    expect(real).not.toHaveBeenCalled();
  });
});

describe("the host", () => {
  it("is not named when it is the one of the Claude API", async () => {
    vi.stubEnv("ANTHROPIC_BASE_URL", undefined);
    expect(await modelHost()).toBeNull();
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);
    expect(await modelHost()).toBeNull();
  });

  it("cannot send the code on to another one", async () => {
    const other = await startFakeApi();
    api.answer((response) => void response.writeHead(307, { location: `${other.origin}/v1/messages` }).end());
    expect(await collect().catch((thrown: unknown) => thrown)).toMatchObject({ code: "network" });
    expect(other.calls).toHaveLength(0);
    await other.close();
  });
});

describe("telemetry", () => {
  it("is off, whatever the environment asks for", async () => {
    vi.stubEnv("ANTHROPIC_OPEN_TELEMETRY_TRACES_CONTENT_MODE", "content");
    const key = Symbol.for("opentelemetry.js.api.1");
    const asked: string[] = [];
    const seen = new Proxy({}, { get: (_target, name) => void asked.push(String(name)) });
    Reflect.set(globalThis, key, seen);
    try {
      api.answer(stream(start(), text(0, "It"), end("end_turn")));
      await collect();
    } finally {
      Reflect.deleteProperty(globalThis, key);
    }
    expect(api.calls).toHaveLength(1);
    expect(asked).not.toContain("trace");
  });
});

describe("a credential that the page does not name", () => {
  it.each(["Authorization: Bearer other-CANARY", "X-Team: one\n x-api-key : other-CANARY"])(
    "in the custom headers stops the call: %j",
    async (headers) => {
      vi.stubEnv("ANTHROPIC_CUSTOM_HEADERS", headers);
      const error: unknown = await collect().catch((thrown: unknown) => thrown);
      expect(error).toMatchObject({
        code: "writer_not_ready",
        message: expect.stringContaining("ANTHROPIC_CUSTOM_HEADERS"),
      });
      expect(String(error)).not.toContain("CANARY");
      expect(api.calls).toHaveLength(0);
    },
  );

  it("is not seen in another custom header", async () => {
    vi.stubEnv("ANTHROPIC_CUSTOM_HEADERS", "X-Team: one");
    api.answer(stream(start(), end("end_turn")));
    await collect();
    expect(api.calls[0]?.headers["x-team"]).toBe("one");
  });
});

describe("the federation variables", () => {
  beforeEach(() => {
    profile(api.origin);
    vi.stubEnv("ANTHROPIC_FEDERATION_RULE_ID", "rule");
    vi.stubEnv("ANTHROPIC_ORGANIZATION_ID", "organization");
    vi.stubEnv("ANTHROPIC_IDENTITY_TOKEN", CANARY);
  });

  it("pay before the active profile", async () => {
    expect(await keyAccess()).toMatchObject({ payer: "ANTHROPIC_FEDERATION_RULE_ID", usable: true });
  });

  it("do not pay when a profile is named or when one of them is missing", async () => {
    vi.stubEnv("ANTHROPIC_PROFILE", "default");
    expect(await keyAccess()).toMatchObject({ payer: "profile", usable: true });
    vi.stubEnv("ANTHROPIC_PROFILE", undefined);
    vi.stubEnv("ANTHROPIC_IDENTITY_TOKEN", undefined);
    expect(await keyAccess()).toMatchObject({ payer: "profile", usable: true });
  });
});

describe("a profile", () => {
  const expired = { type: "oauth_token", access_token: CANARY, expires_at: 1 };

  function keep(credentials: object): void {
    writeFileSync(join(configDir, "credentials", "default.json"), JSON.stringify(credentials), { mode: 0o600 });
  }

  it.each<[string, () => void]>([
    ["has no sign-in", () => rmSync(join(configDir, "credentials", "default.json"))],
    ["has expired and cannot be renewed", () => keep(expired)],
  ])("that %s cannot be used, and nothing is sent", async (_name, spoil) => {
    profile(api.origin);
    spoil();
    expect(await keyAccess()).toMatchObject({ payer: "profile", usable: false });
    await expect(collect()).rejects.toMatchObject({ code: "no_key" });
    expect(api.calls).toHaveLength(0);
  });

  it("that only has to be renewed can be used", async () => {
    profile(api.origin);
    const authentication = { type: "user_oauth", client_id: "client" };
    const config = JSON.stringify({ base_url: api.origin, authentication });
    writeFileSync(join(configDir, "configs", "default.json"), config, { mode: 0o600 });
    keep({ ...expired, refresh_token: CANARY });
    expect(await keyAccess()).toMatchObject({ payer: "profile", usable: true });
  });
});

describe("a call without a clear end", () => {
  it.each<[string, Reply, string, boolean]>([
    ["that was cut off", (response) => void response.destroy(), "network", true],
    ["with an error of the server", refuse(500, "api_error"), "api_error", true],
    ["that was refused", refuse(429, "rate_limit_error"), "rate_limited", false],
  ])("%s tells whether it may be billed", async (_name, reply, code, mayBeBilled) => {
    api.answer(reply);
    await expect(collect()).rejects.toMatchObject({ code, mayBeBilled });
  });

  it("that never reached the server cannot be billed", async () => {
    const gone = await startFakeApi();
    await gone.close();
    vi.stubEnv("ANTHROPIC_BASE_URL", gone.origin);
    await expect(collect()).rejects.toMatchObject({ code: "network", mayBeBilled: false });
  });

  it("that was stopped before it was sent says so", async () => {
    const stop = new AbortController();
    const events = gather(createModelClient(configDir).call(request(), stop.signal));
    stop.abort();
    await expect(events).rejects.toMatchObject({ code: "writer_not_ready" });
    expect(api.calls).toHaveLength(0);
  });
});
