import {
  accessSync,
  chmodSync,
  constants,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { agentFile } from "./agy-client.js";
import { createAgyKit, offeredTools, runsWithoutTools } from "./agy-kit.js";
import { AGY_KEY } from "./fake-agy.fixtures.js";
import { gather } from "./fake-api.fixtures.js";
import { liveSource, type ModelRequest } from "./model-client.js";
import { startProofServer, type ProofServer } from "./proof-server.js";
import { readSettings } from "./settings.js";
import type { ProviderKit, Writer } from "./writer.js";

const ref = { owner: "octo", repo: "widgets", number: 7 };
const CANARY = "canary-content";

function installed(): string | null {
  const found = (process.env["PATH"] ?? "").split(delimiter).find((folder) => {
    try {
      accessSync(join(folder, "agy"), constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
  return found === undefined ? null : join(found, "agy");
}

const program = installed();

let temp: string;
let server: ProofServer;
let parts: object[];
let kit: ProviderKit;

beforeEach(async () => {
  temp = realpathSync(mkdtempSync(join(tmpdir(), "prg-agy-real-")));
  for (const name of ["bin", "config", "owner", "tmp"]) mkdirSync(join(temp, name));
  parts = [];
  server = await startProofServer(() => {
    const content = { role: "model", parts: [parts.shift() ?? { text: "Hello" }] };
    const usageMetadata = {
      promptTokenCount: 100,
      cachedContentTokenCount: 60,
      candidatesTokenCount: 5,
      thoughtsTokenCount: 7,
    };
    const answer = { candidates: [{ content, index: 0, finishReason: "STOP" }], usageMetadata };
    const body = `data: ${JSON.stringify(answer)}\r\n\r\n`;
    return { status: 200, headers: { "content-type": "text/event-stream" }, body };
  });
  const agy = join(temp, "bin", "agy");
  const origin = `\${GOOGLE_GEMINI_BASE_URL:-${server.origin}}`;
  writeFileSync(agy, `#!/bin/sh\nGOOGLE_GEMINI_BASE_URL="${origin}" exec '${program}' "$@"\n`);
  chmodSync(agy, 0o755);
  writeFileSync(join(temp, "canary.txt"), CANARY);
  writeFileSync(join(temp, "config", "settings.json"), JSON.stringify({ modelRoute: { "octo/widgets": "api" } }));
  vi.stubEnv("PATH", `${join(temp, "bin")}${delimiter}${process.env["PATH"]}`);
  vi.stubEnv("HOME", join(temp, "owner"));
  vi.stubEnv("TMPDIR", join(temp, "tmp"));
  vi.stubEnv("GEMINI_API_KEY", "prg-fake-key");
  vi.stubEnv("NO_PROXY", "127.0.0.1");
  vi.stubEnv("no_proxy", "127.0.0.1");
  kit = createAgyKit(join(temp, "config"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await server.close();
  rmSync(temp, { recursive: true, force: true });
});

async function writer(): Promise<Writer> {
  const view = await kit.access("key", { again: false, settings: await readSettings(join(temp, "config")) });
  const model = view.ready ? view.models[0]?.id : null;
  if (!model) throw new Error(view.ready ? "no model" : view.why);
  return { ...AGY_KEY, model, choice: { ...AGY_KEY.choice, model } };
}

async function ask(text: string, json: z.ZodType | null = null) {
  const configDir = join(temp, "config");
  const request: ModelRequest = {
    kind: "ask",
    system: "SYSTEM-TEXT",
    source: liveSource(await readSettings(configDir), ref, text, configDir, await writer()),
    turns: [],
    effort: "low",
    maxTokens: 8000,
    json,
  };
  return kit.client(() => undefined).call(request, new AbortController().signal);
}

describe.skipIf(program === null)("the installed agy against a server on this machine", { timeout: 30_000 }, () => {
  it("answers a call with the system text, the prompt and only the kept tool in the request", async () => {
    const events = await gather(await ask(`PROMPT-TEXT @${join(temp, "canary.txt")}`));
    expect(events.map(({ type }) => type)).toEqual(["start", "text", "end"]);
    expect(events.at(-1)).toMatchObject({ stop: "end_turn", usage: { input: 40, cacheRead: 60, output: 12 } });
    expect(server.requests).toHaveLength(1);
    const [sent] = server.requests;
    expect(sent?.headers["x-goog-api-key"]).toBe("prg-fake-key");
    expect(sent?.headers.authorization).toBeUndefined();
    expect(offeredTools(sent?.json)).toEqual(["manage_task"]);
    expect(sent?.text).toContain("SYSTEM-TEXT");
    expect(sent?.text).toContain("PROMPT-TEXT");
    expect(sent?.text).not.toContain(CANARY);
    expect(readdirSync(join(temp, "owner"))).toEqual([]);
    expect(readdirSync(join(temp, "tmp"))).toEqual([]);
  });

  it("gives the object of the finish tool when a schema is used", async () => {
    parts = [{ functionCall: { name: "finish", args: { word: "ok" } } }];
    const events = await gather(await ask("PROMPT-TEXT", z.strictObject({ word: z.string() })));
    expect(events.at(-1)).toMatchObject({ type: "end", stop: "end_turn", text: '{"word":"ok"}' });
    expect(offeredTools(server.requests[0]?.json)).toEqual(["finish", "manage_task"]);
  });

  it.each([
    ["read_file", { path: "canary.txt" }],
    ["run_command", { command: "cat canary.txt" }],
    ["manage_task", { Action: "list" }],
  ])("ends when the model asks for %s, and no file content leaves", async (name, args) => {
    parts = [{ functionCall: { name, args } }];
    await expect(gather(await ask("PROMPT-TEXT"))).rejects.toMatchObject({
      code: "api_error",
      message: expect.stringContaining("does not allow"),
    });
    expect(server.requests.some(({ text }) => text.includes(CANARY))).toBe(false);
  });

  it("does not pass the tool check when the names in the agent file stop working", async () => {
    const drifted = (system: string, withSchema: boolean) =>
      agentFile(system, withSchema).replace("excludeDefaultComponents", "oldName").replace("tools", "oldTools");
    expect(await runsWithoutTools(drifted)).toBe(false);
    expect(await runsWithoutTools()).toBe(true);
  });
});
