import Anthropic, { APIConnectionError, APIError } from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { earlierAnswerText, type Effort, type ModelErrorCode, type PrRef, type TokenUsage } from "@prg/core";
import type { z } from "zod";
import { UserError } from "./errors.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { liveRouteFor, LiveRouteOff, liveSettings, type Settings } from "./settings.js";
import type { Writer } from "./writer.js";

type Message = Anthropic.Beta.BetaMessage;
type MessageParam = Anthropic.Beta.BetaMessageParam;
type ContentBlock = Anthropic.Beta.BetaContentBlock;
type ReplayBlock = Exclude<ContentBlock, { type: "mcp_tool_listing" }>;

const CLIENT_OPTIONS = { maxRetries: 0, logLevel: "off", openTelemetry: false } as const;
const API_HOST = "api.anthropic.com";
const THIS_MACHINE = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/;
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const CREDENTIAL_HEADERS: ReadonlySet<string> = new Set(["authorization", "x-api-key"]);
const OTHER_CREDENTIAL =
  "ANTHROPIC_CUSTOM_HEADERS holds a key or a sign-in of its own. prg cannot tell who pays for such a call. Remove that header, then start prg again.";
const MAY_BE_BILLED: ReadonlySet<ModelErrorCode> = new Set(["network", "api_error"]);
const NEVER_CONNECTED: ReadonlySet<unknown> = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
]);
const THINKING: ReadonlySet<string> = new Set(["thinking", "redacted_thinking", "connector_text"]);

const CODE_BY_TYPE: ReadonlyMap<string | null, ModelErrorCode> = new Map([
  ["invalid_request_error", "request_refused"],
  ["request_too_large", "request_refused"],
  ["authentication_error", "key_refused"],
  ["permission_error", "key_refused"],
  ["billing_error", "spend_cap"],
  ["not_found_error", "model_unknown"],
  ["rate_limit_error", "rate_limited"],
  ["overloaded_error", "overloaded"],
]);

const CODE_BY_STATUS: ReadonlyMap<number | undefined, ModelErrorCode> = new Map([
  [400, "request_refused"],
  [401, "key_refused"],
  [402, "spend_cap"],
  [403, "key_refused"],
  [404, "model_unknown"],
  [413, "request_refused"],
  [429, "rate_limited"],
  [529, "overloaded"],
]);

class Source {
  readonly #text: string;

  constructor(
    readonly ref: PrRef,
    readonly writer: Writer,
    text: string,
  ) {
    this.#text = text;
  }

  get text(): string {
    return this.#text;
  }
}
export type LiveSource = Source;

class Replay {
  readonly #ref: PrRef;
  readonly #blocks: ReplayBlock[];

  constructor(ref: PrRef, blocks: ReplayBlock[]) {
    this.#ref = ref;
    this.#blocks = blocks;
  }

  get ref(): PrRef {
    return this.#ref;
  }

  get blocks(): ReplayBlock[] {
    return this.#blocks;
  }
}
export type ModelReplay = Replay;

export function textReplay(ref: PrRef, text: string): ModelReplay {
  return new Replay(ref, [{ type: "text", text, citations: null }]);
}

export function replayText({ blocks }: ModelReplay): string {
  return blocks.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
}

export function promptOf({ source, turns }: ModelRequest): string {
  const said = turns.map((turn) => (turn.role === "user" ? turn.text : earlierAnswerText(replayText(turn.replay))));
  return [source.text, ...said].join("\n").replaceAll("@", "\\u0040");
}

export type ModelTurn =
  | { readonly role: "user"; readonly text: string }
  | { readonly role: "assistant"; readonly replay: ModelReplay };

export type ModelStop = "end_turn" | "max_tokens" | "refusal" | "schema_failed" | "other";

export type ModelEvent =
  | { readonly type: "start"; readonly usage: TokenUsage; readonly host: string | null }
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "restart" }
  | {
      readonly type: "end";
      readonly stop: ModelStop;
      readonly model: string;
      readonly text: string;
      readonly usage: TokenUsage;
      readonly replay: ModelReplay;
    };

export interface ModelRequest {
  readonly kind: "ask" | "guide";
  readonly system: string;
  readonly source: LiveSource;
  readonly turns: readonly ModelTurn[];
  readonly effort: Effort;
  readonly maxTokens: number;
  readonly json: z.ZodType | null;
}

export interface ModelClient {
  call(request: ModelRequest, signal: AbortSignal): AsyncIterable<ModelEvent>;
}

export function liveSource(
  settings: Settings,
  ref: PrRef,
  text: string,
  configDir: string,
  writer: Writer,
): LiveSource {
  if (liveRouteFor(settings, ref) === null) throw new LiveRouteOff(configDir, ref);
  return new Source(ref, writer, text);
}

function textBlock(text: string) {
  return { type: "text" as const, text };
}

