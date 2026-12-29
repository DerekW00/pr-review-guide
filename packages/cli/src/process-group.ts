import { spawn, type ChildProcess } from "node:child_process";
import { rmSync } from "node:fs";

const ENDINGS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

export function signalGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

const active = new Set<() => void>();
let attached = false;

const onExit = () => {
  for (const cleanup of active) cleanup();
};

const onSignal = (signal: NodeJS.Signals) => {
  detach();
  const cleanups = [...active];
  active.clear();
  for (const cleanup of cleanups) cleanup();
  process.kill(process.pid, signal);
};

function attach(): void {
  if (attached) return;
  attached = true;
  process.on("exit", onExit);
  for (const each of ENDINGS) process.on(each, onSignal);
}

function detach(): void {
  if (!attached) return;
  attached = false;
  process.off("exit", onExit);
  for (const each of ENDINGS) process.off(each, onSignal);
}

function endWithPrg(child: ChildProcess, folder: string): () => void {
  const cleanup = () => {
    signalGroup(child, "SIGKILL");
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch {
      return;
    }
  };
  active.add(cleanup);
  attach();
  return () => {
    active.delete(cleanup);
    if (active.size === 0) detach();
  };
}

export interface GroupOptions {
  readonly cwd: string;
  readonly folder?: string;
  readonly env: NodeJS.ProcessEnv;
  readonly stderr: "pipe" | "ignore";
}

export function spawnGroup(command: string, args: readonly string[], { cwd, folder = cwd, env, stderr }: GroupOptions) {
  const options = { cwd, env, detached: true };
  const child =
    stderr === "pipe"
      ? spawn(command, args, { ...options, stdio: ["pipe", "pipe", "pipe"] })
      : spawn(command, args, { ...options, stdio: ["pipe", "pipe", "ignore"] });
  return { child, release: endWithPrg(child, folder) };
}
