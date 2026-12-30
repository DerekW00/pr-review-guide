import { chmod, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { isMissingFile } from "./errors.js";
import { signalGroup, spawnGroup } from "./process-group.js";

export const CALL_LIMIT_MS = { guide: 15 * 60_000, ask: 5 * 60_000 } as const;

const KILL_AFTER_MS = 2000;
const LET_GO_AFTER_MS = 500;
const KEPT_ERRORS = 64_000;
const OUTPUT_LIMIT = 16 * 1024 * 1024;
const RUN_PREFIX = "prg-writer-";
const RUN_NAME = /^prg-writer-(\d+)-\w+$/;

const ALLOWED = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TZ",
  "XDG_RUNTIME_DIR",
  "DBUS_SESSION_BUS_ADDRESS",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "all_proxy",
  "no_proxy",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "NODE_EXTRA_CA_CERTS",
  "SystemRoot",
  "WINDIR",
  "COMSPEC",
  "PATHEXT",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "TEMP",
  "TMP",
] as const;

export type AddedVariables = Readonly<Record<string, string | undefined>>;

export function childEnvironment(added: AddedVariables = {}): NodeJS.ProcessEnv {
  const allowed = Object.fromEntries(ALLOWED.map((name) => [name, process.env[name]]));
  return Object.fromEntries(Object.entries({ ...allowed, ...added }).filter(([, value]) => value !== undefined));
}

export interface ChildOptions {
  readonly env?: AddedVariables;
  readonly input?: string;
  readonly limitMs: number;
  readonly signal: AbortSignal;
}

export interface ChildEnd {
  readonly how: "ended" | "stopped" | "timed_out" | "too_large" | "not_found" | "not_started";
  readonly code: number | null;
  readonly stderr: string;
}

export interface RunningChild {
  readonly lines: AsyncIterable<string>;
  readonly ended: Promise<ChildEnd>;
  stop(): void;
}

export interface ChildOutput extends ChildEnd {
  readonly stdout: string;
}

export interface WriterRun {
  readonly dir: string;
  readonly work: string;
  start(command: string, args: readonly string[], options: ChildOptions): RunningChild;
  output(command: string, args: readonly string[], options: ChildOptions): Promise<ChildOutput>;
  remove(): Promise<void>;
}

interface Launched {
  readonly stdout: Readable | null;
  readonly ended: Promise<ChildEnd>;
  stop(): void;
  stopTooLarge(): void;
}

function wasLetGo(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ERR_STREAM_PREMATURE_CLOSE";
}

async function* chunksOf({ stdout, stopTooLarge }: Launched): AsyncGenerator<string> {
  if (stdout === null) return;
  let size = 0;
  try {
    for await (const chunk of stdout.setEncoding("utf8").iterator({ destroyOnReturn: false }) as AsyncIterable<unknown>) {
      const text = String(chunk);
      size += text.length;
      if (size > OUTPUT_LIMIT) return stopTooLarge();
      yield text;
    }
  } catch (error) {
    if (!wasLetGo(error)) throw error;
  } finally {
    if (!stdout.destroyed && !stdout.readableEnded) stdout.resume();
  }
}

export async function* linesOf(chunks: AsyncIterable<string>): AsyncGenerator<string> {
  let pieces: string[] = [];
  for await (const chunk of chunks) {
    const [first = "", ...lines] = chunk.split("\n");
    pieces.push(first);
    for (const line of lines) {
      yield pieces.join("");
      pieces = [line];
    }
  }
  const rest = pieces.join("");
  if (rest !== "") yield rest;
}

export function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const NOT_RUNNING = { stdout: null, stop: () => undefined, stopTooLarge: () => undefined };

