import { execFile, spawn } from "node:child_process";
import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { PrInfo } from "@prg/core";

export const repo = fileURLToPath(new URL("../../../", import.meta.url));
const MAIN = "packages/cli/dist/main.js";

export interface Served {
  readonly url: URL;
  stdout(): string;
  stderr(): string;
  get(path: string): Promise<Response>;
  post(path: string, body: unknown): Promise<Response>;
  stop(): Promise<void>;
}

export function fakeGh(root: string): { env: NodeJS.ProcessEnv; marker: string } {
  const marker = join(root, "gh-was-called");
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "gh"), `#!/bin/sh\n: > '${marker}'\nexit 1\n`);
  chmodSync(join(bin, "gh"), 0o755);
  return { env: { ...process.env, HOME: root, PATH: `${bin}${delimiter}${process.env["PATH"]}` }, marker };
}

export async function startServed(
  command: "open" | "study",
  args: readonly string[],
  env: NodeJS.ProcessEnv,
): Promise<Served> {
  const child = spawn(process.execPath, [MAIN, command, ...args], {
    cwd: repo,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  let stdout = "";
  let stderr = "";
  child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
  const line = await new Promise<string>((resolve, reject) => {
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
      const end = stdout.indexOf("\n");
      if (end >= 0) resolve(stdout.slice(0, end));
    });
    child.once("error", reject);
    child.once("exit", (code) => reject(new Error(`${command} exited with ${code}: ${stderr}`)));
  });
  const url = new URL(line);
  const token = new URLSearchParams(url.hash.slice(1)).get("token") ?? "";
  const headers = { "x-prg-token": token };
  return {
    url,
    stdout: () => stdout,
    stderr: () => stderr,
    get: (path) => fetch(new URL(path, url.origin), { headers }),
    post: (path, body) =>
      fetch(new URL(path, url.origin), {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    stop() {
      child.kill();
      return exited;
    },
  };
}

export function startOpen(args: readonly string[], env: NodeJS.ProcessEnv): Promise<Served> {
  return startServed("open", args, env);
}

export async function prg(args: readonly string[], env: NodeJS.ProcessEnv): Promise<string> {
  const done = await promisify(execFile)(process.execPath, [MAIN, ...args], { cwd: repo, env });
  return done.stdout;
}

export function changedLines(fixtures: string, folder = "prs"): string[] {
  const dir = resolvePath(repo, fixtures, folder);
  return readdirSync(dir).flatMap((name) =>
    (JSON.parse(readFileSync(join(dir, name), "utf8")) as PrInfo).files.flatMap((file) =>
      (file.patch ?? "")
        .split("\n")
        .filter((line) => line.startsWith("+") || line.startsWith("-"))
        .map((line) => line.slice(1).trim())
        .filter((line) => line.length >= 12),
    ),
  );
}

export function leakedLines(record: string, lines: string[]): string[] {
  return lines.filter((line) => record.includes(line) || record.includes(JSON.stringify(line).slice(1, -1)));
}