function messagesOf({ source, turns }: ModelRequest): MessageParam[] {
  const [first] = turns;
  const asked = first?.role === "user" ? [textBlock(first.text)] : [];
  return [
    { role: "user", content: [textBlock(source.text), ...asked] },
    ...turns.slice(asked.length).map(
      (turn): MessageParam =>
        turn.role === "user"
          ? { role: "user", content: [textBlock(turn.text)] }
          : { role: "assistant", content: turn.replay.blocks },
    ),
  ];
}

function formatOf(json: z.ZodType | null) {
  if (json === null) return {};
  const { type, schema } = betaZodOutputFormat(json);
  return { format: { type, schema } };
}

function usageOf({ usage }: Message): TokenUsage {
  const attempts = usage.iterations?.length ? usage.iterations : [usage];
  const sum = (count: (attempt: (typeof attempts)[number]) => number | null | undefined) =>
    attempts.reduce((total, attempt) => total + (count(attempt) ?? 0), 0);
  return {
    input: sum((attempt) => attempt.input_tokens),
    cacheRead: sum((attempt) => attempt.cache_read_input_tokens),
    cacheWrite: sum((attempt) => attempt.cache_creation_input_tokens),
    output: sum((attempt) => attempt.output_tokens),
  };
}

function replayBlocks(content: readonly ContentBlock[]): ReplayBlock[] {
  const fallback = content.findLastIndex((block) => block.type === "fallback");
  return content.filter(
    (block, index): block is ReplayBlock =>
      block.type !== "mcp_tool_listing" && (index > fallback || !THINKING.has(block.type)),
  );
}

function stopOf(reason: Message["stop_reason"]): ModelStop {
  switch (reason) {
    case "end_turn":
    case "max_tokens":
    case "refusal":
      return reason;
    case "model_context_window_exceeded":
      return "max_tokens";
    case "schema_enforcement_failed":
      return "schema_failed";
    default:
      return "other";
  }
}

function endOf(message: Message, { source, json }: ModelRequest): ModelEvent {
  const texts = message.content.flatMap((block) => (block.type === "text" ? [block.text] : []));
  return {
    type: "end",
    stop: stopOf(message.stop_reason),
    model: message.model,
    text: json !== null ? (texts.at(-1) ?? "") : texts.join(""),
    usage: usageOf(message),
    replay: new Replay(source.ref, replayBlocks(message.content)),
  };
}

function failureOf(error: unknown, answered: boolean): ModelFailure {
  if (error instanceof APIConnectionError) return new ModelFailure("network");
  if (!(error instanceof APIError)) return new ModelFailure(answered ? "network" : "no_key");
  if (error.errorCode === "enforced_spend_limit_reached") return new ModelFailure("spend_cap");
  const code = CODE_BY_TYPE.get(error.type) ?? CODE_BY_STATUS.get(error.status) ?? "api_error";
  const wait = error.headers?.get("retry-after") ?? "";
  return new ModelFailure(code, code === "rate_limited" && /^\d{1,6}$/.test(wait) ? Number(wait) : undefined);
}

function hostOf(baseUrl: string): string | null {
  const host = URL.canParse(baseUrl) ? new URL(baseUrl).host : API_HOST;
  return host === API_HOST ? null : host;
}

function isSafe({ protocol, hostname }: URL): boolean {
  return protocol === "https:" || THIS_MACHINE.test(hostname);
}

function neverConnected(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : null;
  return cause instanceof Error && "code" in cause && NEVER_CONNECTED.has(cause.code);
}

function guardedFetch(refuse: (host: string) => void, reached: (server: boolean) => void): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!isSafe(url)) {
      refuse(url.host);
      throw new Error("refused");
    }
    const isCall = url.pathname.endsWith("/v1/messages");
    if (isCall) reached(true);
    try {
      return await fetch(input, { ...init, redirect: "error" });
    } catch (error) {
      if (isCall && neverConnected(error)) reached(false);
      throw error;
    }
  };
}

function insecureHost(host: string): UserError {
  return new UserError(
    `prg sends nothing to ${host}, because the base URL of the Claude API is not https. Check ANTHROPIC_BASE_URL and your Anthropic profile.`,
  );
}

function claudeClient(send: typeof fetch): Anthropic {
  const options = { ...CLIENT_OPTIONS, fetch: send };
  const key = process.env["ANTHROPIC_API_KEY"]?.trim();
  return key ? new Anthropic({ ...options, apiKey: key, authToken: null }) : new Anthropic(options);
}

export type KeyPayer = "ANTHROPIC_API_KEY" | "ANTHROPIC_AUTH_TOKEN" | "ANTHROPIC_FEDERATION_RULE_ID" | "profile";

export interface KeyAccess {
  readonly payer: KeyPayer | null;
  readonly host: string | null;
  readonly problem: string | null;
  readonly usable: boolean;
}

