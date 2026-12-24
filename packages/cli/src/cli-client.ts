import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { addUsage, earlierAnswerText, tokenTotal, type ModelErrorCode, type TokenUsage } from "@prg/core";
import { z } from "zod";
import {
  replayText,
  textReplay,
  type ModelClient,
  type ModelEvent,
  type ModelRequest,
  type ModelStop,
} from "./model-client.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { liveSettings } from "./settings.js";
import {
  CALL_LIMIT_MS,
  createRun,
  jsonOf,
  type AddedVariables,
  type RunningChild,
  type WriterRun,
} from "./writer-run.js";

export const CLI_HOST = "your own Claude Code";
const COMMAND = "claude";
const CHECK_LIMIT_MS = 20_000;
const NO_USER_SETTINGS = ["--setting-sources", ""] as const;
const USE_KEY_ACCESS =
  'A key, a gateway, a cloud provider or an apiKeyHelper of Claude Code does not count here. For a key or a gateway, use the access "API key", which is the route "api" in the settings file.';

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
const NO_PLAN: Refused = [
  "writer_not_ready",
  `Claude Code has no plan sign-in on the machine where prg runs. Run claude there and use /login. ${USE_KEY_ACCESS}`,
];
const NOT_A_PLAN: Refused = [
  "writer_not_ready",
  `Claude Code on the machine where prg runs is not signed in with a plan. Run claude there and use /login. ${USE_KEY_ACCESS}`,
];
const NOT_CHECKED: Refused = [
  "writer_not_ready",
  "prg could not check the sign-in of Claude Code. Update Claude Code on the machine where prg runs, and run claude auth status there.",
];
const OTHER_PAYER: Refused = [
  "writer_not_ready",
  `prg stopped Claude Code, because it did not start with your plan sign-in. The provider may still count the call. ${USE_KEY_ACCESS}`,
];
const KEPT_TOOL: Refused = [
  "writer_not_ready",
  "prg stopped Claude Code, because it started with a tool or an MCP server. The provider may still count the call. Look at the managed settings of Claude Code on the machine where prg runs.",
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
  ["model_not_found", ["model_unknown", 'Claude Code cannot use this model. Choose another one, or check "model.id" in the settings file.']],
]);

const PlanStatus = z.object({
  loggedIn: z.literal(true),
  authMethod: z.literal("claude.ai"),
  apiProvider: z.literal("firstParty"),
  apiKeySource: z.null().optional(),
  subscriptionType: z.string().min(1),
});
const AnyStatus = z.object({ loggedIn: z.boolean() });

const PlanInit = z.object({ apiKeySource: z.literal("none") });
const BareInit = z.object({
  tools: z.array(z.literal("StructuredOutput")),
  mcp_servers: z.array(z.unknown()).max(0),
});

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
  z.looseObject({ type: z.literal("system"), subtype: z.literal("init") }),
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

