import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request as httpRequest, type ClientRequest, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AskFrame, GuideFrame, TokenUsage } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CANARY,
  end,
  event,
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
import { servePrs } from "./fixtures-runner.js";
import { createLiveModel } from "./live-model.js";
import { liveSource } from "./model-client.js";
import { ModelFailure } from "./model-failure.js";
import { providerKits } from "./provider-kits.js";
import { startServer, TOKEN_HEADER, type ModelDesk, type RunningServer } from "./server.js";
import { readSettings } from "./settings.js";
import { createWorkbench } from "./workbench.js";
import { CLAUDE_KEY } from "./writers.fixtures.js";

const now = () => new Date(2026, 11, 23, 10);
const ASK = {
  ref: "octo/widgets#7",
  thread: null,
  part: { pr: 7, path: "src/a.ts", contentHash: "0123456789abcdef", occurrence: 0 },
  scope: "hunk",
  question: "Why?",
  writer: CLAUDE_KEY.choice,
};

let configDir: string;
let api: FakeApi;
let server: RunningServer | undefined;
let printed: string[];

const USAGE: TokenUsage = { input: 1, cacheRead: 2, cacheWrite: 3, output: 4 };
const DONE = {
  type: "done",
  end: "complete",
  model: "claude-opus-5-6",
  usage: USAGE,
  today: { tokens: 10, limit: 100 },
} as const satisfies AskFrame;

const liveDesk: ModelDesk = {
  async *ask(ref, { question }, signal) {
    const source = liveSource(await readSettings(configDir), ref, "DIFF", configDir, CLAUDE_KEY);
    const events = createLiveModel(configDir, now, providerKits(configDir)).call(
      {
        kind: "ask",
        system: "You answer.",
        source,
        turns: [{ role: "user", text: question }],
        effort: "low",
        maxTokens: 8000,
        json: null,
        confirm: async () => undefined,
      },
      signal,
    );
    for await (const event of events) {
      if (event.type === "start") yield { type: "hint" };
      if (event.type === "text") yield { type: "text", text: event.text };
      if (event.type === "end") yield { ...DONE, model: event.model, usage: event.usage };
    }
  },
  async *guide() {
    yield* [];
  },
  stopGuide: () => undefined,
  close: () => undefined,
};

function asking(ask: ModelDesk["ask"]): ModelDesk {
  return { ...liveDesk, ask };
}

async function serve(model?: ModelDesk): Promise<void> {
  await server?.close();
  server = await startServer(createWorkbench({ run: servePrs([]), configDir, now }), new Map(), undefined, 0, model);
}

interface Sent {
  readonly path?: string;
  readonly body?: unknown;
  readonly method?: string;
  readonly headers?: Record<string, string>;
}

function post({ path = "/api/model/ask", body = ASK, method = "POST", headers = {} }: Sent = {}): ClientRequest {
  const sent = httpRequest(`${server?.origin}${path}`, {
    method,
    agent: false,
    headers: { [TOKEN_HEADER]: server?.token, "content-type": "application/json", ...headers },
  });
  sent.end(method === "GET" ? undefined : JSON.stringify(body));
  return sent;
}

function answered(sent: ClientRequest): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => sent.once("response", resolve).once("error", reject));
}

async function ask(sent: Sent = {}) {
  const response = await answered(post(sent));
  const chunks: Buffer[] = [];
  for await (const chunk of response as AsyncIterable<Buffer>) chunks.push(chunk);
  return { status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString() };
}

function framesOf(body: string): unknown[] {
  expect(body.endsWith("\n")).toBe(true);
  return body.trimEnd().split("\n").map((line) => JSON.parse(line) as unknown);
}

beforeEach(async () => {
  configDir = mkdtempSync(join(tmpdir(), "prg-model-server-"));
  writeFileSync(join(configDir, "settings.json"), '{"modelRoute":{"octo/widgets":"api"}}');
  api = await startFakeApi();
  useKey(api.origin, configDir);
  printed = [];
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...said: unknown[]) => void printed.push(said.map(String).join(" ")));
  }
  for (const output of [process.stdout, process.stderr]) {
    vi.spyOn(output, "write").mockImplementation((chunk) => {
      printed.push(String(chunk));
      return true;
    });
  }
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await server?.close();
  server = undefined;
  await api.close();
  rmSync(configDir, { recursive: true, force: true });
});

