import { execFile, spawn, type ChildProcessByStdio } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { PrInfo, QueueView, UnitAction, UnitView } from "@prg/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const MAIN = "packages/cli/dist/main.js";
const UNIT = "better-auth/better-auth#13094";
const OPENED = "better-auth/better-auth#13095";
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

let root: string;
let records: string;
let marker: string;
let env: NodeJS.ProcessEnv;
let opened: ChildProcessByStdio<null, Readable, Readable>;
let stdout = "";
let stderr = "";
let url: URL;
let token: string;

function firstLine(): Promise<string> {
  return new Promise((resolve, reject) => {
    opened.stdout.on("data", () => {
      const end = stdout.indexOf("\n");
      if (end >= 0) resolve(stdout.slice(0, end));
    });
    opened.once("error", reject);
    opened.once("exit", (code) => reject(new Error(`open exited with ${code}: ${stderr}`)));
  });
}

async function prg(...args: string[]): Promise<string> {
  const done = await promisify(execFile)(process.execPath, [MAIN, ...args, "--config-dir", root], {
    cwd: repo,
    env,
  });
  return done.stdout;
}

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "prg-e2e-"));
  records = join(root, "records");
  marker = join(root, "gh-was-called");
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "gh"), `#!/bin/sh\n: > '${marker}'\nexit 1\n`);
  chmodSync(join(bin, "gh"), 0o755);
  writeFileSync(
    join(root, "settings.json"),
    JSON.stringify({ recordDirs: { "better-auth/better-auth": records } }),
  );
  env = { ...process.env, HOME: root, PATH: `${bin}${delimiter}${process.env["PATH"]}` };
  opened = spawn(process.execPath, [MAIN, "open", OPENED, "--fixtures", "fixtures", "--config-dir", root], {
    cwd: repo,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  opened.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
  opened.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
  url = new URL(await firstLine());
  token = new URLSearchParams(url.hash.slice(1)).get("token") ?? "";
});

afterAll(() => {
  opened?.kill();
  rmSync(root, { recursive: true, force: true });
});

function get(path: string): Promise<Response> {
  return fetch(new URL(path, url.origin), { headers: { "x-prg-token": token } });
}

async function json<T>(path: string): Promise<T> {
  const response = await get(path);
  expect(response.status).toBe(200);
  return (await response.json()) as T;
}

function act(action: UnitAction): Promise<Response> {
  return fetch(new URL("/api/unit/actions", url.origin), {
    method: "POST",
    headers: { "x-prg-token": token, "content-type": "application/json" },
    body: JSON.stringify({ ref: OPENED, action }),
  });
}

async function done(action: UnitAction): Promise<UnitView> {
  const response = await act(action);
  expect(response.status).toBe(200);
  return (await response.json()) as UnitView;
}

function changedLines(): string[] {
  const folder = join(repo, "fixtures", "prs");
  return readdirSync(folder).flatMap((name) =>
    (JSON.parse(readFileSync(join(folder, name), "utf8")) as PrInfo).files.flatMap((file) =>
      (file.patch ?? "")
        .split("\n")
        .filter((line) => line.startsWith("+") || line.startsWith("-"))
        .map((line) => line.slice(1).trim())
        .filter((line) => line.length >= 12),
    ),
  );
}

function leakedLines(record: string, lines: string[]): string[] {
  return lines.filter((line) => record.includes(line) || record.includes(JSON.stringify(line).slice(1, -1)));
}

describe("the built tool on fixtures", () => {
  it("finds a changed line that a JSON record holds with escapes", () => {
    const line = String.raw`const path = "a\b";`;
    expect(leakedLines(`${JSON.stringify({ note: line })}\n`, [line])).toEqual([line]);
    expect(leakedLines(`- ${line}\n`, [line])).toEqual([line]);
  });

  it("serves the page, records a read and close of a stack, and leaves gh alone", async () => {
    expect(url.href).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#token=/);

    const page = await fetch(new URL("/", url.origin));
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toBe(readFileSync(join(repo, "packages/web/dist/index.html"), "utf8"));
    const named = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(([, path = ""]) => path);
    expect(named.map((path) => path.split(".").at(-1)).sort()).toEqual(["css", "js"]);
    for (const path of named) {
      const file = await fetch(new URL(path, url.origin));
      expect(file.status).toBe(200);
      expect(file.headers.get("content-type")).toBe(
        path.endsWith(".js") ? "text/javascript; charset=utf-8" : "text/css; charset=utf-8",
      );
      expect(file.headers.get("content-security-policy")).toBe(CSP);
    }

    expect((await fetch(new URL("/api/queue", url.origin))).status).toBe(401);
    expect((await json<QueueView>("/api/queue")).items).toHaveLength(5);

    const view = await json<UnitView>(`/api/unit?ref=${encodeURIComponent(OPENED)}`);
    expect(view.id).toBe(UNIT);
    expect(view.layers).toHaveLength(2);
    const stops = view.layers.flatMap((layer) => layer.stops.map((stop) => ({ pr: layer.ref.number, stop })));
    const hunks = stops.flatMap(({ stop }) => stop.hunks);
    expect(hunks).toHaveLength(21);
    expect(hunks.flatMap((hunk) => hunk.threads).map((thread) => thread.line)).toContain(451);

    await done({ action: "opened" });
    for (const { pr, stop } of stops) await done({ action: "shown", pr, stopId: stop.id });
    expect((await act({ action: "close", endState: "can_explain" })).status).toBe(409);
    for (const { part } of hunks) await done({ action: "mark", part, mark: "explained" });
    expect((await done({ action: "close", endState: "can_explain" })).endState).toBe("can_explain");

    const names = ["better-auth__better-auth__13094.jsonl", "better-auth__better-auth__13094.md"];
    expect(readdirSync(records).sort()).toEqual(names);
    const lines = changedLines();
    expect(lines.length).toBeGreaterThan(0);
    for (const name of names) {
      const record = readFileSync(join(records, name), "utf8");
      expect(leakedLines(record, lines)).toEqual([]);
      expect(record).not.toMatch(/\bapprov\w*|\bLGTM\b|\bsafe\b/i);
      expect(record).not.toMatch(/\d\s*%/);
    }

    const after = await json<QueueView>("/api/queue");
    expect(after.items).toHaveLength(4);
    expect(after.closedUnits).toBe(1);

    const today = (await prg("today")).trimEnd().split("\n");
    expect(today).toHaveLength(1);
    expect(JSON.parse(today[0] ?? "")).toMatchObject({
      unitsClosed: { can_explain: 1 },
      promptCompleted: false,
      studyCompleted: false,
    });

    const queued = await prg("queue", "--fixtures", "fixtures");
    expect(queued.split("\n").filter((line) => /^(Skim|Standard|Deep|Critical) /.test(line))).toHaveLength(4);

    expect(stdout).toBe(`${url.href}\n`);
    expect(existsSync(marker)).toBe(false);
  });
});
