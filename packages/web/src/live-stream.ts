import {
  ACCESSES,
  EFFORTS,
  GUIDE_PHASES,
  MODEL_ERRORS,
  PROVIDERS,
  type AskFrame,
  type AskRequest,
  type AskScope,
  type CiteView,
  type DayUsage,
  type Effort,
  type ErrorFrame,
  type GuideFrame,
  type LiveGuideRequest,
  type ModelError,
  type ModelErrorCode,
  type TokenUsage,
  type WriterView,
} from "@prg/core";

export const STREAM_ENDED = "The connection to prg ended before the answer was complete.";
const BAD_FRAME = "prg sent a reply that this page could not read.";

const SCOPES: readonly AskScope[] = ["hunk", "file", "unit"];
const CITE_SIDES: readonly CiteView["side"][] = ["old", "new"];
const ASK_ENDS: readonly ("complete" | "cut_off")[] = ["complete", "cut_off"];
const LAST_FRAMES = new Set(["done", "error", "stopped"]);

export interface LiveApi {
  ask(request: AskRequest, signal: AbortSignal): AsyncIterable<AskFrame>;
  guide(request: LiveGuideRequest, signal: AbortSignal): AsyncIterable<GuideFrame>;
  stopGuide(ref: string): Promise<void>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function pick<const T extends string>(allowed: readonly T[], value: unknown): T | null {
  return allowed.find((each) => each === value) ?? null;
}

function parseEffort(value: unknown): Effort | null {
  return pick(EFFORTS, value);
}

function parseScope(value: unknown): AskScope | null {
  return pick(SCOPES, value);
}

function parseErrorCode(value: unknown): ModelErrorCode | null {
  return pick(MODEL_ERRORS, value);
}

function parseTokenUsage(value: unknown): TokenUsage | null {
  if (!isRecord(value)) return null;
  const { input, cacheRead, cacheWrite, output } = value;
  if (!isNonNegNumber(input) || !isNonNegNumber(cacheRead) || !isNonNegNumber(cacheWrite)) return null;
  if (output !== null && !isNonNegNumber(output)) return null;
  return { input, cacheRead, cacheWrite, output };
}

function parseDayUsage(value: unknown): DayUsage | null {
  if (!isRecord(value)) return null;
  const { tokens, limit } = value;
  if (!isNonNegNumber(tokens) || (limit !== null && !isNonNegNumber(limit))) return null;
  return { tokens, limit };
}

function parseCiteView(value: unknown): CiteView | null {
  if (!isRecord(value)) return null;
  const { pr, path, side, line, lastLine, text } = value;
  const parsedSide = pick(CITE_SIDES, side);
  if (
    !isNonNegNumber(pr) ||
    typeof path !== "string" ||
    parsedSide === null ||
    !isNonNegNumber(line) ||
    (lastLine !== undefined && !isNonNegNumber(lastLine)) ||
    typeof text !== "string"
  ) {
    return null;
  }
  return { pr, path, side: parsedSide, line, ...(lastLine !== undefined && { lastLine }), text };
}

function parseModelError(value: Record<string, unknown>): ModelError | null {
  const code = parseErrorCode(value.code);
  if (code === null || typeof value.error !== "string") return null;
  const { retryAfterSeconds, problems } = value;
  if (retryAfterSeconds !== undefined && !isNonNegNumber(retryAfterSeconds)) return null;
  if (problems !== undefined && !isStringArray(problems)) return null;
  return {
    code,
    error: value.error,
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    ...(problems === undefined ? {} : { problems }),
  };
}

function parseErrorFrame(value: Record<string, unknown>): ErrorFrame | null {
  if (value.type !== "error") return null;
  const usage = value.usage === null ? null : parseTokenUsage(value.usage);
  if (value.usage !== null && usage === null) return null;
  const error = parseModelError(value);
  if (!error) return null;
  if (value.today === undefined) return { type: "error", usage, ...error };
  const today = parseDayUsage(value.today);
  return today && { type: "error", usage, today, ...error };
}

export function parseAskFrame(value: unknown): AskFrame | null {
  if (!isRecord(value) || typeof value.type !== "string") return null;
  switch (value.type) {
    case "sent": {
      const scope = parseScope(value.scope);
      const effort = parseEffort(value.effort);
      if (
        typeof value.thread !== "string" ||
        !isNonNegNumber(value.turn) ||
        scope === null ||
        !isNonNegNumber(value.hunks) ||
        !isNonNegNumber(value.listedOnly) ||
        !isNonNegNumber(value.chars) ||
        typeof value.model !== "string" ||
        effort === null ||
        (value.host !== undefined && (typeof value.host !== "string" || value.host === ""))
      ) {
        return null;
      }
      return {
        type: "sent",
        thread: value.thread,
        turn: value.turn,
        scope,
        hunks: value.hunks,
        listedOnly: value.listedOnly,
        chars: value.chars,
        model: value.model,
        effort,
        ...(value.host === undefined ? {} : { host: value.host }),
      };
    }
    case "hint":
      return { type: "hint" };
    case "text":
      return typeof value.text === "string" ? { type: "text", text: value.text } : null;
    case "cite": {
      const cite = parseCiteView(value.cite);
      return cite ? { type: "cite", cite } : null;
    }
    case "bad_cite":
      return typeof value.raw === "string" ? { type: "bad_cite", raw: value.raw } : null;
    case "removed":
      return typeof value.reason === "string" ? { type: "removed", reason: value.reason } : null;
    case "done": {
      const end = pick(ASK_ENDS, value.end);
      const usage = parseTokenUsage(value.usage);
      const today = parseDayUsage(value.today);
      if (end === null || typeof value.model !== "string" || !usage || !today) return null;
      return { type: "done", end, model: value.model, usage, today };
    }
    case "error":
      return parseErrorFrame(value);
    default:
      return null;
  }
}

function parseWriterView(value: unknown): WriterView | null {
  if (!isRecord(value) || !isRecord(value.choice)) return null;
  const { name, paidBy, chosen, choice } = value;
  const provider = pick(PROVIDERS, choice.provider);
  const access = pick(ACCESSES, choice.access);
  const { model } = choice;
  if (provider === null || access === null || (model !== null && typeof model !== "string")) return null;
  if (typeof name !== "string" || typeof paidBy !== "string" || typeof chosen !== "boolean") return null;
  return { choice: { provider, access, model }, name, paidBy, chosen };
}

export function parseGuideFrame(value: unknown): GuideFrame | null {
  if (!isRecord(value) || typeof value.type !== "string") return null;
  switch (value.type) {
    case "joined": {
      const writer = parseWriterView(value.writer);
      const effort = parseEffort(value.effort);
      const { model, host } = value;
      if (writer === null || effort === null || typeof model !== "string" || typeof host !== "string") return null;
      return { type: "joined", writer, model, effort, host };
    }
    case "sent": {
      const effort = parseEffort(value.effort);
      if (
        !isNonNegNumber(value.hunks) ||
        !isNonNegNumber(value.chars) ||
        typeof value.model !== "string" ||
        effort === null ||
        (value.host !== undefined && (typeof value.host !== "string" || value.host === ""))
      ) {
        return null;
      }
      return {
        type: "sent",
        hunks: value.hunks,
        chars: value.chars,
        model: value.model,
        effort,
        ...(value.host === undefined ? {} : { host: value.host }),
      };
    }
    case "progress": {
      const phase = pick(GUIDE_PHASES, value.phase);
      if (phase === null || !isNonNegNumber(value.chars)) return null;
      return { type: "progress", phase, chars: value.chars };
    }
    case "done": {
      if (typeof value.cached !== "boolean") return null;
      if (value.model !== null && typeof value.model !== "string") return null;
      const usage = value.usage === null ? null : parseTokenUsage(value.usage);
      if (value.usage !== null && usage === null) return null;
      const today = parseDayUsage(value.today);
      if (!today) return null;
      return { type: "done", cached: value.cached, model: value.model, usage, today };
    }
    case "stopped":
      return { type: "stopped" };
    case "error":
      return parseErrorFrame(value);
    default:
      return null;
  }
}

function endedError(): ErrorFrame {
  return { type: "error", usage: null, code: "network", error: STREAM_ENDED };
}

function badFrameError(): ErrorFrame {
  return { type: "error", usage: null, code: "api_error", error: BAD_FRAME };
}

async function httpError(response: Response): Promise<ErrorFrame> {
  const body: unknown = await response.json().catch(() => null);
  if (isRecord(body)) {
    const parsed = parseModelError(body);
    if (parsed) return { type: "error", usage: null, ...parsed };
    if (typeof body.error === "string") {
      return { type: "error", usage: null, code: "api_error", error: body.error };
    }
  }
  return { type: "error", usage: null, code: "api_error", error: `Request failed (${response.status})` };
}

function decodeLine<Frame>(line: string, parse: (value: unknown) => Frame | null): Frame | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  return parse(value);
}