function argsOf({ source, system, effort, json }: ModelRequest): string[] {
  return [
    "--print",
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--no-session-persistence",
    "--safe-mode",
    "--strict-mcp-config",
    ...NO_USER_SETTINGS,
    "--tools",
    "",
    "--model",
    source.writer.model,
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

function startedWrong(init: unknown): Refused | null {
  if (!PlanInit.safeParse(init).success) return OTHER_PAYER;
  return BareInit.safeParse(init).success ? null : KEPT_TOOL;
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
  child: RunningChild,
  request: ModelRequest,
  onUsage: (usage: TokenUsage) => void,
): AsyncGenerator<ModelEvent> {
  const json = request.json !== null;
  let model = request.source.writer.model;
  let checked = false;
  let started = false;
  let earlier: TokenUsage | null = null;
  let ended: TokenUsage | null = null;
  let input: TokenUsage = NOTHING;
  let reason: string | null = null;
  let streamed = "";
  let error = "";
  function* failing(failure: Error): Generator<ModelEvent> {
    child.stop();
    if (!started) yield { type: "start", usage: { ...NOTHING, output: null }, host: CLI_HOST };
    throw failure;
  }
  for await (const text of child.lines) {
    const read = CliLine.safeParse(jsonOf(text));
    if (!read.success) continue;
    const line = read.data;
    if (line.type === "system") {
      const wrong = startedWrong(line);
      if (wrong !== null) return yield* failing(refusal(wrong));
      checked = true;
      continue;
    }
    if (line.type === "assistant") {
      error = line.error;
      continue;
    }
    if (line.type === "result") {
      const usage = usageOf(line.usage);
      if (tokenTotal(usage) > 0) onUsage(usage);
      const stop = stopOf(line, reason);
      if (stop === null) {
        const refused = REFUSED.get(error);
        if (refused !== undefined) throw refusal(refused);
        return yield* failing(refusal(FAILED));
      }
      if (!checked) return yield* failing(refusal(OTHER_PAYER));
      const text = wholeText(line, json, streamed);
      if (!started) yield { type: "start", usage: { ...usage, output: null }, host: CLI_HOST };
      if (streamed === "" && text !== "") yield { type: "text", text };
      yield { type: "end", stop, model, text, usage, replay: textReplay(request.source.ref, text) };
      return;
    }
    if (!checked) return yield* failing(refusal(OTHER_PAYER));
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
  const { how } = await child.ended;
  if (how === "stopped") return;
  if (how === "not_found") throw refusal(NOT_FOUND);
  if (how === "not_started") throw refusal(FAILED);
  if (how === "timed_out") return yield* failing(new ModelFailure("timed_out"));
  const refused = REFUSED.get(error);
  if (refused !== undefined) throw refusal(refused);
  yield* failing(refusal(FAILED));
}

function refusal([code, message]: Refused): ModelRefusal {
  return new ModelRefusal(code, message);
}

async function planVariables({ dir }: WriterRun): Promise<AddedVariables> {
  const noProfiles = join(dir, "anthropic");
  await mkdir(noProfiles);
  return { ANTHROPIC_CONFIG_DIR: noProfiles, CLAUDE_CONFIG_DIR: process.env["CLAUDE_CONFIG_DIR"] };
}

async function signInProblem(run: WriterRun, env: AddedVariables, signal: AbortSignal): Promise<Refused | null> {
  const args = [...NO_USER_SETTINGS, "auth", "status"];
  const { how, code, stdout } = await run.output(COMMAND, args, { env, limitMs: CHECK_LIMIT_MS, signal });
  if (how === "not_found") return NOT_FOUND;
  const status = jsonOf(stdout);
  const known = AnyStatus.safeParse(status);
  if (how !== "ended" || !known.success) return NOT_CHECKED;
  if (!known.data.loggedIn) return NO_PLAN;
  return code === 0 && PlanStatus.safeParse(status).success ? null : NOT_A_PLAN;
}

export async function planProblem(): Promise<string | null> {
  const run = await createRun();
  try {
    const problem = await signInProblem(run, await planVariables(run), new AbortController().signal);
    return problem === null ? null : problem[1];
  } finally {
    await run.remove();
  }
}

export function createCliClient(configDir: string, onUsage: (usage: TokenUsage) => void = () => undefined): ModelClient {
  async function* call(request: ModelRequest, signal: AbortSignal): AsyncGenerator<ModelEvent> {
    if (signal.aborted) return;
    await liveSettings(configDir, request.source.ref);
    const run = await createRun();
    try {
      const env = await planVariables(run);
      const problem = await signInProblem(run, env, signal);
      if (signal.aborted) return;
      if (problem !== null) throw refusal(problem);
      const options = { env, input: promptOf(request), limitMs: CALL_LIMIT_MS[request.kind], signal };
      const child = run.start(COMMAND, argsOf(request), options);
      for await (const event of eventsOf(child, request, onUsage)) {
        if (signal.aborted) return;
        yield event;
      }
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      await run.remove();
    }
  }
  return { call };
}