function gate(): { readonly passed: Promise<void>; pass(): void } {
  let pass = () => {};
  const passed = new Promise<void>((resolve) => (pass = resolve));
  return { passed, pass };
}

function expectNoKey(got: object): void {
  const kept = readdirSync(configDir, { recursive: true, encoding: "utf8" })
    .map((name) => join(configDir, name))
    .filter((path) => statSync(path).isFile())
    .map((path) => readFileSync(path, "utf8"));
  for (const each of [JSON.stringify(got), ...printed, ...kept]) expect(each).not.toContain("CANARY");
}

describe("a streaming answer", () => {
  it("is one JSON frame per line under the same headers as every answer", async () => {
    const frames = [{ type: "hint" }, { type: "text", text: "a\nb" }, DONE] as const;
    await serve(asking(async function* () {
      yield* frames;
    }));
    const { status, headers, body } = await ask();
    expect(status).toBe(200);
    expect(framesOf(body)).toEqual(frames);
    expect(headers).toMatchObject({
      "content-type": "application/x-ndjson; charset=utf-8",
      "content-security-policy":
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
    });
    expect(headers).not.toHaveProperty("access-control-allow-origin");
  });

  it("gives out a frame before the next one exists", async () => {
    const next = gate();
    await serve(asking(async function* () {
      yield { type: "hint" };
      await next.passed;
      yield DONE;
    }));
    const response = await answered(post());
    const lines: string[] = [];
    for await (const chunk of response as AsyncIterable<Buffer>) {
      lines.push(chunk.toString());
      next.pass();
    }
    expect(lines).toEqual(['{"type":"hint"}\n', `${JSON.stringify(DONE)}\n`]);
  });

  it("holds every frame when the page reads slowly", async () => {
    const long = "x".repeat(100_000);
    await serve(asking(async function* () {
      for (let index = 0; index < 40; index += 1) yield { type: "text", text: long };
      yield DONE;
    }));
    const response = await answered(post());
    await new Promise((resolve) => setTimeout(resolve, 50));
    const chunks: Buffer[] = [];
    for await (const chunk of response as AsyncIterable<Buffer>) chunks.push(chunk);
    expect(framesOf(Buffer.concat(chunks).toString())).toHaveLength(41);
  });

  it("is an ordinary JSON error when nothing was sent yet", async () => {
    await serve(asking(async function* () {
      yield* [];
      throw new ModelFailure("rate_limited", 17);
    }));
    const { status, headers, body } = await ask();
    expect(status).toBe(429);
    expect(headers["content-type"]).toBe("application/json; charset=utf-8");
    expect(JSON.parse(body)).toEqual({
      code: "rate_limited",
      error: "The provider limits the rate of requests now. Try again later.",
      retryAfterSeconds: 17,
    });
  });

  it("ends with an error frame when it breaks later, and hides an unexpected error", async () => {
    for (const [thrown, code, error] of [
      [new ModelFailure("network"), "network", "The connection to the provider failed or ended early. Try again."],
      [new Error("a secret detail"), "api_error", "Unexpected error"],
    ] as const) {
      await serve(asking(async function* () {
        yield { type: "hint" };
        throw thrown;
      }));
      const { status, body } = await ask();
      expect(status).toBe(200);
      expect(framesOf(body)).toEqual([{ type: "hint" }, { type: "error", usage: null, code, error }]);
    }
  });

  it("prints only the class and the frames of an unexpected error", async () => {
    const secret = new TypeError("const token = 1\n    at secret (diff line)", { cause: new Error("the question") });
    for (const sentFirst of [[], [{ type: "hint" }]] as const) {
      printed = [];
      await serve(asking(async function* () {
        yield* sentFirst;
        throw secret;
      }));
      expect((await ask()).body).toContain('"error":"Unexpected error"');
      expect(printed).toHaveLength(1);
      expect(printed[0]).toMatch(/^TypeError\n +at .*model-server\.test\.ts/);
      expect(printed[0]).not.toMatch(/const token|secret|the question/);
    }
  });

  it("prints nothing about a guide that did not pass the check", async () => {
    await serve({
      ...liveDesk,
      async *guide() {
        yield* [];
        throw new ModelFailure("check_failed", undefined, ["stops.0.title: longer than 80 characters"]);
      },
    });
    const { body } = await ask({ path: "/api/model/guide", body: { ref: ASK.ref, regenerate: true, writer: ASK.writer } });
    expect(JSON.parse(body)).toMatchObject({ code: "check_failed", problems: ["stops.0.title: longer than 80 characters"] });
    expect(printed).toEqual([]);
  });

  it("is stopped when the page closes the connection, before and after the first frame", async () => {
    for (const frames of [[], [{ type: "hint" }]] as const) {
      const begun = gate();
      const stopped = gate();
      await serve(asking(async function* (_ref, _request, signal) {
        try {
          yield* frames;
          begun.pass();
          await new Promise((resolve) => signal.addEventListener("abort", resolve));
        } finally {
          stopped.pass();
        }
      }));
      const sent = post();
      sent.on("error", () => undefined);
      await begun.passed;
      sent.destroy();
      await stopped.passed;
    }
    expect(printed).toEqual([]);
  });

  it("asks for no further frame when the page goes away while it reads slowly", async () => {
    const full = gate();
    const stopped = gate();
    let asked = 0;
    await serve(asking(async function* (_ref, _request, signal) {
      try {
        while (!signal.aborted) {
          asked += 1;
          yield { type: "text", text: "x".repeat(20_000_000) };
        }
        asked = -1;
      } finally {
        stopped.pass();
      }
    }));
    const sent = post();
    sent.on("error", () => undefined);
    (await answered(sent)).once("readable", full.pass);
    await full.passed;
    sent.destroy();
    await stopped.passed;
    expect(asked).toBeGreaterThan(0);
  });

  it("serves the guide route with its own request", async () => {
    const seen: unknown[] = [];
    const done = { type: "done", cached: true, model: null, usage: null, today: DONE.today } as const satisfies GuideFrame;
    await serve({
      ...liveDesk,
      async *guide(ref, { regenerate }) {
        seen.push(ref, regenerate);
        yield done;
      },
    });
    const { body } = await ask({ path: "/api/model/guide", body: { ref: ASK.ref, regenerate: true, writer: ASK.writer } });
    expect(framesOf(body)).toEqual([done]);
    expect(seen).toEqual([{ owner: "octo", repo: "widgets", number: 7 }, true]);
  });
});

