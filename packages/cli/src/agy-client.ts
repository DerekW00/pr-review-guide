import { lstat, mkdir, readdir, symlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  addUsage,
  earlierAnswerText,
  tokenTotal,
  type Access,
  type ModelErrorCode,
  type TokenUsage,
} from "@prg/core";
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
  type ChildEnd,
  type RunningChild,
  type WriterRun,
} from "./writer-run.js";

export const AGY = "agy";
export const KEY_VARIABLE = "GEMINI_API_KEY";
export const STATUS_LIMIT_MS = 20_000;
const AGENT = "prgtext";
const PRINT_TIMEOUT = "print_timeout";
const AFTER_PRINT_TIMEOUT_MS = 5000;
const ERRORS_IN_A_ROW = 3;

const SIGNED_IN: Readonly<Record<Access, RegExp>> = {
  plan: /^Signed in as \S+ \(Google OAuth\)\.$/,
  key: /^Signed in via Gemini API key \(GEMINI_API_KEY\)\.$/,
};
const NOT_SIGNED_IN: Readonly<Record<Access, string>> = {
  plan: "agy reports no Google sign-in on the machine where prg runs. Run agy login in a terminal there.",
  key: `agy does not report that it uses the key in ${KEY_VARIABLE}, so prg sends nothing.`,
};
const NOT_FOUND =
  "prg found no agy command on the machine where it runs. Install Antigravity there, or start prg where agy is on the PATH.";
const NO_ANSWER = "agy does not start on the machine where prg runs. Run agy in a terminal there to see if it works.";
const BROKE_OFF = "Antigravity ended without an answer. Run agy in a terminal to see if it works there.";
const FOREIGN_STEP = "Antigravity took a step that prg does not allow. prg ended the call and discarded the answer.";
const NO_LUCK =
  "Antigravity got no answer from Google in three tries. A usage limit may be reached, or the connection fails. Try again later.";

export const SIGN_IN_REPLACED =
  "Antigravity replaced the link to its sign-in during a call, so prg discarded the answer and stopped using this sign-in. Run agy in a terminal to see if it is still signed in, then start prg again.";

const CODE_BY_NUMBER: ReadonlyMap<number | undefined, ModelErrorCode> = new Map([
  [400, "request_refused"],
  [401, "key_refused"],
  [402, "spend_cap"],
  [403, "key_refused"],
  [404, "model_unknown"],
  [413, "request_refused"],
  [429, "rate_limited"],
  [503, "overloaded"],
  [529, "overloaded"],
]);
const CODE_BY_STATUS: ReadonlyMap<string | undefined, ModelErrorCode> = new Map([
  ["INVALID_ARGUMENT", "request_refused"],
  ["UNAUTHENTICATED", "key_refused"],
  ["PERMISSION_DENIED", "key_refused"],
  ["NOT_FOUND", "model_unknown"],
  ["RESOURCE_EXHAUSTED", "rate_limited"],
  ["UNAVAILABLE", "overloaded"],
]);
const MAY_BE_BILLED: ReadonlySet<ModelErrorCode> = new Set(["timed_out", "api_error"]);

const STOP_BY_TEXT: readonly (readonly [RegExp, ModelStop])[] = [
  [/exceeded the output token limit/, "max_tokens"],
  [/blocked by content safety filters/, "refusal"],
];

const count = z.int().min(0).default(0);
const Usage = z.object({ input_tokens: count, cache_read_tokens: count, output_tokens: count });

const Step = z.object({
  step_index: z.int(),
  step_type: z.string(),
  text_delta: z.string().default(""),
  usage: Usage.optional(),
});
const AgyLine = z.discriminatedUnion("event", [
  z.object({ event: z.literal("init"), init: z.object({ agent: z.string() }) }),
  z.object({ event: z.literal("step_update"), step_update: Step }),
  z.object({
    event: z.literal("result"),
    result: z.object({
      status: z.string(),
      finished_reason: z.string().optional(),
      response: z.string().default(""),
      error: z.string().default(""),
      structured_output: z.unknown().optional(),
      usage: Usage.optional(),
    }),
  }),
]);
type AgyLine = z.infer<typeof AgyLine>;
const GuardedLine = z.object({ event: z.enum(["init", "step_update"]) });

