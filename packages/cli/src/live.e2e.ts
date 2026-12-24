import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AskFrame, GuideFrame, PartKey, UnitView } from "@prg/core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CANARY, end, start, startFakeApi, stream, text, type FakeApi } from "./fake-api.fixtures.js";
import { cliStart, cliText, fakeCli } from "./fake-cli.fixtures.js";
import { partOf, wireOf, writtenGuide } from "./live-desk.fixtures.js";
import { changedLines, fakeGh, leakedLines, startOpen, type Served } from "./served.fixtures.js";
import { CLAUDE_KEY, CLAUDE_PLAN } from "./writers.fixtures.js";

const UNIT = "better-auth/better-auth#13095";
const REPOSITORY = "better-auth/better-auth";

let root: string;
let configDir: string;
let records: string;
let marker: string;
let api: FakeApi;
let served: Served;

function settings(route: string): void {
  writeFileSync(
    join(configDir, "settings.json"),
    JSON.stringify({ recordDirs: { [REPOSITORY]: records }, modelRoute: { [REPOSITORY]: route } }),
  );
}

async function framesOf<Frame>(response: Response): Promise<Frame[]> {
  expect(response.status).toBe(200);
  return (await response.text()).trimEnd().split("\n").map((line) => JSON.parse(line) as Frame);
}

function ask(part: PartKey, thread: string | null, question: string): Promise<Response> {
  return served.post("/api/model/ask", { ref: UNIT, thread, part, scope: "file", question, writer: CLAUDE_KEY.choice });
}

async function unit(): Promise<UnitView> {
  return (await (await served.get(`/api/unit?ref=${encodeURIComponent(UNIT)}`)).json()) as UnitView;
}

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "prg-live-e2e-"));
  configDir = join(root, "config");
  records = join(root, "records");
  mkdirSync(configDir);
  settings("agent");
  api = await startFakeApi();
  const gh = fakeGh(root);
  marker = gh.marker;
  const others = Object.entries(gh.env).filter(([name]) => !name.startsWith("ANTHROPIC_"));
  served = await startOpen([UNIT, "--fixtures", "fixtures", "--config-dir", configDir], {
    ...Object.fromEntries(others),
    ANTHROPIC_BASE_URL: api.origin,
    ANTHROPIC_CONFIG_DIR: configDir,
    ANTHROPIC_API_KEY: CANARY,
  });
});

afterAll(async () => {
  await served?.stop();
  await api?.close();
  rmSync(root, { recursive: true, force: true });
});

describe("live questions and guides of the built tool on fixtures", () => {
  it("answers, follows up and writes a guide only while the route is api, and keeps no text", async () => {
    const part = partOf(await unit(), "jwt/adapter.ts");
    const off = await ask(part, null, "Why?");
    expect(off.status).toBe(409);
    expect(await off.json()).toMatchObject({ code: "route_off" });
    expect(api.calls).toHaveLength(0);

    settings("api");
    expect((await unit()).model).toMatchObject({ hunks: 21, host: new URL(api.origin).host });
    api.answer(stream(start(), text(0, "It reads ANSWER-CANARY [h", "2:1]. ", "This is approved."), end("end_turn")));
    const first = await framesOf<AskFrame>(await ask(part, null, "What is QUESTION-CANARY?"));
    expect(first.map(({ type }) => type)).toEqual(["sent", "text", "cite", "text", "removed", "done"]);
    const [sent] = first;
    if (sent?.type !== "sent") throw new Error("no sent frame");
    api.answer(stream(start(), text(0, "Yes."), end("end_turn")));
    const second = await framesOf<AskFrame>(await ask(part, sent.thread, "And then?"));
    expect(second[0]).toMatchObject({ thread: sent.thread, turn: 2, hunks: 3, listedOnly: 18 });

    const written = writtenGuide();
    api.answer(stream(start(), text(0, wireOf(written)), end("end_turn")));
    const guide = await framesOf<GuideFrame>(
      await served.post("/api/model/guide", { ref: UNIT, regenerate: false, writer: CLAUDE_KEY.choice }),
    );
    expect(guide.at(-1)).toMatchObject({ type: "done", cached: false });
    const refresh = { ref: UNIT, action: { action: "refresh" } };
    const opened = (await (await served.post("/api/unit/actions", refresh)).json()) as UnitView;
    expect(opened.guide).toMatchObject({ state: "open", summary: written.summary, origin: { route: "api" } });

    settings("off");
    expect((await ask(part, sent.thread, "Still?")).status).toBe(409);
    expect(api.calls).toHaveLength(3);

    const kept = readdirSync(root, { recursive: true, encoding: "utf8" })
      .map((name) => join(root, name))
      .filter((path) => statSync(path).isFile())
      .map((path) => readFileSync(path, "utf8"));
    for (const each of [...kept, served.stdout()]) {
      expect(each).not.toMatch(/ANSWER-CANARY|QUESTION-CANARY|sk-ant-CANARY/);
      expect(leakedLines(each, changedLines("fixtures"))).toEqual([]);
    }
    expect(existsSync(marker)).toBe(false);
  });
});

describe("a guide from Claude Code while prg ends", () => {
  it.each(["hang", "ignore-stop"] as const)("does not go on without prg: %s", async (then) => {
    const home = mkdtempSync(join(tmpdir(), "prg-cli-e2e-"));
    const cli = fakeCli(home);
    cli.wrap();
    cli.answer({ lines: [cliStart(), cliText("{")], then });
    writeFileSync(
      join(home, "settings.json"),
      JSON.stringify({ recordDirs: { [REPOSITORY]: join(home, "records") }, modelRoute: { [REPOSITORY]: "cli" } }),
    );
    const prg = await startOpen([UNIT, "--fixtures", "fixtures", "--config-dir", home], { ...process.env, PATH: cli.path });
    try {
      await prg.post("/api/model/guide", { ref: UNIT, regenerate: false, writer: CLAUDE_PLAN.choice });
      expect(cli.running()).not.toEqual([]);
      await prg.stop();
      await vi.waitFor(() => expect(cli.running()).toEqual([]), 5000);
      expect(cli.calls().map(({ cwd }) => existsSync(cwd))).toEqual([false]);
    } finally {
      await prg.stop();
      cli.clear();
      rmSync(home, { recursive: true, force: true });
    }
  });
});
