import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { z } from "zod";
import type { Writer } from "./writer.js";

export const AGY_PLAN: Writer = {
  choice: { provider: "antigravity", access: "plan", model: "gemini-test" },
  model: "gemini-test",
  askEffort: "low",
  guideEffort: "medium",
  goesTo: "Google, through your Antigravity sign-in",
  paidBy: "your Antigravity sign-in",
};

export const AGY_KEY: Writer = {
  ...AGY_PLAN,
  choice: { ...AGY_PLAN.choice, access: "key" },
  goesTo: "Google",
  paidBy: "the key in GEMINI_API_KEY",
};

const AgyCall = z.object({
  kind: z.enum(["version", "status", "models", "proof", "call"]),
  args: z.array(z.string()),
  cwd: z.string(),
  files: z.array(z.string()),
  agent: z.string(),
  links: z.record(z.string(), z.string()),
  input: z.string(),
  pid: z.int(),
  home: z.string(),
  key: z.string().nullable(),
  variables: z.array(z.string()),
});
export type AgyCall = z.infer<typeof AgyCall>;

export interface AgyReply {
  readonly lines: readonly (object | string)[];
  readonly stderr?: string;
  readonly exitCode?: number;
  readonly then?: "hang" | "replace-links";
}

export interface AgyWays {
  readonly version: string;
  readonly planStatus: string;
  readonly keyStatus: string;
  readonly planModels: string;
  readonly keyModels: string;
  readonly extraTools: readonly string[];
  readonly expandsFiles: boolean;
  readonly silent: boolean;
  readonly stuckAt: AgyCall["kind"] | null;
}

export const ACCOUNT = "owner@example.com";
const WAYS: AgyWays = {
  version: "9.8.7",
  planStatus: `Signed in as ${ACCOUNT} (Google OAuth).`,
  keyStatus: "Signed in via Gemini API key (GEMINI_API_KEY).",
  planModels: "gemini-test-high\tGemini Test (High)\ngemini-test-low\tGemini Test (Low)",
  keyModels: "gemini-test-low\tGemini Test (Low)",
  extraTools: [],
  expandsFiles: false,
  silent: false,
  stuckAt: null,
};

export const AGY_USAGE = { input_tokens: 40, output_tokens: 12, thinking_tokens: 7, cache_read_tokens: 60, total_tokens: 52 };
export const AGY_INIT = { event: "init", init: { model: "gemini-test-low", agent: "prgtext", tools: ["run_command"] } };

export function agyStep(step_index: number, step_type: string, extra: object = {}): object {
  return { event: "step_update", step_update: { step_index, state: "DONE", step_type, ...extra } };
}

export function agyText(step_index: number, text_delta: string, extra: object = {}): object {
  return agyStep(step_index, "agent_response", { text_delta, ...extra });
}

export function agyResult(extra: object = {}): object {
  return { event: "result", result: { status: "SUCCESS", response: "", num_turns: 1, usage: AGY_USAGE, ...extra } };
}

export function agyAnswer(...parts: readonly string[]): AgyReply {
  const deltas = parts.map((part, at) => agyText(1, part, at === parts.length - 1 ? { usage: AGY_USAGE } : { state: "ACTIVE" }));
  return { lines: [AGY_INIT, agyStep(0, "user_input"), ...deltas, agyResult({ response: parts.join("") })] };
}

export function agyObject(object: object): AgyReply {
  const text = `${JSON.stringify(object)}\n`;
  const steps = [agyStep(0, "user_input"), agyText(1, text, { usage: AGY_USAGE }), agyStep(2, "finish")];
  return { lines: [AGY_INIT, ...steps, agyResult({ response: text, structured_output: object })] };
}

export function agyFailure(error: string, details: object, exitCode = 3): AgyReply {
  return {
    lines: [
      AGY_INIT,
      agyStep(0, "user_input"),
      agyStep(1, "error_message"),
      agyResult({ status: "ERROR", error, usage: undefined, finished_reason: "error" }),
    ],
    stderr: `error: ${error}\nAGY_ERROR: ${JSON.stringify({ short_error: error, ...details })}\n`,
    exitCode,
  };
}