const AgyError = z.object({
  status: z.string().optional(),
  error_code: z.int().optional(),
  reason: z.string().optional(),
  short_error: z.string().default(""),
});

const NOTHING: TokenUsage = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };

export function notReady(message: string): ModelRefusal {
  return new ModelRefusal("writer_not_ready", message);
}

export function endedWell(end: ChildEnd): void {
  if (end.how === "not_found") throw notReady(NOT_FOUND);
  if (end.how !== "ended" || end.code !== 0) throw notReady(NO_ANSWER);
}

export function geminiKey(): string | undefined {
  return process.env[KEY_VARIABLE] || undefined;
}

export interface AgyHome {
  readonly flags: readonly string[];
  readonly env: AddedVariables;
  signInKept(): Promise<boolean>;
}

function isSignInFile(name: string): boolean {
  return name === "antigravity-oauth-token-unified" || name.endsWith("-unified-session");
}

async function linkSignIn(folder: string): Promise<string[]> {
  const from = join(homedir(), ".gemini", "antigravity-cli");
  const names = (await readdir(from).catch(() => [])).filter(isSignInFile);
  return Promise.all(
    names.map(async (name) => {
      const link = join(folder, name);
      await symlink(join(from, name), link);
      return link;
    }),
  );
}

async function isLink(path: string): Promise<boolean> {
  return lstat(path).then(
    (found) => found.isSymbolicLink(),
    () => false,
  );
}

export async function agyHome({ dir }: WriterRun, access: Access): Promise<AgyHome> {
  const settings = join(dir, "g");
  const folder = join(settings, "antigravity-cli");
  await mkdir(folder, { recursive: true });
  const flags = [`--gemini_dir=${settings}`];
  const env = { AGY_CLI_DISABLE_AUTO_UPDATE: "1" };
  if (access === "plan") {
    const links = await linkSignIn(folder);
    return { flags, env, signInKept: async () => (await Promise.all(links.map(isLink))).every(Boolean) };
  }
  const home = join(dir, "home");
  await mkdir(home);
  return {
    flags: [...flags, "--settings", JSON.stringify({ modelProvider: "gemini" })],
    env: { ...env, HOME: home, [KEY_VARIABLE]: geminiKey() },
    signInKept: async () => true,
  };
}

export async function requireSignIn(run: WriterRun, home: AgyHome, access: Access, signal: AbortSignal): Promise<void> {
  const options = { env: home.env, limitMs: STATUS_LIMIT_MS, signal };
  const { stdout, ...end } = await run.output(AGY, [...home.flags, "login", "--status"], options);
  if (end.how !== "ended") endedWell(end);
  if (end.code !== 0 || !SIGNED_IN[access].test(stdout.trim())) throw notReady(NOT_SIGNED_IN[access]);
}

export function agentFile(system: string, withSchema: boolean): string {
  return `---
name: ${AGENT}
description: text only
excludeDefaultComponents: true
tools: [${withSchema ? "finish" : ""}]
mainAgent: true
subagent: false
---
${system}
`;
}

export async function writeAgent({ work }: WriterRun, content: string): Promise<void> {
  const folder = join(work, ".agents", "agents");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, `${AGENT}.md`), content);
}

function schemaOf(json: z.ZodType): string {
  const { $schema: _, ...schema } = z.toJSONSchema(json, { target: "draft-7" });
  return JSON.stringify(schema);
}

export function callArgs(
  { flags }: Pick<AgyHome, "flags">,
  model: string,
  { kind, json }: Pick<ModelRequest, "kind" | "json">,
): string[] {
  return [
    ...flags,
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--agent",
    AGENT,
    "--disable-slash-commands",
    "--no-server",
    "--model",
    model,
    "--print-timeout",
    `${CALL_LIMIT_MS[kind] / 60_000}m`,
    ...(json === null ? [] : ["--json-schema", schemaOf(json)]),
  ];
}

