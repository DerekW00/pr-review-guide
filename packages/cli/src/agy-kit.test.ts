import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Access } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAgyKit, modelsOf, offeredTools } from "./agy-kit.js";
import { ACCOUNT, AGY_KEY, AGY_PLAN, agyAnswer, fakeAgy, type FakeAgy } from "./fake-agy.fixtures.js";
import { gather } from "./fake-api.fixtures.js";
import { liveSource, type ModelRequest } from "./model-client.js";
import { readSettings } from "./settings.js";
import { checksPath } from "./writer-checks.js";
import type { ProviderKit, Writer } from "./writer.js";

const ref = { owner: "octo", repo: "widgets", number: 7 };
const KEY = "sentinel-key";

let temp: string;
let configDir: string;
let agy: FakeAgy;
let kit: ProviderKit;

beforeEach(() => {
  temp = realpathSync(mkdtempSync(join(tmpdir(), "prg-agy-kit-")));
  configDir = join(temp, "config");
  for (const name of ["config", "tmp", "owner"]) mkdirSync(join(temp, name));
  writeFileSync(join(configDir, "settings.json"), JSON.stringify({ modelRoute: { "octo/widgets": "api" } }));
  agy = fakeAgy(temp);
  vi.stubEnv("PATH", agy.path);
  vi.stubEnv("HOME", join(temp, "owner"));
  vi.stubEnv("TMPDIR", join(temp, "tmp"));
  vi.stubEnv("GEMINI_API_KEY", KEY);
  kit = createAgyKit(configDir);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(temp, { recursive: true, force: true });
});

async function view(access: Access, again = false, from = kit) {
  return from.access(access, { again, settings: await readSettings(configDir) });
}

async function ask(writer: Writer, signal = new AbortController().signal) {
  const request: ModelRequest = {
    kind: "ask",
    system: "You answer.",
    source: liveSource(await readSettings(configDir), ref, "DIFF", configDir, writer),
    turns: [{ role: "user", text: "Why?" }],
    effort: "low",
    maxTokens: 8000,
    json: null,
  };
  return gather(kit.client(() => undefined).call(request, signal));
}

describe("an access", () => {
  it("is ready with the models of that access, and says where the code goes and what pays", async () => {
    expect(await view("plan")).toEqual({
      access: "plan",
      goesTo: "Google, through your Antigravity sign-in",
      paidBy: "your Antigravity sign-in",
      ready: true,
      models: [{ id: "gemini-test", label: "Gemini Test", efforts: ["low", "high"] }],
    });
    expect(await view("key")).toEqual({
      access: "key",
      goesTo: "Google",
      paidBy: "the key in GEMINI_API_KEY",
      ready: true,
      models: [{ id: "gemini-test", label: "Gemini Test", efforts: ["low"] }],
    });
    expect(agy.calls("call")).toEqual([]);
  });

  it("names its destination without a command", async () => {
    expect(await kit.destination("key")).toEqual({ goesTo: "Google", paidBy: "the key in GEMINI_API_KEY" });
    expect(agy.calls()).toEqual([]);
  });

  it("with a key names the missing variable and starts no command", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(await view("key")).toMatchObject({ ready: false, why: expect.stringContaining("GEMINI_API_KEY") });
    expect(agy.calls()).toEqual([]);
  });

  it("with a plan is not ready behind another sign-in, and shows nothing of the status text", async () => {
    agy.behave({ planStatus: `Signed in as ${ACCOUNT} via Enterprise LLM Gateway.` });
    const found = await view("plan");
    expect(found).toMatchObject({ ready: false, why: expect.stringContaining("agy login") });
    expect(JSON.stringify(found)).not.toContain(ACCOUNT);
  });

  it("is not ready when agy is missing or lists no model", async () => {
    agy.behave({ planModels: "orchestrator\tOrchestrator" });
    expect(await view("plan")).toMatchObject({ ready: false, why: expect.stringContaining("no model") });
    vi.stubEnv("PATH", join(temp, "tmp"));
    expect(await view("plan", true)).toMatchObject({ ready: false, why: expect.stringContaining("found no agy") });
  });

  it("is kept for one minute, its models for ten, and Check again repeats the sign-in check", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await view("plan");
    const first = agy.calls().length;
    agy.behave({ planStatus: "Error: not signed in" });
    expect(await view("plan")).toMatchObject({ ready: true });
    expect(agy.calls()).toHaveLength(first);
    expect(await view("plan", true)).toMatchObject({ ready: false });
    agy.behave({});
    expect(await view("plan")).toMatchObject({ ready: false });
    vi.setSystemTime(Date.now() + 61_000);
    expect(await view("plan")).toMatchObject({ ready: true });
    const listed = () => agy.calls("models").filter(({ args }) => !args.includes("--settings")).length;
    expect(listed()).toBe(1);
    vi.setSystemTime(Date.now() + 10 * 60_000);
    await view("plan");
    expect(listed()).toBe(2);
  });
});

