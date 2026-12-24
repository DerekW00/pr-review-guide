import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { repo } from "./served.fixtures.js";

const main = join(repo, "packages/cli/dist/main.js");
let config: string;
let port: number;
let child: ChildProcess | undefined;

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  probe.close();
  if (address === null || typeof address === "string") throw new Error("no port");
  return address.port;
}

beforeEach(async () => {
  config = mkdtempSync(join(tmpdir(), "prg-serve-"));
  port = await freePort();
  writeFileSync(join(config, "settings.json"), JSON.stringify({ port }));
});

async function stop(): Promise<void> {
  if (child === undefined) return;
  const ended = once(child, "exit");
  child.kill();
  await ended;
  child = undefined;
}

afterEach(async () => {
  await stop();
  rmSync(config, { recursive: true, force: true });
});

async function serve(): Promise<string> {
  child = spawn(process.execPath, [main, "serve", "--fixtures", "fixtures", "--config-dir", config], { cwd: repo });
  if (!child.stdout) throw new Error("no output");
  const [said] = await once(child.stdout, "data");
  return String(said);
}

function url(...target: readonly string[]): string {
  return execFileSync(process.execPath, [main, "url", ...target, "--config-dir", config], { encoding: "utf8", stdio: "pipe" }).trim();
}

function queue(token: string): Promise<Response> {
  return fetch(`http://127.0.0.1:${port}/api/queue`, { headers: { "x-prg-token": token } });
}

it("keeps one address over a restart and never prints the token in its log", async () => {
  expect(() => url()).toThrow("has not run yet");
  const said = await serve();
  const address = url();
  const token = new URLSearchParams(new URL(address).hash.slice(1)).get("token") ?? "";
  expect(address).toBe(`http://127.0.0.1:${port}/#token=${token}`);
  expect(said).toContain(`http://127.0.0.1:${port}`);
  expect(said).not.toContain(token);
  expect((await queue(token)).status).toBe(200);
  expect((await queue("x".repeat(43))).status).toBe(401);

  await stop();
  await serve();
  expect(url()).toBe(address);
  expect((await queue(token)).status).toBe(200);
  expect(url("study")).toBe(`${address}&study`);
  expect(url("octo/widgets#7")).toBe(`${address}&unit=octo%2Fwidgets%237`);
});

it("refuses to stay on without a fixed port", () => {
  writeFileSync(join(config, "settings.json"), "{}");
  expect(() => execFileSync(process.execPath, [main, "serve", "--config-dir", config], { stdio: "pipe" })).toThrow('"port" is not set');
});