export function inputLine(content: string): string {
  return `${JSON.stringify({ event: "user", message: { role: "user", content } })}\n`;
}

function promptOf({ source, turns }: ModelRequest): string {
  const said = turns.map((turn) => (turn.role === "user" ? turn.text : earlierAnswerText(replayText(turn.replay))));
  return [source.text, ...said].join("\n").replaceAll("@", "\\u0040");
}

function usageOf(usage: z.infer<typeof Usage>): TokenUsage {
  return {
    input: usage.input_tokens,
    cacheRead: usage.cache_read_tokens,
    cacheWrite: 0,
    output: usage.output_tokens,
  };
}

class Discarded extends ModelRefusal {
  constructor(message: string) {
    super("api_error", message);
  }
}

function foreignStep(): Discarded {
  return new Discarded(FOREIGN_STEP);
}

function lineOf(text: string): AgyLine | null {
  const json = jsonOf(text);
  const line = AgyLine.safeParse(json);
  if (line.success) return line.data;
  if (GuardedLine.safeParse(json).success) throw foreignStep();
  return null;
}

function agyErrorOf(stderr: string): z.infer<typeof AgyError> {
  const mark = "AGY_ERROR: ";
  const line = stderr.split("\n").findLast((each) => each.startsWith(mark));
  return AgyError.catch({ short_error: "" }).parse(jsonOf(line?.slice(mark.length) ?? ""));
}

function failureOf({ how, stderr }: ChildEnd, error: string): ModelFailure | ModelRefusal {
  if (how === "not_found") return notReady(NOT_FOUND);
  if (how === "not_started") return notReady(NO_ANSWER);
  const { status, error_code, reason, short_error } = agyErrorOf(stderr);
  if (how === "timed_out" || reason === PRINT_TIMEOUT) return new ModelFailure("timed_out");
  if (/API key not valid|API_KEY_INVALID/.test(`${error}\n${short_error}`)) return new ModelFailure("key_refused");
  if (error.startsWith("invalid model selection")) return new ModelFailure("model_unknown");
  const code = CODE_BY_NUMBER.get(error_code) ?? CODE_BY_STATUS.get(status);
  return code === undefined ? new ModelRefusal("api_error", BROKE_OFF) : new ModelFailure(code);
}

