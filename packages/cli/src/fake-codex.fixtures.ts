import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { z } from "zod";
import type { Writer } from "./writer.js";

const CodexCall = z.object({
  args: z.array(z.string()),
  cwd: z.string(),
  files: z.array(z.string()),
  input: z.string(),
  pid: z.int(),
  env: z.record(z.string(), z.string()),
  home: z.record(z.string(), z.string().nullable()),
  given: z.record(z.string(), z.string()),
});
export type CodexCall = z.infer<typeof CodexCall>;

export interface CodexReply {
  readonly lines: readonly (object | string)[];
  readonly then?: "hang" | "replace-sign-in";
  readonly exitCode?: number;
}

export interface FakeCodexState {
  readonly version: string;
  readonly status: { readonly code: number; readonly stderr: string; readonly stdout?: string };
  readonly models: unknown;
  readonly proof: {
    readonly tools?: readonly object[] | null;
    readonly additional: readonly object[];
    readonly then?: "expand" | "no-request" | "other-prompt" | "other-request" | "tool-step";
  };
  readonly stuckAt?: string | undefined;
  readonly replacesAt?: string | undefined;
  readonly replies: readonly CodexReply[];
}

export interface FakeCodex {
  readonly path: string;
  set(state: Partial<FakeCodexState>): void;
  answer(...replies: readonly CodexReply[]): void;
  calls(): CodexCall[];
  sent(): CodexCall[];
  checks(): CodexCall[];
  running(): number[];
  clear(): void;
}

export const CODEX_PLAN: Writer = {
  choice: { provider: "codex", access: "plan", model: "gpt-9-large" },
  model: "gpt-9-large",
  askEffort: "low",
  guideEffort: "medium",
  goesTo: "OpenAI, through your Codex sign-in",
  paidBy: "your Codex sign-in",
};

export const CODEX_KEY: Writer = {
  ...CODEX_PLAN,
  choice: { provider: "codex", access: "key", model: "gpt-9-large" },
  goesTo: "OpenAI",
  paidBy: "the key in OPENAI_API_KEY",
};

function levels(...efforts: readonly string[]): object[] {
  return efforts.map((effort) => ({ effort, description: "…" }));
}

export const CODEX_MODELS = {
  models: [
    {
      slug: "gpt-9-large",
      display_name: "GPT-9 Large",
      visibility: "list",
      supported_in_api: true,
      supported_reasoning_levels: levels("low", "medium", "high", "ultra"),
      shell_type: "unified_exec",
      tool_mode: "code_mode_only",
      multi_agent_version: "v2",
      apply_patch_tool_type: "freeform",
      experimental_supported_tools: ["clock"],
      supports_search_tool: true,
      context_window: 272_000,
    },
    {
      slug: "gpt-9-plan",
      visibility: "list",
      supported_in_api: false,
      supported_reasoning_levels: levels("medium"),
    },
    { slug: "gpt-9-hidden", visibility: "hide", supported_in_api: true, supported_reasoning_levels: levels("low") },
  ],
};

export const KEPT_TOOL = {
  type: "namespace",
  name: "message_user",
  tools: [{ type: "function", name: "request_user_input" }],
};

export const CODEX_USAGE = {
  input_tokens: 100,
  cached_input_tokens: 60,
  cache_write_input_tokens: 0,
  output_tokens: 15,
  reasoning_output_tokens: 5,
};

export const CODEX_BEGUN = [{ type: "thread.started", thread_id: "t" }, { type: "turn.started" }] as const;

export function codexItem(type: string, extra: object = {}): object {
  return { type: "item.completed", item: { id: "item_0", type, ...extra } };
}

export const CODEX_DONE = { type: "turn.completed", usage: CODEX_USAGE };

export function codexAnswer(text: string): CodexReply {
  return { lines: [...CODEX_BEGUN, codexItem("agent_message", { text }), CODEX_DONE] };
}

export function codexFailure(message: string, ...before: readonly string[]): CodexReply {
  const notices = [...before, message].map((each) => ({ type: "error", message: each }));
  return { lines: [...CODEX_BEGUN, ...notices, { type: "turn.failed", error: { message } }], exitCode: 1 };
}

