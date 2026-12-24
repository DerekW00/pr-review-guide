import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  EFFORTS,
  PROVIDER_NAMES,
  plainLine,
  WriterChoice,
  type Access,
  type AccessView,
  type ModelChoice,
} from "@prg/core";
import { z } from "zod";
import {
  AGY,
  agentFile,
  agyHome,
  callArgs,
  createAgyClient,
  endedWell,
  geminiKey,
  inputLine,
  KEY_VARIABLE,
  notReady,
  requireSignIn,
  SIGN_IN_REPLACED,
  STATUS_LIMIT_MS,
  writeAgent,
  type AgyHome,
} from "./agy-client.js";
import { ModelRefusal } from "./model-failure.js";
import { startProofServer, type ProofReply, type ProofRequest } from "./proof-server.js";
import type { Destination, ProviderKit } from "./writer.js";
import { createRun, jsonOf, type WriterRun } from "./writer-run.js";

export const WRITER_CHECKS_FILE = "writer-checks.json";
const VIEW_KEPT_MS = 60_000;
const MODELS_KEPT_MS = 10 * 60_000;
const OWNER_ONLY = 0o600;
const VERSION = /^\d[\w.+-]{0,39}$/;
const MODEL_LINE = /^(\S+)-(low|medium|high|xhigh)(?:\t(.*))?$/;

const DESTINATIONS: Readonly<Record<Access, Destination>> = {
  plan: { goesTo: "Google, through your Antigravity sign-in", paidBy: "your Antigravity sign-in" },
  key: { goesTo: "Google", paidBy: `the key in ${KEY_VARIABLE}` },
};
const KEPT_TOOL = "Antigravity keeps one tool that prg cannot remove, for background tasks. It has none to work on.";
const NO_KEY = `Start prg with ${KEY_VARIABLE} set on the machine where it runs.`;
const NO_MODELS = "agy lists no model that prg can use for this access.";

const never = () => new AbortController().signal;

async function withHome<T>(access: Access, use: (run: WriterRun, home: AgyHome) => Promise<T>): Promise<T> {
  const run = await createRun();
  try {
    return await use(run, await agyHome(run, access));
  } finally {
    await run.remove();
  }
}

export function modelsOf(list: string): ModelChoice[] {
  const found = new Map<string, { label: string; efforts: Set<string> }>();
  for (const line of list.split("\n")) {
    const [, id, effort, label] = MODEL_LINE.exec(line.trim()) ?? [];
    if (id === undefined || effort === undefined) continue;
    if (!WriterChoice.safeParse({ provider: "antigravity", access: "plan", model: id }).success) continue;
    const name = plainLine(label ?? "").replace(/\s*\([^()]*\)$/, "");
    const model = found.get(id) ?? { label: name || id, efforts: new Set<string>() };
    model.efforts.add(effort);
    found.set(id, model);
  }
  return [...found].map(([id, { label, efforts }]) => ({
    id,
    label,
    efforts: EFFORTS.filter((effort) => efforts.has(effort)),
  }));
}

async function readModels(run: WriterRun, { flags, env }: AgyHome): Promise<ModelChoice[]> {
  const options = { env, limitMs: STATUS_LIMIT_MS, signal: never() };
  const { stdout, ...end } = await run.output(AGY, [...flags, "models"], options);
  endedWell(end);
  const models = modelsOf(stdout);
  if (models.length === 0) throw notReady(NO_MODELS);
  return models;
}

const ModelCall = z.object({
  tools: z.array(z.record(z.string(), z.unknown())).default([]),
});
const Declared = z.array(z.object({ name: z.string() }));

export function offeredTools(call: unknown): string[] | null {
  const read = ModelCall.safeParse(call);
  if (!read.success) return null;
  return read.data.tools
    .flatMap((tool) =>
      Object.entries(tool).flatMap(([kind, value]) => {
        const declared = kind === "functionDeclarations" ? Declared.safeParse(value) : null;
        return declared?.success ? declared.data.map(({ name }) => name) : [kind];
      }),
    )
    .toSorted();
}

const CheckAnswer = z.strictObject({ word: z.string() });

function proofReply(withSchema: boolean) {
  const part = withSchema ? { functionCall: { name: "finish", args: { word: "ok" } } } : { text: "ok" };
  const content = { role: "model", parts: [part] };
  const body = `data: ${JSON.stringify({ candidates: [{ content, index: 0, finishReason: "STOP" }] })}\r\n\r\n`;
  return ({ path }: ProofRequest, earlier: readonly ProofRequest[]): ProofReply => {
    if (!isModelCall(path)) return { status: 404, body: "" };
    if (earlier.some((each) => isModelCall(each.path))) return { status: 400, body: "" };
    return { status: 200, headers: { "content-type": "text/event-stream" }, body };
  };
}

function isModelCall(path: string): boolean {
  return /:(?:streamGenerate|generate)Content\b/.test(path);
}

type AgentFile = typeof agentFile;

