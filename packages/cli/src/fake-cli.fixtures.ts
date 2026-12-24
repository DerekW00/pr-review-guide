import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { z } from "zod";

const CliCall = z.object({
  args: z.array(z.string()),
  cwd: z.string(),
  files: z.array(z.string()),
  input: z.string(),
  pid: z.int(),
  helper: z.int().nullable(),
  variables: z.array(z.string()),
});
export type CliCall = z.infer<typeof CliCall>;

export interface CliReply {
  readonly lines: readonly object[];
  readonly then?: "hang" | "ignore-stop" | "leave-helper";
  readonly exitCode?: number;
}

export interface FakeCli {
  readonly path: string;
  answer(...replies: readonly CliReply[]): void;
  calls(): CliCall[];
  stopped(): boolean;
  wrap(): void;
  running(): number[];
  clear(): void;
}

export const CLI_USAGE = {
  input_tokens: 120,
  cache_read_input_tokens: 30,
  cache_creation_input_tokens: 40,
  output_tokens: 50,
};

function streamed(event: object): object {
  return { type: "stream_event", event, session_id: "s", parent_tool_use_id: null };
}

export function cliStart(model = "claude-opus-5-6"): object {
  return streamed({ type: "message_start", message: { model, usage: { ...CLI_USAGE, output_tokens: 1 } } });
}

export function cliText(text: string): object {
  return streamed({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } });
}

export function cliJson(partial: string): object {
  return streamed({ type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: partial } });
}

export function cliStop(reason: string): object {
  return streamed({ type: "message_delta", delta: { stop_reason: reason }, usage: { output_tokens: 50 } });
}

export function cliResult(extra: object = {}): object {
  return { type: "result", subtype: "success", is_error: false, usage: CLI_USAGE, ...extra };
}

export function cliFailure(error: string, extra: object = {}): readonly object[] {
  const none = { input_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 0 };
  return [
    { type: "assistant", message: { content: [{ type: "text", text: "SECRET-LINE" }] }, error },
    cliResult({ is_error: true, result: "SECRET-LINE", usage: none, ...extra }),
  ];
}

export function cliAnswer(...parts: readonly string[]): CliReply {
  const lines = [{ type: "system", subtype: "init" }, cliStart(), ...parts.map(cliText), cliStop("end_turn")];
  return { lines: [...lines, cliResult({ result: parts.join("") })] };
}

export function cliObject(json: string): CliReply {
  const half = Math.ceil(json.length / 2);
  const lines = [cliStart(), cliJson(json.slice(0, half)), cliJson(json.slice(half)), cliStop("tool_use")];
  return { lines: [...lines, cliResult({ result: "", structured_output: JSON.parse(json) })] };
}

const SCRIPT = `#!${process.execPath}
const { spawn } = require("node:child_process");
const { appendFileSync, readdirSync, readFileSync, writeFileSync } = require("node:fs");
const root = __dirname;
let input = "";
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const replies = JSON.parse(readFileSync(root + "/replies.json", "utf8"));
  const reply = replies.shift() ?? { lines: [], exitCode: 1 };
  const waits = ["-e", "setInterval(() => undefined, 1000)"];
  const helper =
    reply.then === "leave-helper" ? spawn(process.execPath, waits, { detached: true, stdio: ["ignore", 1, "ignore"] }) : null;
  const variables = Object.keys(process.env).filter((name) => name.startsWith("ANTHROPIC_"));
  const call = {
    args: process.argv.slice(2),
    cwd: process.cwd(),
    files: readdirSync("."),
    input,
    pid: process.pid,
    helper: helper?.pid ?? null,
    variables,
  };
  appendFileSync(root + "/calls.jsonl", JSON.stringify(call) + "\\n");
  writeFileSync(root + "/replies.json", JSON.stringify(replies));
  process.on("SIGTERM", () => {
    writeFileSync(root + "/stopped", "");
    if (reply.then !== "ignore-stop") process.exit(143);
  });
  if (reply.then) setInterval(() => undefined, 1000);
  for (const line of reply.lines) process.stdout.write(JSON.stringify(line) + "\\n");
  process.exitCode = reply.exitCode ?? 0;
});
`;

function alive(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

export function fakeCli(root: string): FakeCli {
  const bin = join(root, "claude-bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "package.json"), '{ "type": "commonjs" }');
  writeFileSync(join(bin, "claude"), SCRIPT);
  chmodSync(join(bin, "claude"), 0o755);
  const calls = join(bin, "calls.jsonl");
  const cli: FakeCli = {
    path: `${bin}${delimiter}${process.env["PATH"]}`,
    answer: (...replies) => writeFileSync(join(bin, "replies.json"), JSON.stringify(replies)),
    calls: () =>
      existsSync(calls)
        ? readFileSync(calls, "utf8")
            .trimEnd()
            .split("\n")
            .map((line) => CliCall.parse(JSON.parse(line)))
        : [],
    stopped: () => existsSync(join(bin, "stopped")),
    wrap() {
      renameSync(join(bin, "claude"), join(bin, "claude-program"));
      writeFileSync(join(bin, "claude"), `#!/bin/sh\n'${join(bin, "claude-program")}' "$@"\nexit $?\n`);
      chmodSync(join(bin, "claude"), 0o755);
    },
    running: () => cli.calls().flatMap(({ pid, helper }) => [pid, helper ?? pid]).filter(alive),
    clear() {
      for (const pid of new Set(cli.running())) process.kill(pid, "SIGKILL");
    },
  };
  cli.answer();
  return cli;
}