function isFederated(): boolean {
  const {
    ANTHROPIC_PROFILE: profile,
    ANTHROPIC_FEDERATION_RULE_ID: rule,
    ANTHROPIC_ORGANIZATION_ID: organization,
    ANTHROPIC_IDENTITY_TOKEN_FILE: file,
    ANTHROPIC_IDENTITY_TOKEN: token,
  } = process.env;
  return !profile?.trim() && Boolean(rule?.trim() && organization?.trim() && (file?.trim() || token?.trim()));
}

function hasOtherCredential(): boolean {
  const lines = (process.env["ANTHROPIC_CUSTOM_HEADERS"] ?? "").split("\n");
  return lines.some((line) => {
    const [name = "", ...value] = line.split(":");
    return value.length > 0 && CREDENTIAL_HEADERS.has(name.trim().toLowerCase());
  });
}

function payerOf({ apiKey, authToken, credentials }: Anthropic): KeyPayer | null {
  if (apiKey !== null) return "ANTHROPIC_API_KEY";
  if (authToken !== null) return "ANTHROPIC_AUTH_TOKEN";
  if (credentials === null) return null;
  return isFederated() ? "ANTHROPIC_FEDERATION_RULE_ID" : "profile";
}

export async function keyAccess(): Promise<KeyAccess> {
  const client = claudeClient(() => Promise.reject(new Error("no request")));
  const usable = await client.buildRequest({ method: "post", path: "/v1/messages" }).then(
    () => true,
    (error: unknown) => error instanceof APIConnectionError,
  );
  const { baseURL } = client;
  const url = URL.canParse(baseURL) ? new URL(baseURL) : null;
  const insecure = url === null || isSafe(url) ? null : insecureHost(url.host).message;
  const payer = payerOf(client);
  return {
    payer,
    host: hostOf(baseURL),
    problem: hasOtherCredential() ? OTHER_CREDENTIAL : insecure,
    usable: usable && payer !== null,
  };
}

export async function modelHost(): Promise<string | null> {
  return (await keyAccess()).host;
}

export function createModelClient(
  configDir: string,
  onUsage: (usage: TokenUsage) => void = () => undefined,
): ModelClient {
  async function* call(request: ModelRequest, signal: AbortSignal): AsyncGenerator<ModelEvent> {
    if (signal.aborted) return;
    const { model } = await liveSettings(configDir, request.source.ref);
    const { problem, usable } = await keyAccess();
    if (problem !== null) throw new ModelRefusal("writer_not_ready", problem);
    if (!usable) throw new ModelFailure("no_key");
    const body: Parameters<Anthropic["beta"]["messages"]["stream"]>[0] = {
      model: request.source.writer.model,
      max_tokens: request.maxTokens,
      system: request.system,
      messages: messagesOf(request),
      cache_control: { type: "ephemeral" },
      output_config: { effort: request.effort, ...formatOf(request.json) },
      betas: [FALLBACK_BETA],
      ...(model.fallback === "default" ? { fallbacks: "default" } : {}),
    };
    let answered = false;
    let sent = false;
    const insecure: string[] = [];
    try {
      signal.throwIfAborted();
      const client = claudeClient(
        guardedFetch(
          (host) => insecure.push(host),
          (server) => {
            sent = server;
          },
        ),
      );
      const stream = client.beta.messages.stream(body, { signal });
      stream.on("connect", () => {
        answered = true;
      });
      stream.on("streamEvent", (event, message) => {
        if (event.type === "message_start") onUsage({ ...usageOf(message), output: null });
        else if (event.type === "message_delta") onUsage(usageOf(message));
      });
      let unfinished = false;
      for await (const event of stream) {
        if (signal.aborted) return;
        if (event.type === "message_start") {
          yield { type: "start", usage: { ...usageOf(event.message), output: null }, host: hostOf(client.baseURL) };
        } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          unfinished = true;
          yield { type: "text", text: event.delta.text };
        } else if (event.type === "content_block_stop" && !event.incomplete) {
          unfinished = false;
        } else if (event.type === "content_block_start" && event.content_block.type === "fallback" && unfinished) {
          unfinished = false;
          yield { type: "restart" };
        } else if (event.type === "message_stop") {
          break;
        }
      }
      if (signal.aborted) return;
      yield endOf(stream.receivedMessages.at(-1) ?? (await stream.finalMessage()), request);
    } catch (error) {
      if (signal.aborted && sent) return;
      if (signal.aborted) throw new ModelFailure("writer_not_ready");
      const [host] = insecure;
      if (host !== undefined) throw insecureHost(host);
      const failure = failureOf(error, answered);
      const { code, retryAfterSeconds } = failure;
      throw sent && MAY_BE_BILLED.has(code) ? new ModelFailure(code, retryAfterSeconds, undefined, true) : failure;
    }
  }
  return { call };
}
