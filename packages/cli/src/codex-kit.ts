import { createHash, randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PROVIDER_NAMES, type Access, type AccessView, type ModelChoice } from "@prg/core";
import { z } from "zod";
import {
  argsOf,
  CODEX,
  createCodexClient,
  keyInUse,
  modelChoices,
  NO_TOOLS,
  privateHome,
  readCatalog,
  readyCodex,
  STATUS_LIMIT_MS,
  stepOf,
  writeCallFiles,
  type CodexGuards,
  type CodexStep,
} from "./codex-client.js";
import { ModelRefusal } from "./model-failure.js";
import { startProofServer, type ProofAnswer, type ProofReply, type ProofRequest } from "./proof-server.js";
import type { Destination, ProviderKit } from "./writer.js";
import { createRun, jsonOf } from "./writer-run.js";

export const WRITER_CHECKS_FILE = "writer-checks.json";
const KEPT_TOOL = "Codex keeps one tool that prg cannot remove, a question to you. It fails here.";
const OFFERED = ["request_user_input"] as const;
const READY_MS = 60_000;
const MODELS_MS = 10 * 60_000;
const FAKE_KEY = "prg-tool-check";
const Proven = z.object({ word: z.string() });

const CHECKED = createHash("sha256")
  .update(JSON.stringify([argsOf("", { model: "", effort: "low", schema: true }), NO_TOOLS, OFFERED]))
  .digest("hex");

const Checks = z.looseObject({ codex: z.record(z.string(), z.string()).catch({}).default({}) });
type Checks = z.infer<typeof Checks>;

const Tool = z.object({
  type: z.string(),
  name: z.string().optional(),
  get tools() {
    return z.array(Tool).nullish();
  },
});
type Tool = z.infer<typeof Tool>;
const Asked = z.object({
  tools: Tool.shape.tools,
  input: z.array(z.looseObject({ tools: Tool.shape.tools })),
});

export interface CodexProof {
  readonly requests: readonly ProofRequest[];
  readonly steps: readonly CodexStep[];
}

function sse(...events: readonly ({ readonly type: string } & Record<string, unknown>)[]): ProofReply {
  const body = events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join("");
  return { status: 200, headers: { "content-type": "text/event-stream" }, body };
}

export function codexReply(item: object): ProofReply {
  const usage = {
    input_tokens: 1,
    input_tokens_details: { cached_tokens: 0 },
    output_tokens: 1,
    output_tokens_details: { reasoning_tokens: 0 },
    total_tokens: 2,
  };
  return sse(
    { type: "response.created", response: { id: "proof" } },
    { type: "response.output_item.done", output_index: 0, item },
    { type: "response.completed", response: { id: "proof", usage } },
  );
}

export function codexMessage(text: string): ProofReply {
  const content = [{ type: "output_text", text }];
  return codexReply({ type: "message", id: "message", role: "assistant", content });
}

function namesOf(tools: readonly Tool[] | null | undefined): string[] {
  return (tools ?? []).flatMap(({ type, name, tools: inside }) => (inside ? namesOf(inside) : [name ?? type]));
}

export function offeredTools({ json }: ProofRequest): string[] | null {
  const asked = Asked.safeParse(json);
  if (!asked.success) return null;
  return [asked.data, ...asked.data.input].flatMap(({ tools }) => namesOf(tools));
}

export async function proveCodex(prompt: string, answer: ProofAnswer, signal: AbortSignal): Promise<CodexProof> {
  const run = await createRun();
  const server = await startProofServer(answer);
  try {
    const env = { ...(await privateHome(run, FAKE_KEY)), NO_PROXY: "127.0.0.1", no_proxy: "127.0.0.1" };
    const catalog = await readCatalog(run, { ...env, CODEX_API_KEY: undefined }, signal);
    const [first] = modelChoices(catalog, "key");
    if (!first?.id) return { requests: [], steps: [] };
    await writeCallFiles(run, catalog, { system: "You answer.", json: Proven });
    const baseUrl = `openai_base_url="${server.origin}/v1"`;
    const args = argsOf(run.dir, { model: first.id, effort: first.efforts[0] ?? "low", schema: true }, [baseUrl]);
    const child = run.start(CODEX, args, { env, input: prompt, limitMs: STATUS_LIMIT_MS, signal });
    const steps: CodexStep[] = [];
    for await (const line of child.lines) {
      const step = stepOf(line);
      if (step !== null) steps.push(step);
    }
    await child.ended;
    return { requests: [...server.requests], steps };
  } finally {
    await run.remove();
    await server.close();
  }
}

