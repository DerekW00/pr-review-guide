import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TokenUsage } from "@prg/core";
import { vi } from "vitest";
import { createCodexKit } from "./codex-kit.js";
import { CODEX_PLAN, fakeCodex, type FakeCodex } from "./fake-codex.fixtures.js";
import { liveSource, type ModelEvent, type ModelRequest } from "./model-client.js";
import { readSettings } from "./settings.js";
import type { ProviderKit, Writer } from "./writer.js";

export const SENTINEL = "sentinel-key";
const SIGN_IN = "sign-in-sentinel";
const REF = { owner: "octo", repo: "widgets", number: 7 };
const OTHER_VARIABLES = [
  "ANTHROPIC_API_KEY",
  "CODEX_ACCESS_TOKEN",
  "GEMINI_API_KEY",
  "OPENAI_BASE_URL",
  "OPENAI_ORGANIZATION",
  "UNKNOWN_NAME",
];

export interface Outcome {
  readonly events: readonly ModelEvent[];
  readonly error: unknown;
}

export interface CodexDesk {
  readonly configDir: string;
  readonly owned: string;
  readonly codex: FakeCodex;
  readonly kit: ProviderKit;
  readonly used: readonly TokenUsage[];
  route(value: string): void;
  request(extra?: Partial<ModelRequest>, writer?: Writer): Promise<ModelRequest>;
  call(asked: ModelRequest, signal?: AbortSignal): Promise<Outcome>;
  signIn(): string;
  runsLeft(): string[];
  close(): void;
}

export function openCodexDesk(): CodexDesk {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "prg-codex-test-")));
  const [configDir, owned, temp] = ["config", "owned", "temp"].map((name) => join(root, name));
  if (!configDir || !owned || !temp) throw new Error("no folder");
  for (const dir of [configDir, owned, temp]) mkdirSync(dir);
  writeFileSync(join(owned, "auth.json"), SIGN_IN);
  const codex = fakeCodex(root);
  vi.stubEnv("PATH", codex.path);
  vi.stubEnv("HOME", root);
  vi.stubEnv("TMPDIR", temp);
  vi.stubEnv("CODEX_HOME", owned);
  vi.stubEnv("CODEX_API_KEY", undefined);
  vi.stubEnv("OPENAI_API_KEY", undefined);
  vi.stubEnv("CODEX_CA_CERTIFICATE", undefined);
  for (const name of OTHER_VARIABLES) vi.stubEnv(name, SENTINEL);
  const used: TokenUsage[] = [];
  const kit = createCodexKit(configDir);
  const desk: CodexDesk = {
    configDir,
    owned,
    codex,
    kit,
    used,
    route: (value) =>
      writeFileSync(join(configDir, "settings.json"), JSON.stringify({ modelRoute: { "octo/widgets": value } })),
    async request(extra = {}, writer = CODEX_PLAN) {
      return {
        kind: "ask",
        system: "You answer.",
        source: liveSource(await readSettings(configDir), REF, "DIFF", configDir, writer),
        turns: [{ role: "user", text: "What does it do?" }],
        effort: "low",
        maxTokens: 8000,
        json: null,
        ...extra,
      };
    },
    async call(asked, signal = new AbortController().signal) {
      const events: ModelEvent[] = [];
      try {
        for await (const event of kit.client((usage) => used.push(usage)).call(asked, signal)) events.push(event);
        return { events, error: null };
      } catch (error) {
        return { events, error };
      }
    },
    signIn: () => readFileSync(join(owned, "auth.json"), "utf8"),
    runsLeft: () => readdirSync(temp).filter((name) => name.startsWith("prg-writer-")),
    close() {
      codex.clear();
      vi.unstubAllEnvs();
      rmSync(root, { recursive: true, force: true });
    },
  };
  desk.route("cli");
  return desk;
}

export function unchangedSignIn(desk: CodexDesk): boolean {
  return desk.signIn() === SIGN_IN;
}
