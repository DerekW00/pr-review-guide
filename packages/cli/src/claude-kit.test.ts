import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Access, AccessView, TokenUsage } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClaudeKit } from "./claude-kit.js";
import { end, gather, start, startFakeApi, stream, text, useKey, type FakeApi } from "./fake-api.fixtures.js";
import { cliAnswer, fakeCli, PLAN_STATUS, type FakeCli } from "./fake-cli.fixtures.js";
import { liveSource, type ModelRequest } from "./model-client.js";
import { readSettings } from "./settings.js";
import type { ProviderKit, Writer } from "./writer.js";
import { CLAUDE_KEY, CLAUDE_PLAN } from "./writers.fixtures.js";

const ref = { owner: "octo", repo: "widgets", number: 7 };

let configDir: string;
let cli: FakeCli;
let api: FakeApi;
let clock: number;
let kit: ProviderKit;

beforeEach(async () => {
  configDir = mkdtempSync(join(tmpdir(), "prg-claude-kit-"));
  cli = fakeCli(configDir);
  api = await startFakeApi();
  useKey(api.origin, configDir);
  vi.stubEnv("PATH", cli.path);
  const settings = { modelRoute: { "octo/widgets": "cli" }, model: { id: "claude-opus-5-5" } };
  writeFileSync(join(configDir, "settings.json"), JSON.stringify(settings));
  clock = 0;
  kit = createClaudeKit(configDir, () => clock);
});

afterEach(async () => {
  cli.clear();
  vi.unstubAllEnvs();
  await api.close();
  rmSync(configDir, { recursive: true, force: true });
});

async function view(access: Access, again = false): Promise<AccessView> {
  return kit.access(access, { again, settings: await readSettings(configDir) });
}

function idsOf(shown: AccessView): readonly (string | null)[] {
  return shown.ready ? shown.models.map(({ id }) => id) : [];
}

describe("plan access", () => {
  it("is ready with a plan sign-in, and offers the model of the settings and the short names", async () => {
    const shown = await view("plan");
    expect(shown).toMatchObject({
      ready: true,
      goesTo: "Anthropic, through your Claude Code sign-in",
      paidBy: "your Claude Code sign-in",
      models: [{ id: null, label: "claude-opus-5-5" }, {}, {}, {}],
    });
    expect(idsOf(shown)).toEqual([null, "opus", "sonnet", "haiku"]);
    expect(cli.calls()).toEqual([]);
    expect(JSON.stringify(shown)).not.toContain("SECRET-LINE");
  });

  it("is not ready for a helper, and says to use key access", async () => {
    cli.signedIn({ status: { ...PLAN_STATUS, apiKeySource: "apiKeyHelper" } });
    expect(await view("plan")).toMatchObject({ ready: false, why: expect.stringContaining('the access "API key"') });
  });

  it("is checked again after a minute or when the owner asks", async () => {
    cli.signedIn({ status: { loggedIn: false } });
    expect((await view("plan")).ready).toBe(false);
    cli.signedIn({ status: PLAN_STATUS });
    clock = 59_999;
    expect((await view("plan")).ready).toBe(false);
    expect((await view("plan", true)).ready).toBe(true);
    cli.signedIn({ status: { loggedIn: false } });
    clock += 60_000;
    expect((await view("plan")).ready).toBe(false);
    expect(cli.checks()).toHaveLength(3);
  });
});