const SCRIPT = `#!${process.execPath}
const { appendFileSync, lstatSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } = require("node:fs");
const { join, dirname } = require("node:path");
const state = JSON.parse(readFileSync(join(__dirname, "state.json"), "utf8"));
const args = process.argv.slice(2);
const home = process.env.CODEX_HOME;
const run = dirname(home);
const print = (line) => process.stdout.write((typeof line === "string" ? line : JSON.stringify(line)) + "\\n");
const item = (value) => print({ type: "item.completed", item: { id: "item_0", ...value } });

function replaceSignIn() {
  if (!lstatSync(join(home, "auth.json"), { throwIfNoEntry: false })) return;
  rmSync(join(home, "auth.json"));
  writeFileSync(join(home, "auth.json"), "{}");
}

async function prove(baseUrl, input) {
  const { tools = null, additional, then } = state.proof;
  if (then === "other-request") {
    const other = { tools: [{ type: "function", name: "shell" }], input: [{ type: "message", role: "user", content: [] }] };
    await (await fetch(baseUrl + "/responses", { method: "POST", body: JSON.stringify(other) })).text();
  }
  if (then === "no-request") return;
  const file = /@(\\S+)/.exec(input)?.[1];
  const text = then === "expand" ? input + readFileSync(file, "utf8") : then === "other-prompt" ? "hello" : input;
  const content = [{ type: "input_text", text }];
  const body = { tools, input: [{ type: "additional_tools", tools: additional }, { type: "message", role: "user", content }] };
  const answer = await (await fetch(baseUrl + "/responses", { method: "POST", body: JSON.stringify(body) })).text();
  const done = answer.split("\\n").filter((line) => line.startsWith("data: ")).map((line) => JSON.parse(line.slice(6)));
  if (then === "tool-step") item({ type: "tool_call", tool: "shell" });
  for (const event of done) if (event.item) item({ type: "agent_message", text: event.item.content[0].text });
  print({ type: "turn.completed", usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1 } });
}

function reply() {
  const [next = { lines: [], exitCode: 1 }, ...replies] = state.replies;
  writeFileSync(join(__dirname, "state.json"), JSON.stringify({ ...state, replies }));
  if (next.then === "replace-sign-in") replaceSignIn();
  if (next.then === "hang") setInterval(() => undefined, 1000);
  process.stderr.write("SECRET-LINE owner@example.com\\n");
  next.lines.forEach(print);
  process.exitCode = next.exitCode ?? 0;
}

let input = "";
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const kept = readdirSync(home).map((name) => {
    const path = join(home, name);
    return [name, lstatSync(path).isSymbolicLink() ? readlinkSync(path) : null];
  });
  const given = args[0] === "exec" ? readdirSync(run).filter((name) => /\\.(md|json)$/.test(name)) : [];
  const call = {
    args,
    cwd: process.cwd(),
    files: readdirSync("."),
    input,
    pid: process.pid,
    env: process.env,
    home: Object.fromEntries(kept),
    given: Object.fromEntries(given.map((name) => [name, readFileSync(join(run, name), "utf8")])),
  };
  appendFileSync(join(__dirname, "calls.jsonl"), JSON.stringify(call) + "\\n");
  if (args[0] === state.stuckAt) return void setInterval(() => undefined, 1000);
  if (args[0] === state.replacesAt) replaceSignIn();
  if (args[0] === "--version") return print("codex-cli " + state.version);
  if (args[0] === "login") {
    process.stdout.write(state.status.stdout ?? "");
    process.stderr.write(state.status.stderr);
    process.exitCode = state.status.code;
    return;
  }
  if (args[0] === "debug") return print(state.models);
  const baseUrl = args.map((arg) => /^openai_base_url="(.*)"$/.exec(arg)?.[1]).find(Boolean);
  if (baseUrl) await prove(baseUrl, input);
  else reply();
});
`;

function alive(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

function isCheck({ args }: CodexCall): boolean {
  return args.some((arg) => arg.startsWith("openai_base_url="));
}

export function fakeCodex(root: string): FakeCodex {
  const bin = join(root, "codex-bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "package.json"), '{ "type": "commonjs" }');
  writeFileSync(join(bin, "codex"), SCRIPT);
  chmodSync(join(bin, "codex"), 0o755);
  const log = join(bin, "calls.jsonl");
  let state: FakeCodexState = {
    version: "9.1.0",
    status: { code: 0, stderr: "Logged in using ChatGPT\n" },
    models: CODEX_MODELS,
    proof: { additional: [KEPT_TOOL] },
    replies: [],
  };
  const codex: FakeCodex = {
    path: `${bin}${delimiter}${process.env["PATH"]}`,
    set(changed) {
      state = { ...state, ...changed };
      writeFileSync(join(bin, "state.json"), JSON.stringify(state));
    },
    answer: (...replies) => codex.set({ replies }),
    calls: () =>
      existsSync(log)
        ? readFileSync(log, "utf8")
            .trimEnd()
            .split("\n")
            .map((line) => CodexCall.parse(JSON.parse(line)))
        : [],
    sent: () => codex.calls().filter((call) => call.args[0] === "exec" && !isCheck(call)),
    checks: () => codex.calls().filter(isCheck),
    running: () =>
      codex
        .calls()
        .map(({ pid }) => pid)
        .filter(alive),
    clear() {
      for (const pid of codex.running()) process.kill(pid, "SIGKILL");
    },
  };
  codex.set({});
  return codex;
}