const SCRIPT = `#!${process.execPath}
const fs = require("node:fs");
const path = require("node:path");
const root = __dirname;
const args = process.argv.slice(2);
const read = (name) => JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));
const ways = read("ways.json");
const base = process.env.GOOGLE_GEMINI_BASE_URL;
const kind = args.includes("--version") ? "version"
  : args.includes("login") ? "status"
  : args.includes("models") ? "models"
  : base ? "proof" : "call";
const withKey = args.includes('{"modelProvider":"gemini"}');
const settings = (args.find((each) => each.startsWith("--gemini_dir=")) ?? "").slice("--gemini_dir=".length);
const signIn = path.join(settings, "antigravity-cli");
const links = {};
if (settings) for (const name of fs.readdirSync(signIn)) links[name] = fs.readlinkSync(path.join(signIn, name));
const agentPath = ".agents/agents/prgtext.md";
const agent = fs.existsSync(agentPath) ? fs.readFileSync(agentPath, "utf8") : "";
let input = "";
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const call = {
    kind, args, cwd: process.cwd(), files: fs.readdirSync("."), agent, links, input, pid: process.pid,
    home: process.env.HOME ?? "", key: process.env.GEMINI_API_KEY ?? null, variables: Object.keys(process.env),
  };
  fs.appendFileSync(path.join(root, "calls.jsonl"), JSON.stringify(call) + "\\n");
  if (kind === ways.stuckAt) return void setInterval(() => undefined, 1000);
  if (kind === "version") return console.log(ways.version);
  if (kind === "status") {
    const status = withKey ? ways.keyStatus : ways.planStatus;
    process.exitCode = status.startsWith("Signed in") ? 0 : 1;
    return console.log(status);
  }
  if (kind === "models") return console.log(withKey ? ways.keyModels : ways.planModels);
  if (kind === "proof") {
    if (ways.silent) return;
    const listed = /tools: \\[(.*)\\]/.exec(agent)[1].split(",").filter(Boolean);
    const names = ["manage_task", ...listed, ...ways.extraTools];
    let text = JSON.parse(input).message.content;
    if (ways.expandsFiles) text += fs.readFileSync(text.split("@")[1], "utf8");
    const body = { contents: [{ parts: [{ text }] }], tools: [{ functionDeclarations: names.map((name) => ({ name })) }] };
    await fetch(base + "/v1beta/models/gemini-test:streamGenerateContent?alt=sse", { method: "POST", body: JSON.stringify(body) });
    return;
  }
  const replies = read("replies.json");
  const reply = replies.shift() ?? { lines: [], exitCode: 1 };
  fs.writeFileSync(path.join(root, "replies.json"), JSON.stringify(replies));
  if (reply.then === "hang") setInterval(() => undefined, 1000);
  if (reply.then === "replace-links") {
    for (const name of Object.keys(links)) {
      fs.rmSync(path.join(signIn, name));
      fs.writeFileSync(path.join(signIn, name), "");
    }
  }
  if (reply.stderr) process.stderr.write(reply.stderr);
  for (const line of reply.lines) process.stdout.write((typeof line === "string" ? line : JSON.stringify(line)) + "\\n");
  process.exitCode = reply.exitCode ?? 0;
});
`;

export interface FakeAgy {
  readonly path: string;
  answer(...replies: readonly AgyReply[]): void;
  behave(ways: Partial<AgyWays>): void;
  calls(kind?: AgyCall["kind"]): AgyCall[];
}

export function fakeAgy(root: string): FakeAgy {
  const bin = join(root, "agy-bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "package.json"), '{ "type": "commonjs" }');
  writeFileSync(join(bin, "agy"), SCRIPT);
  chmodSync(join(bin, "agy"), 0o755);
  const log = join(bin, "calls.jsonl");
  const calls = () =>
    existsSync(log)
      ? readFileSync(log, "utf8")
          .trimEnd()
          .split("\n")
          .map((line) => AgyCall.parse(JSON.parse(line)))
      : [];
  const agy: FakeAgy = {
    path: `${bin}${delimiter}${process.env["PATH"]}`,
    answer: (...replies) => writeFileSync(join(bin, "replies.json"), JSON.stringify(replies)),
    behave: (ways) => writeFileSync(join(bin, "ways.json"), JSON.stringify({ ...WAYS, ...ways })),
    calls: (kind) => calls().filter((call) => kind === undefined || call.kind === kind),
  };
  agy.answer();
  agy.behave({});
  return agy;
}
