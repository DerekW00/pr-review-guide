import { spawn, type ChildProcess } from "node:child_process";
import { rmSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { addUsage, earlierAnswerText, tokenTotal, type ModelErrorCode, type TokenUsage } from "@prg/core";
import { z } from "zod";
import { isMissingFile } from "./errors.js";
import {
  replayText,
  textReplay,
  type ModelClient,
  type ModelEvent,
  type ModelRequest,
  type ModelStop,
} from "./model-client.js";
import { ModelRefusal } from "./model-failure.js";
import { liveSettings } from "./settings.js";

export const CLI_HOST = "your own Claude Code";
const COMMAND = "claude";
const KILL_AFTER_MS = 2000;
const LET_GO_AFTER_MS = 500;
const ENDINGS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

type Refused = readonly [code: ModelErrorCode, message: string];

const NOT_FOUND: Refused = [
  "no_key",
  "prg found no claude command. Install Claude Code, or start prg where claude is on the PATH.",
];
const FAILED: Refused = [
  "api_error",
  "Claude Code ended with an error. Run claude in a terminal to see if it works there.",
];
const NOT_SIGNED_IN: Refused = [
  "no_key",
  "Claude Code is not signed in, or its account may not use it. Run claude in a terminal and use /login.",
];
const TOO_BUSY: Refused = ["overloaded", "The service behind Claude Code is overloaded. Try again later."];

const REFUSED: ReadonlyMap<string, Refused> = new Map([
  ["authentication_failed", NOT_SIGNED_IN],
  ["oauth_org_not_allowed", NOT_SIGNED_IN],
  ["billing_error", ["spend_cap", "The account of Claude Code has a billing problem."]],
  ["rate_limit", ["rate_limited", "Your Claude Code has reached its usage limit. Try again later."]],
  ["overloaded", TOO_BUSY],
  ["server_error", TOO_BUSY],
  ["invalid_request", ["request_refused", "The service behind Claude Code refused the request."]],
  ["model_not_found", ["model_unknown", 'Claude Code cannot use this model. Check "model.id" in the settings file.']],
]);

const count = z.int().min(0).nullish();
const Usage = z.object({
  input_tokens: count,
  cache_read_input_tokens: count,
  cache_creation_input_tokens: count,
  output_tokens: count,
});

const StreamEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("message_start"), message: z.object({ model: z.string(), usage: Usage }) }),
  z.object({
    type: z.literal("content_block_delta"),
    delta: z.discriminatedUnion("type", [
      z.object({ type: z.literal("text_delta"), text: z.string() }),
      z.object({ type: z.literal("input_json_delta"), partial_json: z.string() }),
    ]),
  }),
  z.object({
    type: z.literal("message_delta"),
    delta: z.object({ stop_reason: z.string().nullish() }),
    usage: Usage,
  }),
]);

const CliLine = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stream_event"), event: StreamEvent }),
  z.object({ type: z.literal("assistant"), error: z.string() }),
  z.object({
    type: z.literal("result"),
    subtype: z.string(),
    is_error: z.boolean(),
    result: z.string().optional(),
    structured_output: z.unknown().optional(),
    usage: Usage,
  }),
]);
type CliLine = z.infer<typeof CliLine>;
type CliResult = Extract<CliLine, { type: "result" }>;

const NOTHING: TokenUsage = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };

function usageOf(usage: z.infer<typeof Usage>): TokenUsage {
  return {
    input: usage.input_tokens ?? 0,
    cacheRead: usage.cache_read_input_tokens ?? 0,
    cacheWrite: usage.cache_creation_input_tokens ?? 0,
    output: usage.output_tokens ?? 0,
  };
}

function argsOf({ system, effort, json }: ModelRequest, model: string): string[] {
  return [
    "--print",
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--no-session-persistence",
    "--safe-mode",
    "--strict-mcp-config",
    "--setting-sources",
    "user",
    "--tools",
    "",
    "--model",
    model,
    "--effort",
    effort,
    "--system-prompt",
    system,
    ...(json === null ? [] : ["--json-schema", JSON.stringify(z.toJSONSchema(json, { target: "draft-7" }))]),
  ];
}

function promptOf({ source, turns }: ModelRequest): string {
  const said = turns.map((turn) => (turn.role === "user" ? turn.text : earlierAnswerText(replayText(turn.replay))));
  return [source.text, ...said].join("\n").replaceAll("@", "\\u0040");
}

async function* linesOf(output: Readable): AsyncGenerator<CliLine> {
  let rest = "";
  for await (const chunk of output.setEncoding("utf8")) {
    const lines = `${rest}${String(chunk)}`.split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) {
      const read = CliLine.safeParse(jsonOf(line));
      if (read.success) yield read.data;
    }
  }
}