describe("key access", () => {
  it("names the variable that pays and the host of a gateway, and offers the model of the settings", async () => {
    const shown = await view("key");
    expect(shown).toMatchObject({
      ready: true,
      goesTo: new URL(api.origin).host,
      paidBy: "the key in ANTHROPIC_API_KEY",
    });
    expect(idsOf(shown)).toEqual([null]);
    expect(JSON.stringify(shown)).not.toContain("CANARY");
    vi.stubEnv("ANTHROPIC_BASE_URL", undefined);
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "token-CANARY");
    expect(await view("key")).toMatchObject({ goesTo: "Anthropic", paidBy: "the token in ANTHROPIC_AUTH_TOKEN" });
  });

  it("is not ready without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);
    expect(await view("key")).toMatchObject({ ready: false, why: expect.stringContaining("ANTHROPIC_API_KEY") });
  });

  it("is not ready when a custom header pays instead of the key", async () => {
    vi.stubEnv("ANTHROPIC_CUSTOM_HEADERS", "Authorization: Bearer other-CANARY");
    const shown = await view("key");
    expect(shown).toMatchObject({ ready: false, why: expect.stringContaining("ANTHROPIC_CUSTOM_HEADERS") });
    expect(JSON.stringify(shown)).not.toContain("CANARY");
  });

  it("names the variables of a federation, and not a profile", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);
    vi.stubEnv("ANTHROPIC_FEDERATION_RULE_ID", "rule");
    vi.stubEnv("ANTHROPIC_ORGANIZATION_ID", "organization");
    vi.stubEnv("ANTHROPIC_IDENTITY_TOKEN", "token-CANARY");
    const shown = await view("key");
    expect(shown).toMatchObject({ ready: true, paidBy: "the rule in ANTHROPIC_FEDERATION_RULE_ID" });
    expect(JSON.stringify(shown)).not.toContain("CANARY");
  });

  it("is not ready with a profile that has no sign-in", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);
    mkdirSync(join(configDir, "configs"), { mode: 0o700 });
    const config = JSON.stringify({ authentication: { type: "user_oauth" } });
    writeFileSync(join(configDir, "configs", "default.json"), config, { mode: 0o600 });
    expect(await view("key")).toMatchObject({
      ready: false,
      paidBy: "your Anthropic profile",
      why: expect.stringContaining("ant auth login"),
    });
  });

  it.each(["http://gateway.example.test", "http://api.anthropic.com"])("is not ready without https: %s", async (url) => {
    vi.stubEnv("ANTHROPIC_BASE_URL", url);
    expect(await view("key")).toMatchObject({ ready: false, why: expect.stringContaining("not https") });
  });
});

describe("the destination", () => {
  it.each(["plan", "key"] as const)("of %s is the one of the view, without a command or a request", async (access) => {
    const { goesTo, paidBy } = await kit.destination(access);
    expect(cli.checks()).toEqual([]);
    expect(await view(access)).toMatchObject({ goesTo, paidBy });
    expect(api.calls).toEqual([]);
  });
});

describe("the client", () => {
  async function requestOf(writer: Writer): Promise<ModelRequest> {
    return {
      kind: "ask",
      system: "You answer.",
      source: liveSource(await readSettings(configDir), ref, "DIFF", configDir, writer),
      turns: [{ role: "user", text: "What does it do?" }],
      effort: "low",
      maxTokens: 8000,
      json: null,
    };
  }

  async function send(writer: Writer) {
    const used: TokenUsage[] = [];
    const client = kit.client((usage) => used.push(usage));
    const events = await gather(client.call(await requestOf(writer), new AbortController().signal));
    return { last: events.at(-1), used };
  }

  it("uses the access of the writer, whatever route allows the call", async () => {
    cli.answer(cliAnswer("From the plan."));
    api.answer(stream(start(), text(0, "From the key."), end("end_turn")));
    const plan = await send(CLAUDE_PLAN);
    expect(plan.last).toMatchObject({ type: "end", text: "From the plan." });
    expect(plan.used).not.toEqual([]);
    expect(api.calls).toHaveLength(0);
    const key = await send(CLAUDE_KEY);
    expect(key.last).toMatchObject({ type: "end", text: "From the key." });
    expect(key.used).not.toEqual([]);
    expect(cli.calls()).toHaveLength(1);
  });

  it("checks the sign-in itself, also when the view said ready", async () => {
    expect((await view("plan")).ready).toBe(true);
    cli.signedIn({ status: { loggedIn: false } });
    await expect(send(CLAUDE_PLAN)).rejects.toMatchObject({ code: "writer_not_ready" });
    expect(cli.calls()).toEqual([]);
  });

  it("sends nothing for a writer of another provider", async () => {
    const writer: Writer = { ...CLAUDE_PLAN, choice: { provider: "codex", access: "plan", model: "m" } };
    await expect(send(writer)).rejects.toThrow("another provider");
    expect(cli.checks()).toEqual([]);
    expect(api.calls).toHaveLength(0);
  });
});
