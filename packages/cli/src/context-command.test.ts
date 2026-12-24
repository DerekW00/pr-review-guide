import { chmodSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ReplyRead } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runContextCommand } from "./context-command.js";
import { alive, fakeProgram, killAll, type FakeProgram } from "./context-program.fixtures.js";

let root: string;
let program: FakeProgram | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prg-context-test-"));
  program = undefined;
});

afterEach(() => {
  if (program) killAll(program);
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const read = (stdout: string): ReplyRead =>
  stdout.startsWith("ok") ? { ok: true, sections: [], notes: [stdout] } : { ok: false, detail: "not JSON" };

const ANSWERED = { state: "ok", sections: [], notes: ["ok"] };

interface Start {
  readonly args?: readonly string[];
  readonly input?: string;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

function start(body: string, { args = [], input = "{}", timeoutMs = 20_000, signal = new AbortController().signal }: Start = {}) {
  program = fakeProgram(root, body);
  return runContextCommand({ command: [program.path, ...args], name: "program", timeoutMs }, input, signal, read);
}

function gone(): Promise<void> {
  return vi.waitFor(() => expect(program?.pids().filter(alive)).toEqual([]), 5000);
}

describe("runContextCommand", () => {
  it("gives the input on stdin and the arguments as typed, in an empty folder that is gone afterwards", async () => {
    const answer = await start(`given(() => process.stdout.write("ok"));`, {
      args: ["a b", "$(touch never)", ";ls"],
      input: '{"body":"INPUT"}',
    });
    expect(answer).toEqual(ANSWERED);
    const [call] = program?.calls() ?? [];
    expect(call).toMatchObject({ args: ["a b", "$(touch never)", ";ls"], files: [], input: '{"body":"INPUT"}' });
    expect(existsSync(call?.cwd ?? root)).toBe(false);
  });

  it("leaves out the model keys and keeps the other variables", async () => {
    const keys = [
      "ANTHROPIC_API_KEY",
      "ANTHROPIC_AUTH_TOKEN",
      "OPENAI_API_KEY",
      "CODEX_API_KEY",
      "GEMINI_API_KEY",
      "GOOGLE_API_KEY",
    ];
    const kept = ["ANTHROPIC_BASE_URL", "CODEX_HOME", "HOME"];
    for (const name of [...keys, ...kept]) vi.stubEnv(name, "x");
    await start(`given(() => process.stdout.write("ok"));`);
    const variables = program?.calls()[0]?.variables ?? [];
    expect(variables.filter((name) => keys.includes(name))).toEqual([]);
    expect(variables).toEqual(expect.arrayContaining(kept));
  });

  it("says that a program is not there", async () => {
    const missing = join(root, "missing");
    const answer = await runContextCommand(
      { command: [missing], name: "missing", timeoutMs: 8000 },
      "{}",
      new AbortController().signal,
      read,
    );
    expect(answer).toEqual({ state: "failed", reason: "not_found", detail: `prg cannot start ${missing} (ENOENT)` });
  });

  it.each([
    [`process.stderr.write("first\\nlast\\u0007 line\\n\\n  \\n"); process.exitCode = 3;`, "last\uFFFD line"],
    [`process.exitCode = 3;`, "the program ended with code 3"],
    [`process.kill(process.pid, "SIGKILL");`, "the program ended with signal SIGKILL"],
    [`process.stderr.write("x".repeat(100000) + "\\n" + "y".repeat(400)); process.exitCode = 1;`, `${"y".repeat(299)}…`],
  ])("says why it ended: %s", async (body, detail) => {
    await expect(start(body)).resolves.toEqual({ state: "failed", reason: "exit", detail });
  });

  it("gives the reason of a reply it cannot read", async () => {
    await expect(start(`process.stdout.write("nothing");`)).resolves.toEqual({
      state: "failed",
      reason: "bad_output",
      detail: "not JSON",
    });
  });

  it("reads all of a long error output without stopping the program", async () => {
    await expect(
      start(`process.stderr.write("e".repeat(2_000_000), () => process.stdout.write("ok"));`),
    ).resolves.toEqual(ANSWERED);
  });

  it("does not mind a program that does not read its input", async () => {
    await expect(start(`process.stdout.write("ok"); process.exit(0);`, { input: "x".repeat(4_000_000) })).resolves.toEqual(
      ANSWERED,
    );
  });

  it("stops a program as soon as its output passes the limit", async () => {
    const answer = await start(`process.stdout.write("o".repeat(262_145)); hang();`);
    expect(answer).toMatchObject({ state: "failed", reason: "too_large" });
    await gone();
  });

  it("takes output up to the limit", async () => {
    const answer = await start(`process.stdout.write("ok" + "o".repeat(262_142));`);
    expect(answer).toMatchObject({ state: "ok" });
  });

  it("kills the program and its children at the deadline", async () => {
    const answer = await start(`helper(false); hang();`, { timeoutMs: 1500 });
    expect(answer).toEqual({ state: "failed", reason: "timeout", detail: "no answer within 1500 ms" });
    expect(program?.pids()).toHaveLength(2);
    await gone();
  });

  it("answers at the deadline while a child outside the group holds the output", async () => {
    await expect(start(`helper(true); hang();`, { timeoutMs: 1500 })).resolves.toMatchObject({ reason: "timeout" });
  });

  it("kills a child that stays in the group after a normal end", async () => {
    await expect(start(`helper(false); process.stdout.write("ok");`)).resolves.toEqual(ANSWERED);
    expect(program?.pids()).toHaveLength(2);
    await gone();
  });

  it("does not wait for a child outside the group after a normal end", async () => {
    await expect(start(`helper(true); process.stdout.write("ok");`)).resolves.toEqual(ANSWERED);
  });

  it("keeps a good answer when the working folder cannot be removed", async () => {
    const answer = await start(`
      const fs = require("node:fs");
      fs.mkdirSync("locked");
      fs.writeFileSync("locked/file", "");
      fs.chmodSync("locked", 0o500);
      given(() => process.stdout.write("ok"));
    `);
    const cwd = program?.calls()[0]?.cwd ?? root;
    chmodSync(join(cwd, "locked"), 0o700);
    rmSync(cwd, { recursive: true, force: true });
    expect(answer).toEqual(ANSWERED);
  });

  it("takes an answer that ends shortly before the deadline while a child outside the group holds the output", async () => {
    const answer = await start(
      `helper(true); process.stdout.write("ok"); setTimeout(() => process.exit(0), Number(process.argv[2]) - Date.now());`,
      { args: [String(Date.now() + 2700)], timeoutMs: 3000 },
    );
    expect(answer).toEqual(ANSWERED);
  });

  it("leaves no listener on prg after a run", async () => {
    const listeners = () => ["exit", "SIGINT", "SIGTERM", "SIGHUP"].map((name) => process.listenerCount(name));
    const before = listeners();
    await start(`given(() => process.stdout.write("ok"));`);
    expect(listeners()).toEqual(before);
  });

  it("kills the program when the caller leaves", async () => {
    const leaving = new AbortController();
    const answer = start(`helper(false); hang();`, { signal: leaving.signal });
    const refused = expect(answer).rejects.toThrow("aborted");
    await vi.waitFor(() => expect(program?.pids()).toHaveLength(2), 10_000);
    leaving.abort();
    await refused;
    await gone();
  });
});