async function* eventsOf(
  child: RunningChild,
  { source, json }: ModelRequest,
  onUsage: (usage: TokenUsage) => void,
): AsyncGenerator<ModelEvent> {
  const { model, goesTo } = source.writer;
  const usages = new Map<number, TokenUsage>();
  let known = false;
  let started = false;
  let asked: number | null = null;
  let answering: number | null = null;
  let streamed = "";
  let errors = 0;
  let error = "";

  const used = () => [...usages.values()].reduce(addUsage, NOTHING);
  const startOnce = (): ModelEvent[] => {
    if (started) return [];
    started = true;
    return [{ type: "start", usage: { ...NOTHING, output: null }, host: goesTo }];
  };
  const endWith = (stop: ModelStop, text: string, usage: TokenUsage): ModelEvent[] => [
    ...startOnce(),
    ...(streamed === "" && text !== "" ? [{ type: "text", text } as const] : []),
    { type: "end", stop, model, text, usage, replay: textReplay(source.ref, text) },
  ];

  for await (const each of child.lines) {
    const line = lineOf(each);
    if (line === null) continue;
    if (line.event === "init") {
      if (line.init.agent !== AGENT) throw foreignStep();
      known = true;
      continue;
    }
    if (line.event === "result") {
      const { status, finished_reason: reason, response, structured_output: object } = line.result;
      const usage = line.result.usage === undefined ? used() : usageOf(line.result.usage);
      if (tokenTotal(usage) > 0) onUsage(usage);
      if (reason === PRINT_TIMEOUT) throw new ModelFailure("timed_out");
      if (status === "SUCCESS" && reason === undefined) {
        if (json === null) yield* endWith("end_turn", streamed || response, usage);
        else if (object === undefined) yield* endWith("schema_failed", streamed, usage);
        else yield* endWith("end_turn", JSON.stringify(object), usage);
        return;
      }
      error = line.result.error;
      const stop = STOP_BY_TEXT.find(([text]) => text.test(error))?.[1];
      if (stop === undefined) continue;
      yield* endWith(stop, streamed, usage);
      return;
    }
    const { step_index: index, step_type: type, text_delta: text, usage } = line.step_update;
    if (!known) throw foreignStep();
    if (type === "user_input") {
      if (asked !== null && asked !== index) {
        yield* endWith(json === null ? "other" : "schema_failed", streamed, used());
        return;
      }
      asked = index;
    } else if (type === "agent_response") {
      errors = 0;
      yield* startOnce();
      if (answering !== index && streamed !== "") {
        streamed = "";
        yield { type: "restart" };
      }
      answering = index;
      if (usage !== undefined) {
        usages.set(index, usageOf(usage));
        onUsage(used());
      }
      if (text === "") continue;
      streamed += text;
      yield { type: "text", text };
    } else if (type === "error_message") {
      errors += 1;
      if (errors === ERRORS_IN_A_ROW) throw new ModelRefusal("api_error", NO_LUCK);
    } else if (type !== "finish") {
      throw foreignStep();
    }
  }
  throw failureOf(await child.ended, error);
}

function mayBeBilled(error: unknown): boolean {
  return !(error instanceof ModelFailure || error instanceof ModelRefusal) || MAY_BE_BILLED.has(error.code);
}

export interface AgyGuard {
  ready(access: Access): Promise<void>;
  signInReplaced(): void;
}

export function createAgyClient(
  configDir: string,
  { ready, signInReplaced }: AgyGuard,
  onUsage: (usage: TokenUsage) => void,
): ModelClient {
  async function* call(request: ModelRequest, signal: AbortSignal): AsyncGenerator<ModelEvent> {
    if (signal.aborted) return;
    const { ref, writer } = request.source;
    const { provider, access } = writer.choice;
    if (provider !== "antigravity") throw new ModelFailure("writer_changed");
    const run = await createRun();
    let home: AgyHome | null = null;
    let child: RunningChild | null = null;
    let started = false;
    let shown = false;
    try {
      await liveSettings(configDir, ref);
      await ready(access);
      home = await agyHome(run, access);
      await writeAgent(run, agentFile(request.system, request.json !== null));
      await requireSignIn(run, home, access, signal);
      if (!(await home.signInKept())) throw notReady(SIGN_IN_REPLACED);
      child = run.start(AGY, callArgs(home, `${writer.model}-${request.effort}`, request), {
        env: home.env,
        input: inputLine(promptOf(request)),
        limitMs: CALL_LIMIT_MS[request.kind] + AFTER_PRINT_TIMEOUT_MS,
        signal,
      });
      for await (const event of eventsOf(child, request, onUsage)) {
        if (signal.aborted) return;
        if (event.type === "end" && !(await home.signInKept())) throw new Discarded(SIGN_IN_REPLACED);
        started ||= event.type === "start";
        shown = event.type === "text" || (shown && event.type !== "restart");
        yield event;
      }
    } catch (error) {
      if (signal.aborted) return;
      if (child !== null && !started && mayBeBilled(error)) {
        yield { type: "start", usage: { ...NOTHING, output: null }, host: writer.goesTo };
      }
      if (shown && error instanceof Discarded) yield { type: "restart" };
      throw error;
    } finally {
      child?.stop();
      await child?.ended;
      if (home !== null && !(await home.signInKept())) signInReplaced();
      await run.remove();
    }
  }
  return { call };
}
