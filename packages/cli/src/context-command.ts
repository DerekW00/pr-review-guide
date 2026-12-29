import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CONTEXT_LIMITS, plainLine, readReply, type CommandAnswer, type ReplyRead } from "@prg/core";
import { signalGroup, spawnGroup } from "./process-group.js";
import type { ContextProgram } from "./settings.js";

const LET_GO_AFTER_MS = 500;
const MODEL_KEYS: ReadonlySet<string> = new Set([
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_CUSTOM_HEADERS",
  "ANTHROPIC_IDENTITY_TOKEN",
  "ANTHROPIC_IDENTITY_TOKEN_FILE",
  "OPENAI_API_KEY",
  "CODEX_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
]);

type WithoutKey<Answer> = Answer extends CommandAnswer ? Omit<Answer, "key"> : never;
export type CommandRun = WithoutKey<CommandAnswer>;
type Failure = Extract<CommandRun, { state: "failed" }>;

function failed(reason: Failure["reason"], said: string): CommandRun {
  const line = plainLine(said);
  const detail =
    line.length <= CONTEXT_LIMITS.detail
      ? line
      : `${line.slice(0, CONTEXT_LIMITS.detail - 1).replace(/[\uD800-\uDBFF]$/, "")}…`;
  return { state: "failed", reason, detail };
}

function lastLine(text: string): string | undefined {
  return text
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .findLast((line) => line !== "");
}

function environment(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !MODEL_KEYS.has(name)));
}

function notStarted(program: string, error: unknown): CommandRun {
  const code = error instanceof Error && "code" in error ? ` (${String(error.code)})` : "";
  return failed("not_found", `prg cannot start ${program}${code}`);
}

function run(
  { command: [program, ...args], timeoutMs }: ContextProgram,
  input: string,
  cwd: string,
  signal: AbortSignal,
  read: (stdout: string) => ReplyRead,
): Promise<CommandRun> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const { child, release } = spawnGroup(program, args, { cwd, env: environment(), stderr: "pipe" });
    if (child.pid === undefined) {
      release();
      child.once("error", (error) => resolve(notStarted(program, error)));
      return;
    }
    const output: Buffer[] = [];
    let size = 0;
    let errors = Buffer.alloc(0);
    let letGo: NodeJS.Timeout | undefined;

    const settle = () => {
      clearTimeout(deadline);
      clearTimeout(letGo);
      signal.removeEventListener("abort", leave);
      release();
    };
    const destroy = () => {
      child.stdout.destroy();
      child.stderr?.destroy();
    };
    const kill = () => {
      settle();
      signalGroup(child, "SIGKILL");
      destroy();
    };
    const give = (answer: CommandRun) => {
      kill();
      resolve(answer);
    };
    const leave = () => {
      kill();
      reject(signal.reason);
    };
    const deadline = setTimeout(() => give(failed("timeout", `no answer within ${timeoutMs} ms`)), timeoutMs);
    signal.addEventListener("abort", leave, { once: true });

    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= CONTEXT_LIMITS.stdout) output.push(chunk);
      else give(failed("too_large", `more than ${CONTEXT_LIMITS.stdout} bytes of output`));
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      errors = Buffer.concat([errors, chunk]).subarray(-CONTEXT_LIMITS.stderr);
    });
    child.stdin.on("error", () => undefined);
    child.on("error", () => undefined);
    child.once("exit", () => {
      clearTimeout(deadline);
      signalGroup(child, "SIGKILL");
      letGo = setTimeout(destroy, LET_GO_AFTER_MS);
    });
    child.once("close", (code, ended) => {
      if (code !== 0) {
        const how = code === null ? `signal ${ended}` : `code ${code}`;
        return give(failed("exit", lastLine(errors.toString()) ?? `the program ended with ${how}`));
      }
      const reply = read(Buffer.concat(output).toString());
      give(reply.ok ? { state: "ok", sections: reply.sections, notes: reply.notes } : failed("bad_output", reply.detail));
    });
    child.stdin.end(input);
  });
}

export async function runContextCommand(
  program: ContextProgram,
  input: string,
  signal: AbortSignal,
  read: (stdout: string) => ReplyRead = readReply,
): Promise<CommandRun> {
  const cwd = await mkdtemp(join(tmpdir(), "prg-context-"));
  try {
    return await run(program, input, cwd, signal, read);
  } catch (error) {
    if (signal.aborted) throw error;
    return notStarted(program.command[0], error);
  } finally {
    await rm(cwd, { recursive: true, force: true }).catch(() => undefined);
  }
}
