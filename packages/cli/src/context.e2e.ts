import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { UnitView } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alive, fakeProgram, killAll, type FakeProgram } from "./context-program.fixtures.js";
import { fakeGh, prg, repo, startOpen, type Served } from "./served.fixtures.js";

const UNIT = "better-auth/better-auth#13095";
const REPOSITORY = "better-auth/better-auth";
const SENTINELS = /BODY-SENTINEL|OUTPUT-SENTINEL|ERROR-SENTINEL/;
const CONTEXT = `/api/unit/context?ref=${encodeURIComponent(UNIT)}`;

const REPLY = {
  version: 1,
  sections: [
    {
      title: "Ticket",
      source: "notes",
      items: [{ text: "OUTPUT-SENTINEL", links: [{ label: "page", url: "https://example.com/1" }] }],
    },
  ],
  notes: [],
};

const ONCE = `
const { existsSync, writeFileSync } = require("node:fs");
given(() => {
  if (existsSync(__filename + ".ran")) {
    process.stderr.write("ERROR-SENTINEL\\n");
    process.exitCode = 1;
    return;
  }
  writeFileSync(__filename + ".ran", "");
  process.stderr.write("ERROR-SENTINEL\\n");
  process.stdout.write(${JSON.stringify(JSON.stringify(REPLY))});
});`;

let root: string;
let programs: string;
let configDir: string;
let records: string;
let fixtures: string;
let env: NodeJS.ProcessEnv;
let program: FakeProgram;
let served: Served | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prg-context-e2e-"));
  programs = mkdtempSync(join(tmpdir(), "prg-context-e2e-programs-"));
  configDir = join(root, "config");
  records = join(root, "records");
  mkdirSync(configDir);
  fixtures = join(programs, "fixtures");
  cpSync(join(repo, "fixtures"), fixtures, { recursive: true });
  for (const name of ["stack-bottom-auth", "stack-top"]) {
    const path = join(fixtures, "prs", `${name}.json`);
    const pr = JSON.parse(readFileSync(path, "utf8")) as object;
    writeFileSync(path, JSON.stringify({ ...pr, body: "Why: BODY-SENTINEL" }));
  }
  env = { ...fakeGh(root).env, ANTHROPIC_API_KEY: "sk-ant-CANARY" };
  served = undefined;
});

afterEach(async () => {
  await served?.stop();
  killAll(program);
  rmSync(root, { recursive: true, force: true });
  rmSync(programs, { recursive: true, force: true });
});

async function open(body: string): Promise<Served> {
  program = fakeProgram(programs, body);
  writeFileSync(
    join(configDir, "settings.json"),
    JSON.stringify({
      recordDirs: { [REPOSITORY]: records },
      modelRoute: { [REPOSITORY]: "agent" },
      contextCommand: { [REPOSITORY]: { command: [program.path] } },
    }),
  );
  served = await startOpen([UNIT, "--fixtures", fixtures, "--config-dir", configDir], env);
  return served;
}

describe("the context command of the built tool on fixtures", () => {
  it("gets the pull request text on stdin only, and nothing of it or of its output is kept", async () => {
    const page = await open(ONCE);
    const view: UnitView = JSON.parse(await (await page.get(`/api/unit?ref=${encodeURIComponent(UNIT)}`)).text());
    expect(view.about?.command).toMatchObject({ state: "set", name: "program" });
    expect(JSON.stringify(view.about?.descriptions)).toContain("BODY-SENTINEL");
    await page.post("/api/unit/actions", { ref: UNIT, action: { action: "opened" } });
    const first = await (await page.get(`${CONTEXT}&again=0`)).json();
    expect(first).toMatchObject({ state: "ok", sections: [{ items: [{ text: "OUTPUT-SENTINEL" }] }] });
    const second = await (await page.get(`${CONTEXT}&again=1`)).json();
    expect(second).toMatchObject({ state: "failed", reason: "exit", detail: "ERROR-SENTINEL" });

    const [call] = program.calls();
    expect(call?.input).toContain("BODY-SENTINEL");
    expect(call?.args).toEqual([]);
    expect(call?.variables).not.toContain("ANTHROPIC_API_KEY");

    const source = await prg(["guide", "export", UNIT, "--fixtures", fixtures, "--config-dir", configDir], env);
    await page.stop();
    const kept = readdirSync(root, { recursive: true, encoding: "utf8" })
      .map((name) => join(root, name))
      .filter((path) => statSync(path).isFile())
      .map((path) => readFileSync(path, "utf8"));
    expect(readdirSync(records).length).toBeGreaterThan(0);
    expect(source).toContain("BODY-SENTINEL");
    expect(source).not.toMatch(/OUTPUT-SENTINEL|ERROR-SENTINEL/);
    for (const each of [...kept, page.stdout(), page.stderr()]) expect(each).not.toMatch(SENTINELS);
  });

  it("does not go on without prg", async () => {
    const page = await open(`given(() => { helper(false); hang(); });`);
    const asked = page.get(`${CONTEXT}&again=0`).catch(() => null);
    await vi.waitFor(() => expect(program.pids()).toHaveLength(2), 10_000);
    await page.stop();
    await asked;
    await vi.waitFor(() => expect(program.pids().filter(alive)).toEqual([]), 5000);
    expect(program.calls().map(({ cwd }) => existsSync(cwd))).toEqual([false]);
  });
});
