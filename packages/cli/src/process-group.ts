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

function endWithPrg(child: ChildProcess, folder: string): () => void {
  const onExit = () => {
    signalGroup(child, "SIGKILL");
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch {
      return;
    }
  };
  const onSignal = (signal: NodeJS.Signals) => {
    release();
    onExit();
    process.kill(process.pid, signal);
  };
  function release(): void {
    process.off("exit", onExit);
    for (const each of ENDINGS) process.off(each, onSignal);
  }
  process.once("exit", onExit);
  for (const each of ENDINGS) process.once(each, onSignal);
  return release;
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
