import { lstat, mkdir, symlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import {
  EFFORTS,
  tokenTotal,
  type Access,
  type Effort,
  type ModelChoice,
  type ModelErrorCode,
  type TokenUsage,
} from "@prg/core";
import { z } from "zod";
import { promptOf, textReplay, type ModelClient, type ModelEvent, type ModelRequest } from "./model-client.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { liveSettings } from "./settings.js";
import {
  CALL_LIMIT_MS,
  createRun,
  jsonOf,
  type AddedVariables,
  type ChildOutput,
  type RunningChild,
  type WriterRun,
} from "./writer-run.js";

export const CODEX = "codex";
export const STATUS_LIMIT_MS = 20_000;
const KEY_VARIABLES = ["CODEX_API_KEY", "OPENAI_API_KEY"] as const;
const SIGN_IN_FILE = "auth.json";
const SIGN_IN_LOCK = "auth.lock";
const SIGNED_IN = "Logged in using ChatGPT";
const VERSION = /^codex-cli (\d[\w.+-]*)$/m;

export const NO_TOOLS = {
  tool_mode: "direct",
  multi_agent_version: null,
  apply_patch_tool_type: null,
  experimental_supported_tools: [],
  supports_search_tool: false,
  shell_type: "disabled",
} as const;

const SETTINGS = [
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
] as const;

const DISABLED = [
  "shell_tool",
  "unified_exec",
  "code_mode_host",
  "multi_agent",
  "multi_agent_v2",
  "apps",
  "plugins",
  "remote_plugin",
  "hooks",
  "browser_use",
  "browser_use_external",
  "browser_use_full_cdp_access",
  "in_app_browser",
  "computer_use",
  "image_generation",
  "view_image",
  "goals",
  "sleep_tool",
  "memories",
  "tool_suggest",
  "skill_mcp_dependency_install",
  "workspace_dependencies",
  "request_permissions_tool",
  "shell_snapshot",
] as const;

const NOT_FOUND = "prg found no codex command. Install Codex on the machine where prg runs, or start prg where codex is on the PATH.";
const NO_ANSWER = "The codex command did not answer. Run codex in a terminal on the machine where prg runs to see if it works there.";
const NOT_SIGNED_IN =
  "Codex is not signed in with ChatGPT. Run `codex login` on the machine where prg runs.";
const NO_KEY = "prg has no key for Codex. Set CODEX_API_KEY or OPENAI_API_KEY where prg runs. Then start prg again.";
const NO_MODELS = "prg could not read the list of models from codex.";
const LOST_LINK =
  "Codex replaced the link to its sign-in file, so prg stopped using this sign-in. If codex no longer works in a terminal, run `codex login`. Then start prg again.";
const NOT_ALLOWED = "Codex began a step that prg does not allow. prg stopped it and dropped the answer.";
const DID_NOT_RUN = "This version of codex did not accept the call of prg. Nothing was sent.";
const PLAN_LIMIT = "Codex has reached the usage limit of its plan. Try again later.";

const Level = z.looseObject({ effort: z.string() });
const CatalogModel = z.looseObject({
  slug: z.string(),
  display_name: z.string().optional(),
  visibility: z.string().optional(),
  supported_in_api: z.boolean().optional(),
  supported_reasoning_levels: z.array(Level).default([]),
});
type CatalogModel = z.infer<typeof CatalogModel>;
const Catalog = z.looseObject({ models: z.array(CatalogModel).min(1) });
export type Catalog = z.infer<typeof Catalog>;

const count = z.int().min(0).nullish();
const Usage = z.object({ input_tokens: count, cached_input_tokens: count, output_tokens: count });
const Line = z.looseObject({ type: z.string() });
const AllowedItem = z.discriminatedUnion("type", [
  z.object({ type: z.literal("agent_message"), text: z.string().default("") }),
  z.object({ type: z.literal("reasoning") }),
  z.object({ type: z.literal("error"), severity: z.literal("warning") }),
]);
const Completed = z.object({ usage: Usage.nullish() });
const Failed = z.object({ error: z.object({ message: z.string() }) });
const Notice = z.object({ message: z.string() });

export type CodexStep =
  | { readonly type: "answer"; readonly text: string }
  | { readonly type: "reasoning" | "other" | "not_allowed" }
  | { readonly type: "completed"; readonly usage: TokenUsage }
  | { readonly type: "failed" | "notice"; readonly message: string };

function usageOf(usage: z.infer<typeof Usage> | null | undefined): TokenUsage {
  const cacheRead = usage?.cached_input_tokens ?? 0;
  return {
    input: Math.max(0, (usage?.input_tokens ?? 0) - cacheRead),
    cacheRead,
    cacheWrite: 0,
    output: usage?.output_tokens ?? 0,
  };
}

export function stepOf(line: string): CodexStep | null {
  const read = Line.safeParse(jsonOf(line));
  if (!read.success) return null;
  const { type, item } = read.data;
  if (item !== undefined || type.startsWith("item.")) {
    const allowed = AllowedItem.safeParse(item);
    if (!allowed.success) return { type: "not_allowed" };
    if (allowed.data.type === "agent_message") return { type: "answer", text: allowed.data.text };
    return { type: allowed.data.type === "reasoning" ? "reasoning" : "other" };
  }
  if (type === "turn.completed") {
    return { type: "completed", usage: usageOf(Completed.safeParse(read.data).data?.usage) };
  }
  if (type === "turn.failed") {
    return { type: "failed", message: Failed.safeParse(read.data).data?.error.message ?? "" };
  }
  if (type === "error") return { type: "notice", message: Notice.safeParse(read.data).data?.message ?? "" };
  return { type: "other" };
}

export function keyInUse(): { readonly name: string; readonly value: string } | null {
  for (const name of KEY_VARIABLES) {
    const value = process.env[name];
    if (value) return { name, value };
  }
  return null;
}

function homeOf({ dir }: WriterRun): string {
  return join(dir, "home");
}

export async function privateHome(run: WriterRun, key: string): Promise<AddedVariables> {
  const home = homeOf(run);
  await mkdir(home);
  return {
    HOME: home,
    CODEX_HOME: home,
    CODEX_API_KEY: key,
    CODEX_CA_CERTIFICATE: process.env["CODEX_CA_CERTIFICATE"],
  };
}

export async function linkedHome(run: WriterRun): Promise<AddedVariables> {
  const home = homeOf(run);
  const owned = resolve(process.env["CODEX_HOME"] || join(homedir(), ".codex"));
  await mkdir(home);
  for (const name of [SIGN_IN_FILE, SIGN_IN_LOCK]) await symlink(join(owned, name), join(home, name));
  return { HOME: home, CODEX_HOME: home, CODEX_CA_CERTIFICATE: process.env["CODEX_CA_CERTIFICATE"] };
}

async function isStillLinked(run: WriterRun): Promise<boolean> {
  const found = await lstat(join(homeOf(run), SIGN_IN_FILE)).catch(() => null);
  return found?.isSymbolicLink() ?? false;
}

function notReady(message: string): ModelRefusal {
  return new ModelRefusal("writer_not_ready", message);
}

async function ask(
  run: WriterRun,
  args: readonly string[],
  env: AddedVariables,
  signal: AbortSignal,
): Promise<ChildOutput> {
  const output = await run.output(CODEX, args, { env, limitMs: STATUS_LIMIT_MS, signal });
  if (output.how === "not_found") throw notReady(NOT_FOUND);
  if (output.how !== "ended") throw notReady(NO_ANSWER);
  return output;
}

export async function readCatalog(run: WriterRun, env: AddedVariables, signal: AbortSignal): Promise<Catalog> {
  const { stdout } = await ask(run, ["debug", "models"], env, signal);
  const read = Catalog.safeParse(jsonOf(stdout));
  if (!read.success) throw notReady(NO_MODELS);
  return read.data;
}

function effortsOf({ supported_reasoning_levels: levels }: CatalogModel): Effort[] {
  return EFFORTS.filter((effort) => levels.some((level) => level.effort === effort));
}

export function modelChoices({ models }: Catalog, access: Access): ModelChoice[] {
  return models
    .filter(({ visibility, supported_in_api: inApi }) => visibility === "list" && (access === "plan" || inApi === true))
    .map((model) => ({ id: model.slug, label: model.display_name ?? model.slug, efforts: effortsOf(model) }))
    .filter(({ efforts }) => efforts.length > 0);
}

export function nearestEffort(wanted: Effort, supported: readonly Effort[]): Effort | null {
  const upTo = EFFORTS.slice(0, EFFORTS.indexOf(wanted) + 1);
  return upTo.findLast((effort) => supported.includes(effort)) ?? supported[0] ?? null;
}

export interface CodexGuards {
  confirmTools(version: string, signal: AbortSignal): Promise<void>;
  signInLost(): boolean;
  loseSignIn(): void;
}

async function keepsSignIn(run: WriterRun, access: Access, guards: CodexGuards): Promise<boolean> {
  if (access === "key" || (await isStillLinked(run))) return true;
  guards.loseSignIn();
  return false;
}

async function whileLinked<T>(
  run: WriterRun,
  access: Access,
  guards: CodexGuards,
  work: () => Promise<T>,
): Promise<T> {
  const done = await work().then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  if (!(await keepsSignIn(run, access, guards))) throw notReady(LOST_LINK);
  if ("error" in done) throw done.error;
  return done.value;
}

async function homeFor(run: WriterRun, access: Access, guards: CodexGuards): Promise<AddedVariables> {
  if (access === "key") {
    const key = keyInUse();
    if (key === null) throw new ModelRefusal("no_key", NO_KEY);
    return privateHome(run, key.value);
  }
  if (guards.signInLost()) throw notReady(LOST_LINK);
  return linkedHome(run);
}

export async function readyCodex(
  run: WriterRun,
  access: Access,
  guards: CodexGuards,
  signal: AbortSignal,
): Promise<AddedVariables> {
  const env = await homeFor(run, access, guards);
  return whileLinked(run, access, guards, async () => {
    const version = VERSION.exec((await ask(run, ["--version"], env, signal)).stdout)?.[1];
    if (version === undefined) throw notReady(NO_ANSWER);
    if (access === "plan") {
      const { code, stderr } = await ask(run, ["login", "status"], env, signal);
      if (code !== 0 || !stderr.split(/\r?\n/).includes(SIGNED_IN)) throw notReady(NOT_SIGNED_IN);
    }
    await guards.confirmTools(version, signal);
    return env;
  });
}

export function readLinkedCatalog(
  run: WriterRun,
  access: Access,
  env: AddedVariables,
  guards: CodexGuards,
  signal: AbortSignal,
): Promise<Catalog> {
  return whileLinked(run, access, guards, () => readCatalog(run, env, signal));
}

export interface CodexCall {
  readonly model: string;
  readonly effort: Effort;
  readonly schema: boolean;
}

export function argsOf(dir: string, { model, effort, schema }: CodexCall, extra: readonly string[] = []): string[] {
  const settings = [
    ...SETTINGS,
    `model_catalog_json=${JSON.stringify(join(dir, "catalog.json"))}`,
    `model_instructions_file=${JSON.stringify(join(dir, "system.md"))}`,
    ...extra,
  ];
  return [
    "exec",
    "--json",
    "--skip-git-repo-check",
    "--ephemeral",
    "--ignore-user-config",
    "--ignore-rules",
    "-s",
    "read-only",
    ...settings.flatMap((setting) => ["-c", setting]),
    ...DISABLED.flatMap((feature) => ["--disable", feature]),
    "-m",
    model,
    "-c",
    `model_reasoning_effort="${effort}"`,
    ...(schema ? ["--output-schema", join(dir, "schema.json")] : []),
    "-",
  ];
}

export async function writeCallFiles(
  { dir }: WriterRun,
  catalog: Catalog,
  { system, json }: Pick<ModelRequest, "system" | "json">,
): Promise<void> {
  const models = catalog.models.map((model) => ({ ...model, ...NO_TOOLS }));
  await writeFile(join(dir, "catalog.json"), JSON.stringify({ ...catalog, models }));
  await writeFile(join(dir, "system.md"), system);
  if (json === null) return;
  const { $schema: _, ...schema } = z.toJSONSchema(json, { target: "draft-7" });
  await writeFile(join(dir, "schema.json"), JSON.stringify(schema));
}

interface Ending {
  readonly error: ModelFailure | ModelRefusal;
  readonly mayBeBilled: boolean;
}

const REFUSED_BY_STATUS: ReadonlyMap<string | undefined, ModelErrorCode> = new Map([
  ["400", "request_refused"],
  ["401", "key_refused"],
  ["402", "spend_cap"],
  ["403", "key_refused"],
  ["404", "model_unknown"],
  ["413", "request_refused"],
  ["429", "rate_limited"],
  ["503", "overloaded"],
]);

const REFUSED_BY_TEXT: readonly (readonly [text: RegExp, code: ModelErrorCode])[] = [
  [/^Quota exceeded\b/, "spend_cap"],
  [/\bmodel\b.*\b(?:does not exist|is not supported)\b/, "model_unknown"],
  [/\bat capacity\b/, "overloaded"],
  [/^\s*\{/, "request_refused"],
];

const CUT_OFF = /\b(?:stream disconnected|error sending request|connection failed)\b/i;
const HIGH_DEMAND = /\bhigh demand\b/;

function failureOf(message: string): Ending {
  if (/^You.ve hit your usage limit/.test(message)) {
    return { error: new ModelRefusal("rate_limited", PLAN_LIMIT), mayBeBilled: false };
  }
  const status = /^(?:unexpected status|exceeded retry limit, last status:) (\d{3})\b/.exec(message)?.[1];
  const refused = REFUSED_BY_STATUS.get(status) ?? REFUSED_BY_TEXT.find(([text]) => text.test(message))?.[1];
  if (refused !== undefined) return { error: new ModelFailure(refused), mayBeBilled: false };
  const unclear = CUT_OFF.test(message) ? "network" : HIGH_DEMAND.test(message) ? "overloaded" : "api_error";
  return { error: new ModelFailure(unclear), mayBeBilled: true };
}

async function* eventsOf(
  child: RunningChild,
  { source }: ModelRequest,
  isKept: () => Promise<boolean>,
  onUsage: (usage: TokenUsage) => void,
): AsyncGenerator<ModelEvent> {
  const { model, goesTo: host } = source.writer;
  const start = { type: "start", usage: { ...usageOf(null), output: null }, host } as const;
  let started = false;
  let heard = false;
  let cutOff = false;
  let text = "";
  let usage: TokenUsage | null = null;
  let ending: Ending | null = null;
  for await (const line of child.lines) {
    const step = stepOf(line);
    if (step === null) continue;
    heard = true;
    if (step.type === "other") continue;
    if (step.type === "notice") {
      cutOff ||= CUT_OFF.test(step.message);
      continue;
    }
    if (step.type === "failed") {
      ending = failureOf(step.message);
      continue;
    }
    if (!started) yield start;
    started = true;
    if (step.type === "not_allowed") {
      child.stop();
      throw new ModelRefusal("api_error", NOT_ALLOWED);
    }
    if (step.type === "answer") text = step.text;
    if (step.type === "completed") {
      usage = step.usage;
      if (tokenTotal(usage) > 0) onUsage(usage);
    }
  }

  const { how } = await child.ended;
  const kept = await isKept();
  if (usage === null || ending !== null) {
    if (how === "not_found") throw notReady(NOT_FOUND);
    if (how === "not_started" || (how === "ended" && !heard)) throw notReady(DID_NOT_RUN);
    const timedOut: Ending = { error: new ModelFailure("timed_out"), mayBeBilled: true };
    const { error, mayBeBilled } = ending ?? (how === "timed_out" ? timedOut : failureOf(""));
    if ((mayBeBilled || cutOff) && !started) yield start;
    throw error;
  }
  if (!kept) throw notReady(LOST_LINK);
  if (text !== "") yield { type: "text", text };
  yield { type: "end", stop: "end_turn", model, text, usage, replay: textReplay(source.ref, text) };
}

export function createCodexClient(
  configDir: string,
  guards: CodexGuards,
  onUsage: (usage: TokenUsage) => void = () => undefined,
): ModelClient {
  async function* call(request: ModelRequest, signal: AbortSignal): AsyncGenerator<ModelEvent> {
    if (signal.aborted) return;
    const { ref, writer } = request.source;
    const { provider, access } = writer.choice;
    if (provider !== "codex") throw new ModelFailure("writer_changed");
    await liveSettings(configDir, ref);
    const run = await createRun();
    let child: RunningChild | null = null;
    const isKept = () => keepsSignIn(run, access, guards);
    try {
      const env = await readyCodex(run, access, guards, signal);
      const catalog = await readLinkedCatalog(run, access, env, guards, signal);
      const found = catalog.models.find(({ slug }) => slug === writer.model);
      const effort = found && nearestEffort(request.effort, effortsOf(found));
      if (!effort) throw new ModelFailure("model_unknown");
      await writeCallFiles(run, catalog, request);
      const args = argsOf(run.dir, { model: writer.model, effort, schema: request.json !== null });
      signal.throwIfAborted();
      child = run.start(CODEX, args, { env, input: promptOf(request), limitMs: CALL_LIMIT_MS[request.kind], signal });
      for await (const event of eventsOf(child, request, isKept, onUsage)) {
        if (signal.aborted) return;
        yield event;
      }
    } catch (error) {
      if (signal.aborted && child) return;
      throw signal.aborted ? new ModelFailure("writer_not_ready") : error;
    } finally {
      if (child) {
        child.stop();
        await child.ended;
        await isKept();
      }
      await run.remove();
    }
  }
  return { call };
}