function jsonOf(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function stopOf({ subtype, is_error }: CliResult, reason: string | null): ModelStop | null {
  if (subtype === "error_max_structured_output_retries") return "schema_failed";
  if (reason === "max_tokens" || reason === "refusal") return reason;
  if (reason === "model_context_window_exceeded") return "max_tokens";
  return is_error ? null : "end_turn";
}

function wholeText({ result = "", structured_output: object }: CliResult, json: boolean, streamed: string): string {
  if (json && object !== undefined) return JSON.stringify(object);
  return json || streamed === "" ? result : streamed;
}

async function* eventsOf(
  lines: AsyncIterable<CliLine>,
  request: ModelRequest,
  wantedModel: string,
  onUsage: (usage: TokenUsage) => void,
): AsyncGenerator<ModelEvent> {
  const json = request.json !== null;
  let model = wantedModel;
  let started = false;
  let earlier: TokenUsage | null = null;
  let ended: TokenUsage | null = null;
  let input: TokenUsage = NOTHING;
  let reason: string | null = null;
  let streamed = "";
  let error = "";
  for await (const line of lines) {
    if (line.type === "assistant") {
      error = line.error;
      continue;
    }
    if (line.type === "result") {
      const usage = usageOf(line.usage);
      if (tokenTotal(usage) > 0) onUsage(usage);
      const stop = stopOf(line, reason);
      if (stop === null) break;
      const text = wholeText(line, json, streamed);
      if (!started) yield { type: "start", usage: { ...usage, output: null }, host: CLI_HOST };
      if (streamed === "" && text !== "") yield { type: "text", text };
      yield { type: "end", stop, model, text, usage, replay: textReplay(request.source.ref, text) };
      return;
    }
    const { event } = line;
    if (event.type === "message_start") {
      model = event.message.model;
      input = usageOf(event.message.usage);
      earlier = ended;
      const usage = addUsage(earlier, { ...input, output: null });
      onUsage(usage);
      if (!started) yield { type: "start", usage, host: CLI_HOST };
      started = true;
      if (streamed !== "" && (json || reason === null)) {
        streamed = "";
        yield { type: "restart" };
      }
      reason = null;
    } else if (event.type === "message_delta") {
      reason = event.delta.stop_reason ?? reason;
      ended = addUsage(earlier, { ...input, output: event.usage.output_tokens ?? 0 });
      onUsage(ended);
    } else if (event.delta.type === (json ? "input_json_delta" : "text_delta")) {
      const text = event.delta.type === "text_delta" ? event.delta.text : event.delta.partial_json;
      if (text === "") continue;
      streamed += text;
      yield { type: "text", text };
    }
  }
  throw refusal(REFUSED.get(error) ?? FAILED);
}

function refusal([code, message]: Refused): ModelRefusal {
  return new ModelRefusal(code, message);
}

interface Running {
  readonly lines: AsyncIterable<CliLine>;
  notFound(): boolean;
  stop(): void;
  readonly closed: Promise<void>;
}

function signalGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

function endWithPrg(child: ChildProcess, cwd: string): () => void {
  const onExit = () => {
    signalGroup(child, "SIGKILL");
    rmSync(cwd, { recursive: true, force: true });
  };
  const onSignal = (signal: NodeJS.Signals) => {
    release();
    onExit();
    process.kill(process.pid, signal);
  };
  function release(): void {
    process.off("exit", onExit);
    for (const each of ENDINGS) process.off(each, onSignal);
  }
  process.once("exit", onExit);
  for (const each of ENDINGS) process.once(each, onSignal);
  return release;
}

function run(args: readonly string[], cwd: string, prompt: string): Running {
  const { ANTHROPIC_API_KEY: _, ...env } = process.env;
  const child = spawn(COMMAND, args, { cwd, env, detached: true, stdio: ["pipe", "pipe", "ignore"] });
  const release = endWithPrg(child, cwd);
  let missing = false;
  let open = true;
  child.on("error", (error) => {
    missing ||= isMissingFile(error);
  });
  child.stdin.on("error", () => undefined);
  child.stdin.end(prompt);
  const closed = new Promise<void>((resolve) => child.once("close", () => resolve())).then(() => {
    open = false;
    release();
  });
  return {
    lines: linesOf(child.stdout),
    notFound: () => missing,
    stop() {
      if (!open) return;
      signalGroup(child, "SIGTERM");
      const kill = setTimeout(() => signalGroup(child, "SIGKILL"), KILL_AFTER_MS);
      const letGo = setTimeout(() => child.stdout.destroy(), KILL_AFTER_MS + LET_GO_AFTER_MS);
      void closed.then(() => {
        clearTimeout(kill);
        clearTimeout(letGo);
      });
    },
    closed,
  };
}

export function createCliClient(configDir: string, onUsage: (usage: TokenUsage) => void = () => undefined): ModelClient {
  async function* call(request: ModelRequest, signal: AbortSignal): AsyncGenerator<ModelEvent> {
    if (signal.aborted) return;
    const cwd = await mkdtemp(join(tmpdir(), "prg-claude-"));
    let running: Running | null = null;
    const stop = () => running?.stop();
    try {
      const { model } = await liveSettings(configDir, request.source.ref, "cli");
      if (signal.aborted) return;
      running = run(argsOf(request, model.id), cwd, promptOf(request));
      signal.addEventListener("abort", stop, { once: true });
      for await (const event of eventsOf(running.lines, request, model.id, onUsage)) {
        if (signal.aborted) return;
        yield event;
      }
    } catch (error) {
      if (signal.aborted) return;
      throw running?.notFound() ? refusal(NOT_FOUND) : error;
    } finally {
      signal.removeEventListener("abort", stop);
      running?.stop();
      await running?.closed;
      await rm(cwd, { recursive: true, force: true });
    }
  }
  return { call };
}
