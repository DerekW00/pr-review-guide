import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { WriterChoice } from "@prg/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { fakeAgy } from "./fake-agy.fixtures.js";
import { fakeCli, type FakeCli } from "./fake-cli.fixtures.js";
import { codexAnswer, fakeCodex, type FakeCodex } from "./fake-codex.fixtures.js";
import { wireOf, writtenGuide } from "./live-desk.fixtures.js";
import { fakeGh, startOpen, type Served } from "./served.fixtures.js";
import { CLAUDE_PLAN } from "./writers.fixtures.js";

const UNIT = "better-auth/better-auth#13095";
const REPOSITORY = "better-auth/better-auth";
const SENTINEL = "SENTINEL-KEY";
const KEY_VARIABLES = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "CODEX_API_KEY",
  "CODEX_ACCESS_TOKEN",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
] as const;

const Access = z.object({
  access: z.string(),
  ready: z.boolean(),
  models: z.array(z.object({ id: z.string().nullable() })).optional(),
});
const Writers = z.object({
  choice: WriterChoice,
  chosen: z.boolean(),
  confirmed: z.array(z.string()),
  providers: z.array(z.object({ provider: z.string(), keptTool: z.string().nullable(), accesses: z.array(Access) })),
});

let root: string;
let configDir: string;
let temp: string;
let codex: FakeCodex;
let claude: FakeCli;
let served: Served;
const responses: string[] = [];

async function read(response: Response): Promise<{ readonly status: number; readonly text: string }> {
  const text = await response.text();
  responses.push(text, JSON.stringify([...response.headers]));
  return { status: response.status, text };
}

async function post(path: string, body: object): Promise<{ readonly status: number; readonly body: unknown }> {
  const { status, text } = await read(await served.post(path, { ref: UNIT, ...body }));
  return { status, body: JSON.parse(text) };
}

async function guide(body: object): Promise<{ readonly status: number; readonly frames: readonly unknown[] }> {
  const { status, text } = await read(await served.post("/api/model/guide", { ref: UNIT, regenerate: false, ...body }));
  const frames: unknown[] = text.trimEnd().split("\n").map((line) => JSON.parse(line));
  return { status, frames };
}

function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((name) => join(dir, name))
    .filter((path) => statSync(path).isFile())
    .map((path) => readFileSync(path, "utf8"));
}

beforeAll(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "prg-writers-e2e-")));
  configDir = join(root, "config");
  temp = join(root, "temp");
  const signIn = join(root, ".codex");
  for (const dir of [configDir, temp, signIn]) mkdirSync(dir);
  writeFileSync(join(signIn, "auth.json"), "SENTINEL-SIGN-IN");
  writeFileSync(
    join(configDir, "settings.json"),
    JSON.stringify({ recordDirs: { [REPOSITORY]: join(root, "records") }, modelRoute: { [REPOSITORY]: "cli" } }),
  );
  codex = fakeCodex(root);
  claude = fakeCli(root);
  const gh = fakeGh(root).env;
  const fakes = [codex, claude, fakeAgy(root)].map(({ path }) => path.split(delimiter)[0]);
  const others = Object.entries(gh).filter(([name]) => !/^(?:ANTHROPIC|CLAUDE|CODEX|OPENAI|GEMINI|GOOGLE)_/.test(name));
  served = await startOpen([UNIT, "--fixtures", "fixtures", "--config-dir", configDir], {
    ...Object.fromEntries(others),
    ...Object.fromEntries(KEY_VARIABLES.map((name) => [name, SENTINEL])),
    PATH: [...fakes, gh["PATH"]].join(delimiter),
    TMPDIR: temp,
  });
});

afterAll(async () => {
  await served?.stop();
  codex?.clear();
  claude?.clear();
  rmSync(root, { recursive: true, force: true });
});

describe("the choice of a writer in the built tool, with command lines that are all fakes", () => {
  it("asks before a new provider, writes one guide with it, and lets no key out", async () => {
    const before = await read(await served.get(`/api/writers?ref=${encodeURIComponent(UNIT)}&again=0`));
    expect(before.status).toBe(200);
    const view = Writers.parse(JSON.parse(before.text));
    expect(view).toMatchObject({ choice: CLAUDE_PLAN.choice, chosen: false, confirmed: [] });
    expect(view.providers.map(({ provider }) => provider)).toEqual(["claude", "codex", "antigravity"]);
    expect(view.providers.flatMap(({ accesses }) => accesses.map(({ ready }) => ready))).toEqual(Array(6).fill(true));
    const plan = view.providers[1]?.accesses.find(({ access }) => access === "plan");
    const choice = WriterChoice.parse({ provider: "codex", access: "plan", model: plan?.models?.[0]?.id });

    const automatic = await guide({ writer: CLAUDE_PLAN.choice, automatic: true });
    expect(automatic).toMatchObject({ status: 409, frames: [{ code: "writer_not_ready" }] });
    expect(await post("/api/writers", { choice, confirmed: false })).toMatchObject({
      status: 409,
      body: { code: "needs_confirmation" },
    });
    expect(await post("/api/writers", { choice, confirmed: true })).toMatchObject({
      status: 200,
      body: {
        writers: { choice, chosen: true, confirmed: ["codex:plan"] },
        view: { model: { writer: { choice, name: "Codex" }, host: "OpenAI, through your Codex sign-in" } },
      },
    });
    const old = await guide({ writer: CLAUDE_PLAN.choice });
    expect(old).toMatchObject({ status: 409, frames: [{ code: "writer_changed" }] });
    expect(codex.sent()).toEqual([]);

    const written = writtenGuide();
    codex.answer(codexAnswer(wireOf(written)));
    const { status, frames } = await guide({ writer: choice });
    expect(status).toBe(200);
    expect(frames[0]).toMatchObject({ type: "sent", model: choice.model, host: "OpenAI, through your Codex sign-in" });
    expect(frames.at(-1)).toMatchObject({ type: "done", cached: false, model: choice.model });
    expect(await post("/api/unit/actions", { action: { action: "refresh" } })).toMatchObject({
      status: 200,
      body: {
        guide: {
          state: "open",
          summary: written.summary,
          origin: { provider: "codex", access: "plan", route: "cli", model: choice.model },
        },
      },
    });

    const sent = codex.sent();
    expect(sent).toHaveLength(1);
    expect(Object.values(sent[0]?.env ?? {})).not.toContain(SENTINEL);
    expect(claude.calls()).toEqual([]);
    expect(readdirSync(temp).filter((name) => name.startsWith("prg-writer-"))).toEqual([]);
    for (const each of [...responses, served.stdout(), served.stderr(), ...filesIn(configDir)]) {
      expect(each).not.toMatch(/SENTINEL|owner@example\.com/);
    }
  });
});
