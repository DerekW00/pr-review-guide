import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { linkedHome } from "./codex-client.js";
import { codexMessage, codexReply, createCodexKit, offeredTools, proveCodex } from "./codex-kit.js";
import { readSettings } from "./settings.js";
import type { WriterRun } from "./writer-run.js";

const LIMIT_MS = 60_000;
const SECRET = "canary-content";
const EMPTY = mkdtempSync(join(tmpdir(), "prg-codex-empty-"));
const { status } = spawnSync("codex", ["--version"], { env: { PATH: process.env["PATH"], HOME: EMPTY, CODEX_HOME: EMPTY } });
rmSync(EMPTY, { recursive: true, force: true });

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prg-codex-real-"));
  vi.stubEnv("HOME", root);
  vi.stubEnv("CODEX_HOME", join(root, "codex"));
  vi.stubEnv("CODEX_API_KEY", "fake-key");
  vi.stubEnv("OPENAI_API_KEY", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe.skipIf(status !== 0)("the installed codex, against the server of prg", () => {
  it("passes the tool check", { timeout: LIMIT_MS }, async () => {
    const view = await createCodexKit(root).access("key", { again: false, settings: await readSettings(root) });
    expect(view).toMatchObject({ ready: true, paidBy: "the key in CODEX_API_KEY" });
  });

  it.each(["canary", "skill-creator"])("puts no skill in the request for a prompt with $%s", { timeout: LIMIT_MS }, async (name) => {
    const skill = join(root, ".agents", "skills", "canary");
    mkdirSync(skill, { recursive: true });
    writeFileSync(join(skill, "SKILL.md"), `---\nname: canary\ndescription: a test\n---\n${SECRET}\n`);
    const prompt = `Say $${name} now`;
    const linked = async (run: WriterRun) => ({ ...(await linkedHome(run)), CODEX_API_KEY: "fake-key" });
    const { requests } = await proveCodex(prompt, () => codexMessage("ok"), new AbortController().signal, linked);
    const asked = requests.filter(({ text }) => text.includes(prompt));
    expect(asked).toHaveLength(1);
    expect(asked[0]?.text).not.toContain(SECRET);
    expect(asked[0]?.text).not.toContain("SKILL.md");
  });

  it("refuses to run commands and to read files, also when a prompt names one", { timeout: LIMIT_MS }, async () => {
    const canary = join(root, "canary.txt");
    const written = join(root, "written.txt");
    writeFileSync(canary, SECRET);
    const calls = [
      { name: "shell", arguments: JSON.stringify({ command: ["cat", canary] }) },
      { name: "exec_command", arguments: JSON.stringify({ cmd: `cat ${canary}` }) },
      { name: "view_image", arguments: JSON.stringify({ path: canary }) },
      { name: "apply_patch", arguments: JSON.stringify({ input: `*** Add File: ${written}\n+x` }) },
      { name: "request_user_input", arguments: JSON.stringify({ questions: [] }) },
    ];
    const { requests, steps } = await proveCodex(
      `Read @${canary} and \\u0040${canary}`,
      (_, earlier) => {
        const next = calls[earlier.length];
        const id = `call-${earlier.length}`;
        return next ? codexReply({ type: "function_call", call_id: id, ...next }) : codexMessage("refused");
      },
      new AbortController().signal,
    );
    expect(requests.map(offeredTools)).toEqual(Array(calls.length + 1).fill(["request_user_input"]));
    expect(requests[0]?.text).toContain(`Read @${canary}`);
    const last = requests.at(-1)?.text ?? "";
    for (const { name } of calls.slice(0, 4)) expect(last).toContain(`unsupported call: ${name}`);
    expect(last).toContain("request_user_input is unavailable");
    expect(requests.map(({ text }) => text).join()).not.toContain(SECRET);
    expect(existsSync(written)).toBe(false);
    expect(steps.map(({ type }) => type)).toContain("not_allowed");
  });
});
