import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface ProgramCall {
  readonly args: readonly string[];
  readonly cwd: string;
  readonly files: readonly string[];
  readonly input: string;
  readonly variables: readonly string[];
  readonly pid: number;
}

export interface FakeProgram {
  readonly path: string;
  calls(): ProgramCall[];
  pids(): number[];
}

export function fakeProgram(root: string, body: string, name = "program"): FakeProgram {
  const dir = join(root, `${name}-home`);
  mkdirSync(dir);
  const path = join(dir, name);
  const calls = join(dir, "calls.jsonl");
  const pids = join(dir, "pids");
  writeFileSync(join(dir, "package.json"), '{ "type": "commonjs" }');
  writeFileSync(
    path,
    `#!${process.execPath}
const { spawn } = require("node:child_process");
const { appendFileSync, readdirSync, readFileSync } = require("node:fs");
const started = (pid) => appendFileSync(${JSON.stringify(pids)}, pid + "\\n");
started(process.pid);
const hang = () => setInterval(() => undefined, 1000);
const helper = (detached) => {
  const child = spawn(process.execPath, ["-e", "setInterval(() => undefined, 1000)"], { detached, stdio: ["ignore", 1, 2] });
  started(child.pid);
  child.unref();
};
const record = (input) =>
  appendFileSync(${JSON.stringify(calls)}, JSON.stringify({
    args: process.argv.slice(2),
    cwd: process.cwd(),
    files: readdirSync("."),
    input,
    variables: Object.keys(process.env),
    pid: process.pid,
  }) + "\\n");
const given = (then) => {
  let input = "";
  process.stdin.on("data", (chunk) => (input += chunk));
  process.stdin.on("end", () => {
    record(input);
    then(input);
  });
};
${body}
`,
  );
  chmodSync(path, 0o755);
  const lines = (file: string) => {
    try {
      return readFileSync(file, "utf8").trimEnd().split("\n");
    } catch {
      return [];
    }
  };
  return {
    path,
    calls: () => lines(calls).map((line) => JSON.parse(line) as ProgramCall),
    pids: () => lines(pids).map(Number),
  };
}

export function alive(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

export function killAll({ pids }: FakeProgram): void {
  for (const pid of pids().filter(alive)) process.kill(pid, "SIGKILL");
}
