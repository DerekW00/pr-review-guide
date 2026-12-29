import { contentHash, type AskFrame, type AskRequest, type GuideFrame, type LiveGuideRequest } from "@prg/core";
import { describe, expect, it, vi } from "vitest";
import { createLiveApi, parseAskFrame, parseGuideFrame, STREAM_ENDED } from "./live-stream.js";
import { WRITER } from "./views.fixtures.js";

const PART = {
  pr: 7,
  path: "src/session.ts",
  contentHash: contentHash("src/session.ts", ["const ttl = 30;"], ["const ttl = 60;"]),
  occurrence: 0,
};

const ASK_REQUEST: AskRequest = {
  ref: "octo/widgets#7",
  thread: null,
  part: PART,
  scope: "hunk",
  question: "What changed?",
  writer: WRITER.choice,
};

const GUIDE_REQUEST: LiveGuideRequest = {
  ref: "octo/widgets#7",
  regenerate: false,
  writer: WRITER.choice,
};

const USAGE = { input: 100, cacheRead: 20, cacheWrite: 0, output: 15 };
const TODAY = { tokens: 135, limit: 1_000_000 };

function streamResponse(chunks: readonly Uint8Array[], status = 200): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  return new Response(body, { status, headers: { "content-type": "application/x-ndjson; charset=utf-8" } });
}

async function collect<T>(frames: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const frame of frames) out.push(frame);
  return out;
}