describe("the model routes", () => {
  it("refuse what every route refuses, before the desk is asked", async () => {
    const asked = vi.fn(async function* () {
      yield DONE;
    });
    await serve(asking(asked));
    const wrong: readonly (readonly [Sent, number])[] = [
      [{ headers: { [TOKEN_HEADER]: "x".repeat(43) } }, 401],
      [{ headers: { host: "evil.test" } }, 403],
      [{ headers: { origin: "http://evil.test" } }, 403],
      [{ headers: { "content-type": "text/plain" } }, 415],
      [{ method: "GET" }, 405],
      [{ body: { ...ASK, extra: 1 } }, 400],
      [{ body: { ...ASK, question: " " } }, 400],
      [{ body: { ...ASK, ref: "octo" } }, 400],
      [{ path: "/api/model/guide" }, 400],
    ];
    for (const [sent, status] of wrong) expect((await ask(sent)).status).toBe(status);
    expect(asked).not.toHaveBeenCalled();
  });

  it("are not there without a desk", async () => {
    await serve();
    expect((await ask()).status).toBe(404);
    expect((await ask({ path: "/api/model/guide" })).status).toBe(404);
  });
});

describe("from the page to the API", () => {
  it("streams an answer", async () => {
    api.answer(stream(start(), text(0, "It ", "adds."), end("end_turn")));
    await serve(liveDesk);
    const { status, body } = await ask();
    expect(status).toBe(200);
    expect(framesOf(body)).toMatchObject([
      { type: "hint" },
      { type: "text", text: "It " },
      { type: "text", text: "adds." },
      { type: "done", usage: { input: 120, output: 50 } },
    ]);
  });

  it("closes the call to the API when the page stops", async () => {
    api.answer(open(start(), text(0, "It")));
    await serve(liveDesk);
    const sent = post();
    sent.on("error", () => undefined);
    await answered(sent);
    sent.destroy();
    await api.calls[0]?.closed;
  });

  it.each([
    [{}],
    [{ "octo/widgets": "off" }],
    [{ "octo/widgets": "agent" }],
    [{ "OCTO/Widgets": "api", "octo/widgets": "agent" }],
    [{ "OCTO/Widgets": "api", "octo/widgets": "off" }],
  ])("sends no request with the route %j", async (modelRoute) => {
    writeFileSync(join(configDir, "settings.json"), JSON.stringify({ modelRoute }));
    await serve(liveDesk);
    const { status, body } = await ask();
    expect(status).toBe(409);
    expect(JSON.parse(body)).toMatchObject({ code: "route_off" });
    expect(api.calls).toHaveLength(0);
  });

  const inStream = (type: string) =>
    stream(start(), text(0, "It"), event({ type: "error", error: { type, message: CANARY } }));

  it.each<[string, Reply, number, string]>([
    ["400", refuse(400, "invalid_request_error"), 409, "request_refused"],
    ["401", refuse(401, "authentication_error"), 409, "key_refused"],
    ["403", refuse(403, "permission_error"), 409, "key_refused"],
    ["404", refuse(404, "not_found_error"), 409, "model_unknown"],
    ["429", refuse(429, "rate_limit_error", { headers: { "retry-after": CANARY } }), 429, "rate_limited"],
    [
      "a spend cap",
      refuse(429, "rate_limit_error", { details: { error_code: "enforced_spend_limit_reached", note: CANARY } }),
      429,
      "spend_cap",
    ],
    ["500", refuse(500, "api_error"), 502, "api_error"],
    ["529", refuse(529, "overloaded_error"), 503, "overloaded"],
    ["a cut connection", (response) => void response.destroy(), 502, "network"],
    ["no JSON", stream(`event: message_start\ndata: ${CANARY}\n\n`), 502, "network"],
    ["an error first in the stream", stream(event({ type: "error", error: { type: "api_error", message: CANARY } })), 502, "api_error"],
    ["overloaded in the stream", inStream("overloaded_error"), 200, "overloaded"],
    ["an error in the stream", inStream("api_error"), 200, "api_error"],
    ["an early end", stream(start(), text(0, "It")), 200, "network"],
  ])("shows and keeps no key after %s", async (_name, reply, status, code) => {
    api.answer(reply);
    await serve(liveDesk);
    const got = await ask();
    expect(got.status).toBe(status);
    expect(got.body).toContain(`"code":"${code}"`);
    expect(api.calls[0]?.headers.authorization).toContain(CANARY);
    expectNoKey(got);
  });

  it.each([
    ["model-usage.jsonl", "{\n", "line 1 is broken"],
    ["settings.json", "{", "is not JSON"],
  ])("names a damaged %s, with a code", async (name, content, message) => {
    await serve(liveDesk);
    writeFileSync(join(configDir, name), content);
    const { status, body } = await ask();
    expect(status).toBe(409);
    expect(JSON.parse(body)).toEqual({ code: "api_error", error: expect.stringContaining(message) as string });
    expect(api.calls).toHaveLength(0);
  });

  it("shows no key that no header can hold", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", `${CANARY}\nx`);
    await serve(liveDesk);
    const got = await ask();
    expect(got.body).toContain('"code":"no_key"');
    expectNoKey(got);
  });
});