function headersOf(token: string) {
  return { "x-prg-token": token, "content-type": "application/json" };
}

async function* streamFrames<Frame extends { readonly type: string }>(
  path: "/api/model/ask" | "/api/model/guide",
  token: string,
  payload: unknown,
  signal: AbortSignal,
  parse: (value: unknown) => Frame | null,
  fetcher: typeof fetch,
): AsyncGenerator<Frame | ErrorFrame> {
  if (signal.aborted) return;
  let response: Response;
  try {
    response = await fetcher(path, {
      method: "POST",
      headers: headersOf(token),
      body: JSON.stringify(payload),
      signal,
    });
  } catch {
    if (signal.aborted) return;
    yield endedError();
    return;
  }

  if (signal.aborted) return;
  if (!response.ok) {
    yield await httpError(response);
    return;
  }
  if (response.body === null) {
    yield endedError();
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const onAbort = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", onAbort, { once: true });

  let buffer = "";
  let lastType = "";
  try {
    while (true) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch {
        if (signal.aborted) return;
        yield endedError();
        return;
      }
      if (signal.aborted) return;
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline).replace(/\r$/, "");
        buffer = buffer.slice(newline + 1);
        if (line !== "") {
          const frame = decodeLine(line, parse);
          if (frame === null) {
            yield badFrameError();
            return;
          }
          lastType = frame.type;
          yield frame;
        }
        newline = buffer.indexOf("\n");
      }
    }

    buffer += decoder.decode();
    const trailing = buffer.replace(/\r$/, "");
    if (trailing !== "") {
      const frame = decodeLine(trailing, parse);
      if (frame === null) {
        yield endedError();
        return;
      }
      lastType = frame.type;
      yield frame;
    }

    if (!signal.aborted && !LAST_FRAMES.has(lastType)) {
      yield endedError();
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
    void reader.cancel().catch(() => {});
  }
}

export function createLiveApi(token: string, fetcher: typeof fetch = fetch): LiveApi {
  return {
    ask: (request, signal) => streamFrames("/api/model/ask", token, request, signal, parseAskFrame, fetcher),
    guide: (request, signal) => streamFrames("/api/model/guide", token, request, signal, parseGuideFrame, fetcher),
    async stopGuide(ref) {
      const response = await fetcher("/api/model/guide/stop", {
        method: "POST",
        headers: headersOf(token),
        body: JSON.stringify({ ref }),
        keepalive: true,
      });
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
    },
  };
}