describe("createLiveApi", () => {
  it("posts JSON with x-prg-token and AbortSignal to the local model routes", async () => {
    const doneFrame: AskFrame = { type: "done", end: "complete", model: "claude-opus-5-6", usage: USAGE, today: TODAY };
    const guideDone: GuideFrame = { type: "done", cached: true, model: null, usage: null, today: { tokens: 135, limit: null } };
    const encoder = new TextEncoder();
    const fetcher = vi.fn<typeof fetch>(async (url) => {
      const payload = url === "/api/model/ask" ? doneFrame : guideDone;
      return streamResponse([encoder.encode(`${JSON.stringify(payload)}\n`)]);
    });

    const api = createLiveApi("secret-token", fetcher);
    const controller = new AbortController();

    expect(await collect(api.ask(ASK_REQUEST, controller.signal))).toEqual([doneFrame]);
    expect(await collect(api.guide(GUIDE_REQUEST, controller.signal))).toEqual([guideDone]);

    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/api/model/ask", "/api/model/guide"]);
    const [askCall, guideCall] = fetcher.mock.calls;
    expect(askCall?.[1]?.method).toBe("POST");
    expect(askCall?.[1]?.signal).toBe(controller.signal);
    expect(new Headers(askCall?.[1]?.headers).get("x-prg-token")).toBe("secret-token");
    expect(new Headers(askCall?.[1]?.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(String(askCall?.[1]?.body))).toEqual(ASK_REQUEST);
    expect(JSON.parse(String(guideCall?.[1]?.body))).toEqual(GUIDE_REQUEST);
  });

  it("reads NDJSON across arbitrary chunking including splits inside UTF-8 characters", async () => {
    const sent: AskFrame = {
      type: "sent",
      thread: "aaaaaaaaaaaaaaaaaaaaaa",
      turn: 1,
      scope: "hunk",
      hunks: 1,
      listedOnly: 2,
      chars: 300,
      model: "claude-opus-5-6",
      effort: "low",
    };
    const textA: AskFrame = { type: "text", text: "ttl — 30s and café 🧪" };
    const cite: AskFrame = {
      type: "cite",
      cite: { pr: 7, path: "src/session.ts", side: "new", line: 12, text: "+const ttl = 30;" },
    };
    const done: AskFrame = { type: "done", end: "complete", model: "claude-opus-5-6", usage: USAGE, today: TODAY };

    const raw = new TextEncoder().encode(
      `${JSON.stringify(sent)}\r\n\n${JSON.stringify(textA)}\n${JSON.stringify(cite)}\n${JSON.stringify(done)}\n`,
    );
    const byteByByte: Uint8Array[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      byteByByte.push(raw.slice(i, i + 1));
    }

    const fetcher = vi.fn<typeof fetch>(async () => streamResponse(byteByByte));
    const api = createLiveApi("t", fetcher);
    const received = await collect(api.ask(ASK_REQUEST, new AbortController().signal));
    expect(received).toEqual([sent, textA, cite, done]);
  });

  it("turns an HTTP error with code and error into the same error frame shape", async () => {
    const body = {
      code: "rate_limited",
      error: "The Claude API limits the rate of requests now. Try again later.",
      retryAfterSeconds: 42,
    };
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify(body), { status: 429, headers: { "content-type": "application/json" } }),
    );
    const api = createLiveApi("t", fetcher);
    const frames = await collect(api.ask(ASK_REQUEST, new AbortController().signal));
    expect(frames).toEqual([{ type: "error", usage: null, ...body }]);
  });

  it("preserves problem lists on HTTP errors and handles plain error bodies", async () => {
    const checkFailed = {
      code: "check_failed",
      error: "The guide did not pass the check. Nothing was stored.",
      problems: ["stop 1: missing hunk h2"],
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify(checkFailed), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Missing or wrong token" }), { status: 401 }))
      .mockResolvedValueOnce(new Response("bad gateway", { status: 502 }));

    const api = createLiveApi("t", fetcher);
    const signal = new AbortController().signal;
    expect(await collect(api.guide(GUIDE_REQUEST, signal))).toEqual([
      { type: "error", usage: null, ...checkFailed },
    ]);
    expect(await collect(api.guide(GUIDE_REQUEST, signal))).toEqual([
      { type: "error", usage: null, code: "api_error", error: "Missing or wrong token" },
    ]);
    expect(await collect(api.guide(GUIDE_REQUEST, signal))).toEqual([
      { type: "error", usage: null, code: "api_error", error: "Request failed (502)" },
    ]);
  });

  it("ends a guide stream with the frame that says it was stopped", async () => {
    const frames: readonly GuideFrame[] = [{ type: "progress", phase: "waiting", chars: 0 }, { type: "stopped" }];
    const lines = frames.map((frame) => `${JSON.stringify(frame)}\n`).join("");
    const api = createLiveApi("t", async () => streamResponse([new TextEncoder().encode(lines)]));
    expect(await collect(api.guide(GUIDE_REQUEST, new AbortController().signal))).toEqual(frames);
  });

  it("keeps the tokens of the day on an error, and refuses them in a wrong shape", () => {
    const error = { type: "error", usage: USAGE, code: "check_failed", error: "No." };
    expect(parseGuideFrame({ ...error, today: TODAY })).toEqual({ ...error, today: TODAY });
    expect(parseGuideFrame(error)).toEqual(error);
    expect(parseGuideFrame({ ...error, today: { tokens: "135" } })).toBeNull();
  });

  it("asks prg to stop the guide of a unit, also while the page closes", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response("{}", { status: 200 }));
    await createLiveApi("secret-token", fetcher).stopGuide("octo/widgets#7");
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe("/api/model/guide/stop");
    expect(init?.method).toBe("POST");
    expect(init?.keepalive).toBe(true);
    expect(new Headers(init?.headers).get("x-prg-token")).toBe("secret-token");
    expect(JSON.parse(String(init?.body))).toEqual({ ref: "octo/widgets#7" });
  });

  it("rejects frames with invalid shapes", async () => {
    const encoder = new TextEncoder();
    const badFrames = [
      '{"type":"sent","hunks":"not-a-number"}\n',
      '{"type":"progress","phase":"invented","chars":10}\n',
      '{"type":"text","text":123}\n',
      '{"type":"unknown"}\n',
      "not json\n",
    ];

    for (const line of badFrames) {
      const fetcher = vi.fn<typeof fetch>(async () => streamResponse([encoder.encode(line)]));
      const api = createLiveApi("t", fetcher);
      const frames = await collect(api.ask(ASK_REQUEST, new AbortController().signal));
      expect(frames).toHaveLength(1);
      expect(frames[0]?.type).toBe("error");
      if (frames[0]?.type === "error") {
        expect(frames[0].code).toBe("api_error");
      }
    }
  });

  it("reports an ended connection when a stream finishes without done or error", async () => {
    const encoder = new TextEncoder();
    const textFrame: AskFrame = { type: "text", text: "Partial" };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(streamResponse([encoder.encode(`${JSON.stringify(textFrame)}\n`)]))
      .mockResolvedValueOnce(streamResponse([]))
      .mockResolvedValueOnce(streamResponse([encoder.encode('{"type":"text","text":"cut')]))
      .mockRejectedValueOnce(new TypeError("network down"));

    const api = createLiveApi("t", fetcher);
    const signal = new AbortController().signal;

    const afterText = await collect(api.ask(ASK_REQUEST, signal));
    expect(afterText).toEqual([textFrame, { type: "error", usage: null, code: "network", error: STREAM_ENDED }]);

    const empty = await collect(api.ask(ASK_REQUEST, signal));
    expect(empty).toEqual([{ type: "error", usage: null, code: "network", error: STREAM_ENDED }]);

    const truncated = await collect(api.ask(ASK_REQUEST, signal));
    expect(truncated).toEqual([{ type: "error", usage: null, code: "network", error: STREAM_ENDED }]);

    const rejected = await collect(api.ask(ASK_REQUEST, signal));
    expect(rejected).toEqual([{ type: "error", usage: null, code: "network", error: STREAM_ENDED }]);
  });

  it("stops cleanly without an error frame when aborted mid-stream", async () => {
    const encoder = new TextEncoder();
    const textFrame: AskFrame = { type: "text", text: "Halfway" };
    const fetcher = vi.fn<typeof fetch>(async () => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(`${JSON.stringify(textFrame)}\n`));
        },
      });
      return new Response(body, { status: 200 });
    });

    const api = createLiveApi("t", fetcher);
    const controller = new AbortController();
    const received: AskFrame[] = [];
    for await (const frame of api.ask(ASK_REQUEST, controller.signal)) {
      received.push(frame);
      controller.abort();
    }
    expect(received).toEqual([textFrame]);
  });

  it("checks and keeps optional host on ask and guide sent frames", () => {
    const askBase = {
      type: "sent",
      thread: "aaaaaaaaaaaaaaaaaaaaaa",
      turn: 1,
      scope: "hunk",
      hunks: 1,
      listedOnly: 2,
      chars: 300,
      model: "claude-opus-5-6",
      effort: "low",
    };
    const guideBase = {
      type: "sent",
      hunks: 3,
      chars: 400,
      model: "claude-opus-5-6",
      effort: "medium",
    };

    expect(parseAskFrame(askBase)).toEqual(askBase);
    expect(parseAskFrame({ ...askBase, host: "proxy.example.test" })).toEqual({
      ...askBase,
      host: "proxy.example.test",
    });
    expect(parseAskFrame({ ...askBase, host: 123 })).toBeNull();
    expect(parseAskFrame({ ...askBase, host: "" })).toBeNull();
    expect(parseAskFrame({ ...askBase, host: null })).toBeNull();

    expect(parseGuideFrame(guideBase)).toEqual(guideBase);
    expect(parseGuideFrame({ ...guideBase, host: "127.0.0.1:8080" })).toEqual({
      ...guideBase,
      host: "127.0.0.1:8080",
    });
    expect(parseGuideFrame({ ...guideBase, host: 42 })).toBeNull();
    expect(parseGuideFrame({ ...guideBase, host: "" })).toBeNull();
    expect(parseGuideFrame({ ...guideBase, host: null })).toBeNull();
  });
});