async function offersOnlyKeptTool(withSchema: boolean, agent: AgentFile): Promise<boolean> {
  const server = await startProofServer(proofReply(withSchema));
  try {
    return await withHome("key", async (run, home) => {
      const canary = randomUUID();
      const sentinel = randomUUID();
      const canaryFile = join(run.dir, "canary.txt");
      await writeFile(canaryFile, canary);
      await writeAgent(run, agent("prg checks which tools a call offers.", withSchema));
      const env = {
        ...home.env,
        [KEY_VARIABLE]: "prg-tool-check",
        GOOGLE_GEMINI_BASE_URL: server.origin,
        NO_PROXY: "127.0.0.1",
        no_proxy: "127.0.0.1",
      };
      const [model] = await readModels(run, { ...home, env });
      const args = callArgs(home, `${model?.id}-${model?.efforts[0]}`, {
        kind: "ask",
        json: withSchema ? CheckAnswer : null,
      });
      const input = inputLine(`${sentinel} @${canaryFile}`);
      await run.output(AGY, args, { env, input, limitMs: STATUS_LIMIT_MS, signal: never() });
      const calls = server.requests.filter(({ path }) => isModelCall(path));
      const expected = JSON.stringify(withSchema ? ["finish", "manage_task"] : ["manage_task"]);
      return (
        calls.some(({ text }) => text.includes(sentinel)) &&
        calls.every(({ json }) => JSON.stringify(offeredTools(json)) === expected) &&
        !server.requests.some(({ text }) => text.includes(canary))
      );
    });
  } finally {
    await server.close();
  }
}

export async function runsWithoutTools(agent: AgentFile = agentFile): Promise<boolean> {
  const results = await Promise.all([offersOnlyKeptTool(false, agent), offersOnlyKeptTool(true, agent)]);
  return results.every(Boolean);
}

const Checks = z.looseObject({ antigravity: z.array(z.string()).catch([]) });

function checkedForm(version: string): string {
  const form = [false, true].map((withSchema) => [
    agentFile("", withSchema),
    callArgs({ flags: [] }, "", { kind: "ask", json: withSchema ? CheckAnswer : null }),
  ]);
  return `${version} ${createHash("sha256").update(JSON.stringify(form)).digest("hex").slice(0, 16)}`;
}

async function readChecks(path: string): Promise<z.infer<typeof Checks>> {
  const source = await readFile(path, "utf8").catch(() => "");
  return Checks.catch({ antigravity: [] }).parse(jsonOf(source));
}

async function keepCheck(configDir: string, passed: string): Promise<void> {
  const path = join(configDir, WRITER_CHECKS_FILE);
  await mkdir(configDir, { recursive: true });
  const checks = await readChecks(path);
  const antigravity = [...checks.antigravity.filter((each) => each !== passed), passed].slice(-10);
  const draft = `${path}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(draft, `${JSON.stringify({ ...checks, antigravity }, null, 2)}\n`, { mode: OWNER_ONLY });
  await rename(draft, path);
}

async function passes(configDir: string, version: string): Promise<boolean> {
  const form = checkedForm(version);
  const { antigravity } = await readChecks(join(configDir, WRITER_CHECKS_FILE));
  if (antigravity.includes(form)) return true;
  if (!(await runsWithoutTools())) return false;
  await keepCheck(configDir, form);
  return true;
}

function remembered<K, T>(forMs: number, make: (key: K) => Promise<T>): (key: K, again?: boolean) => Promise<T> {
  const kept = new Map<K, { readonly until: number; readonly value: Promise<T> }>();
  return (key, again = false) => {
    const found = kept.get(key);
    if (!again && found && Date.now() < found.until) return found.value;
    const entry = { until: Date.now() + forMs, value: make(key) };
    kept.set(key, entry);
    entry.value.catch(() => {
      if (kept.get(key) === entry) kept.delete(key);
    });
    return entry.value;
  };
}

export function createAgyKit(configDir: string): ProviderKit {
  let replaced = false;
  const signInReplaced = () => {
    replaced = true;
  };

  const checked = remembered(Infinity, async (version: string) => {
    if (await passes(configDir, version)) return;
    throw notReady(
      `prg could not confirm that this version of agy (${version}) runs without tools. The other writers still work.`,
    );
  });

  async function ready(access: Access): Promise<void> {
    if (access === "plan" && replaced) throw notReady(SIGN_IN_REPLACED);
    if (access === "key" && geminiKey() === undefined) throw new ModelRefusal("no_key", NO_KEY);
    const version = await withHome("key", async (run, home) => {
      const env = { ...home.env, [KEY_VARIABLE]: undefined };
      const options = { env, limitMs: STATUS_LIMIT_MS, signal: never() };
      const { stdout, ...end } = await run.output(AGY, ["--version"], options);
      endedWell(end);
      return stdout.trim();
    });
    if (!VERSION.test(version)) throw notReady("agy does not name its version, so prg cannot check it.");
    await checked(version);
  }

  function signedIn<T>(access: Access, use: (run: WriterRun, home: AgyHome) => Promise<T>): Promise<T> {
    return withHome(access, async (run, home) => {
      try {
        await requireSignIn(run, home, access, never());
        return await use(run, home);
      } finally {
        if (!(await home.signInKept())) signInReplaced();
      }
    });
  }

  const models = remembered(MODELS_KEPT_MS, (access: Access) => signedIn(access, readModels));

  const view = remembered(VIEW_KEPT_MS, async (access: Access): Promise<AccessView> => {
    const about = { access, ...DESTINATIONS[access] };
    try {
      await ready(access);
      await signedIn(access, async () => undefined);
      return { ...about, ready: true, models: await models(access) };
    } catch (error) {
      if (error instanceof ModelRefusal) return { ...about, ready: false, why: error.message };
      throw error;
    }
  });

  return {
    provider: "antigravity",
    name: PROVIDER_NAMES.antigravity,
    keptTool: KEPT_TOOL,
    destination: async (access) => DESTINATIONS[access],
    access: (access, { again }) => view(access, again || (access === "plan" && replaced)),
    client: (onUsage) => createAgyClient(configDir, { ready, signInReplaced }, onUsage),
  };
}