function launch(
  command: string,
  args: readonly string[],
  { dir, work }: Pick<WriterRun, "dir" | "work">,
  { env, input = "", limitMs, signal }: ChildOptions,
): Launched {
  if (signal.aborted) {
    return { ...NOT_RUNNING, ended: Promise.resolve({ how: "stopped", code: null, stderr: "" }) };
  }
  const options = { cwd: work, folder: dir, env: childEnvironment(env), stderr: "pipe" } as const;
  const { child, release } = spawnGroup(command, args, options);
  if (child.pid === undefined) {
    release();
    const ended = new Promise<ChildEnd>((resolve) =>
      child.once("error", (error) =>
        resolve({ how: isMissingFile(error) ? "not_found" : "not_started", code: null, stderr: "" }),
      ),
    );
    return { ...NOT_RUNNING, ended };
  }

  let how: ChildEnd["how"] = "ended";
  let stderr = "";
  let gone = false;
  const timers: NodeJS.Timeout[] = [];
  const letGo = () => {
    child.stdout.destroy();
    child.stderr?.destroy();
  };
  const end = (reason: "stopped" | "timed_out" | "too_large") => {
    if (gone && reason === "too_large") how = reason;
    if (gone) return letGo();
    if (how !== "ended") return;
    how = reason;
    signalGroup(child, "SIGTERM");
    timers.push(
      setTimeout(() => signalGroup(child, "SIGKILL"), KILL_AFTER_MS),
      setTimeout(letGo, KILL_AFTER_MS + LET_GO_AFTER_MS),
    );
  };
  const stop = () => end("stopped");
  timers.push(setTimeout(() => end("timed_out"), limitMs));
  signal.addEventListener("abort", stop, { once: true });

  child.on("error", () => undefined);
  child.stdin.on("error", () => undefined);
  child.stderr?.setEncoding("utf8").on("data", (chunk: string) => {
    stderr = `${stderr}${chunk}`.slice(-KEPT_ERRORS);
  });
  const ended = new Promise<ChildEnd>((resolve) => {
    child.once("exit", () => {
      gone = true;
      signalGroup(child, "SIGKILL");
      if (how !== "ended") {
        timers.push(setTimeout(letGo, LET_GO_AFTER_MS));
        return;
      }
      timers.push(
        setInterval(() => {
          if (child.stdout.readableLength === 0) letGo();
        }, LET_GO_AFTER_MS),
      );
    });
    child.once("close", (code) => {
      for (const timer of timers) clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      release();
      resolve({ how, code, stderr });
    });
  });
  child.stdin.end(input);
  return { stdout: child.stdout, ended, stop, stopTooLarge: () => end("too_large") };
}

export async function createRun(): Promise<WriterRun> {
  const dir = await mkdtemp(join(tmpdir(), `${RUN_PREFIX}${process.pid}-`));
  await chmod(dir, 0o700);
  const work = join(dir, "work");
  await mkdir(work);
  const children = new Set<Launched>();

  function launched(command: string, args: readonly string[], options: ChildOptions): Launched {
    const child = launch(command, args, { dir, work }, options);
    children.add(child);
    void child.ended.then(() => children.delete(child));
    return child;
  }

  return {
    dir,
    work,
    start(command, args, options) {
      const child = launched(command, args, options);
      return { lines: linesOf(chunksOf(child)), ended: child.ended, stop: child.stop };
    },
    async output(command, args, options) {
      const child = launched(command, args, options);
      let stdout = "";
      for await (const chunk of chunksOf(child)) stdout += chunk;
      return { ...(await child.ended), stdout };
    },
    async remove() {
      for (const { stop } of children) stop();
      await Promise.all([...children].map(({ ended }) => ended));
      await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
    },
  };
}

function isAlive(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    return !(error instanceof Error && "code" in error && error.code === "ESRCH");
  }
}

export async function sweepRuns(): Promise<void> {
  const root = tmpdir();
  const names = await readdir(root).catch(() => []);
  const left = names.filter((name) => {
    const pid = RUN_NAME.exec(name)?.[1];
    return pid !== undefined && !isAlive(Number(pid));
  });
  await Promise.all(left.map((name) => rm(join(root, name), { recursive: true, force: true }).catch(() => undefined)));
}