describe("the tool check", () => {
  it("runs once for each version, in both forms, with a fake key, and is kept in a file of the owner", async () => {
    await Promise.all([view("plan"), view("key")]);
    const proofs = agy.calls("proof");
    expect(proofs).toHaveLength(2);
    const lists = proofs.map(({ agent }) => /tools: .*/.exec(agent)?.[0]);
    expect(lists.toSorted()).toEqual(["tools: []", "tools: [finish]"]);
    for (const { key, home, links, args } of proofs) {
      expect(key).toBe("prg-tool-check");
      expect(home).not.toBe(join(temp, "owner"));
      expect(links).toEqual({});
      expect(args).toContain('{"modelProvider":"gemini"}');
    }
    const path = checksPath(configDir);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(readFileSync(path, "utf8")).toContain("9.8.7");
    await view("plan", true, createAgyKit(configDir));
    expect(agy.calls("proof")).toHaveLength(2);
    agy.behave({ version: "9.8.8" });
    await view("plan", true);
    expect(agy.calls("proof")).toHaveLength(4);
  });

  it("keeps what another provider wrote to the file", async () => {
    const path = checksPath(configDir);
    writeFileSync(path, JSON.stringify({ codex: ["1.2.3"] }));
    await view("plan");
    expect(JSON.parse(readFileSync(path, "utf8"))).toMatchObject({ codex: ["1.2.3"] });
  });

  it.each([
    ["offers another tool", { extraTools: ["read_file"] }],
    ["puts the content of a named file into the request", { expandsFiles: true }],
    ["sends no request", { silent: true }],
  ])("refuses a version that %s, for the page and for a call, and keeps no pass", async (_what, ways) => {
    agy.behave(ways);
    agy.answer(agyAnswer("Hi"));
    expect(await view("plan")).toMatchObject({ ready: false, why: expect.stringContaining("(9.8.7)") });
    await expect(ask(AGY_PLAN)).rejects.toMatchObject({ code: "writer_not_ready" });
    expect(agy.calls("call")).toEqual([]);
    expect(readdirSync(configDir)).toEqual(["settings.json"]);
    agy.behave({});
    expect(await view("plan", true)).toMatchObject({ ready: true });
  });
});

describe("a call through the kit", () => {
  it("checks the version and the sign-in by itself, also when the page never asked", async () => {
    agy.answer(agyAnswer("Hi"));
    expect((await ask(AGY_KEY)).at(-1)).toMatchObject({ type: "end", text: "Hi" });
    expect(agy.calls("proof")).toHaveLength(2);
    expect(agy.calls().slice(-2).map(({ kind }) => kind)).toEqual(["status", "call"]);
    const files = readdirSync(configDir).map((name) => readFileSync(join(configDir, name), "utf8"));
    expect(files.join("")).not.toContain(KEY);
  });

  it("does not start without the key", async () => {
    vi.stubEnv("GEMINI_API_KEY", undefined);
    await expect(ask(AGY_KEY)).rejects.toMatchObject({ code: "no_key" });
    expect(agy.calls()).toEqual([]);
  });

  it.each(["version", "proof"] as const)("ends at once with a stop during the %s check, and sends nothing", async (stuckAt) => {
    agy.behave({ stuckAt });
    const stop = new AbortController();
    const asked = ask(AGY_KEY, stop.signal);
    const ended = expect(asked).rejects.toMatchObject({ code: "writer_not_ready" });
    await vi.waitFor(() => expect(agy.calls(stuckAt).length).toBeGreaterThan(0));
    const stopped = Date.now();
    stop.abort();
    await ended;
    expect(Date.now() - stopped).toBeLessThan(4000);
    expect(agy.calls("call")).toEqual([]);
    for (const { pid } of agy.calls("proof")) process.kill(pid, "SIGKILL");
  });

  it("turns the plan off after agy replaced a link to the sign-in", async () => {
    const folder = join(temp, "owner", ".gemini", "antigravity-cli");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "antigravity-oauth-token-unified"), "kept");
    expect(await view("plan")).toMatchObject({ ready: true });
    agy.answer({ ...agyAnswer("Hi"), then: "replace-links" }, agyAnswer("Hi"));
    await expect(ask(AGY_PLAN)).rejects.toMatchObject({ code: "api_error" });
    expect(await view("plan")).toMatchObject({ ready: false, why: expect.stringContaining("replaced the link") });
    await expect(ask(AGY_PLAN)).rejects.toMatchObject({ code: "writer_not_ready" });
    expect(agy.calls("call")).toHaveLength(1);
    expect(await view("key")).toMatchObject({ ready: true });
  });
});

describe("modelsOf", () => {
  it("shows an id once without its effort, in the order of the list, and leaves out ids without one", () => {
    const first = "b-4-high\tB 4 (High)\nb-4-xhigh\tB 4 (XHigh)\nb-4-low\nmanager\tManager\n";
    const second = "a-1-medium\tA (new) (Medium)\n-low\tX\n";
    expect(modelsOf(`${first}${second}`)).toEqual([
      { id: "b-4", label: "B 4", efforts: ["low", "high", "xhigh"] },
      { id: "a-1", label: "A (new)", efforts: ["medium"] },
    ]);
  });
});

describe("offeredTools", () => {
  it("counts tools of every kind, and is null when the request cannot be read", () => {
    const tools = [{ functionDeclarations: [{ name: "manage_task" }, { name: "b" }] }, { googleSearch: {} }];
    expect(offeredTools({ tools })).toEqual(["b", "googleSearch", "manage_task"]);
    expect(offeredTools({ tools: [{ functionDeclarations: "?" }] })).toEqual(["functionDeclarations"]);
    expect(offeredTools({ tools: "?" })).toBeNull();
    expect(offeredTools(null)).toBeNull();
  });
});