async function offersNoTools(signal: AbortSignal): Promise<boolean> {
  const [asked, secret, word] = [randomUUID(), randomUUID(), randomUUID()];
  const files = await createRun();
  try {
    const canary = join(files.dir, "canary.txt");
    await writeFile(canary, secret);
    const answer = JSON.stringify({ word });
    const { requests, steps } = await proveCodex(`${asked} @${canary}`, () => codexMessage(answer), signal);
    const calls = requests.filter(({ text }) => text.includes(asked));
    return (
      calls.length > 0 &&
      calls.every((call) => offeredTools(call)?.join() === OFFERED.join()) &&
      requests.every(({ text }) => !text.includes(secret)) &&
      steps.some((step) => step.type === "answer" && step.text === answer) &&
      steps.some(({ type }) => type === "completed") &&
      steps.every(({ type }) => type !== "not_allowed")
    );
  } finally {
    await files.remove();
  }
}

async function readChecks(configDir: string): Promise<Checks> {
  const text = await readFile(join(configDir, WRITER_CHECKS_FILE), "utf8").catch(() => "");
  return Checks.safeParse(jsonOf(text)).data ?? { codex: {} };
}

async function keepCheck(configDir: string, version: string): Promise<void> {
  const checks = await readChecks(configDir);
  const path = join(configDir, WRITER_CHECKS_FILE);
  const draft = `${path}.${randomUUID()}.tmp`;
  await mkdir(configDir, { recursive: true });
  try {
    await writeFile(draft, JSON.stringify({ ...checks, codex: { ...checks.codex, [version]: CHECKED } }), { mode: 0o600 });
    await chmod(draft, 0o600);
    await rename(draft, path);
  } finally {
    await rm(draft, { force: true });
  }
}

function notConfirmed(version: string): ModelRefusal {
  return new ModelRefusal(
    "writer_not_ready",
    `prg could not confirm that this version of codex (${version}) runs without tools. The other writers still work.`,
  );
}

function destinationOf(access: Access): Destination {
  if (access === "plan") return { goesTo: "OpenAI, through your Codex sign-in", paidBy: "your Codex sign-in" };
  const name = keyInUse()?.name;
  return { goesTo: "OpenAI", paidBy: `the key in ${name ?? "CODEX_API_KEY or OPENAI_API_KEY"}` };
}

interface Kept<T> {
  readonly at: number;
  readonly value: T;
}

function isFresh<T>(kept: Kept<T> | undefined, forMs: number): kept is Kept<T> {
  return kept !== undefined && Date.now() - kept.at < forMs;
}

export function createCodexKit(configDir: string): ProviderKit {
  const views = new Map<Access, Kept<AccessView>>();
  const lists = new Map<Access, Kept<readonly ModelChoice[]>>();
  let lost = false;

  const guards: CodexGuards = {
    async confirmTools(version, signal) {
      const { codex } = await readChecks(configDir);
      if (codex[version] === CHECKED) return;
      if (!(await offersNoTools(signal))) throw notConfirmed(version);
      await keepCheck(configDir, version);
    },
    signInLost: () => lost,
    loseSignIn() {
      lost = true;
      views.delete("plan");
    },
  };

  async function look(access: Access, again: boolean): Promise<AccessView> {
    const { signal } = new AbortController();
    const shown = { access, ...destinationOf(access) };
    const run = await createRun();
    try {
      const env = await readyCodex(run, access, guards, signal);
      const kept = lists.get(access);
      const fresh = !again && isFresh(kept, MODELS_MS);
      const models = fresh ? kept.value : modelChoices(await readCatalog(run, env, signal), access);
      if (!fresh) lists.set(access, { at: Date.now(), value: models });
      return models.length === 0
        ? { ...shown, ready: false, why: "codex lists no model that prg can use." }
        : { ...shown, ready: true, models };
    } catch (error) {
      if (!(error instanceof ModelRefusal)) throw error;
      return { ...shown, ready: false, why: error.message };
    } finally {
      await run.remove();
    }
  }

  return {
    provider: "codex",
    name: PROVIDER_NAMES.codex,
    keptTool: KEPT_TOOL,
    destination: async (access) => destinationOf(access),
    async access(access, { again }) {
      const kept = views.get(access);
      if (!again && isFresh(kept, READY_MS)) return kept.value;
      const value = await look(access, again);
      views.set(access, { at: Date.now(), value });
      return value;
    },
    client: (onUsage) => createCodexClient(configDir, guards, onUsage),
  };
}
