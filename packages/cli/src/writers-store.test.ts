import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WriterChoice } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeWriter, pairOf, readWriter, writersPath } from "./writers-store.js";

const ref = { owner: "Octo", repo: "Widgets", number: 7 };
const CODEX: WriterChoice = { provider: "codex", access: "plan", model: "model-large" };
const ANTIGRAVITY: WriterChoice = { provider: "antigravity", access: "key", model: "model-small" };

let configDir: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-writers-"));
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

function choose(choice: WriterChoice, to = ref) {
  return changeWriter(configDir, to, "cli", (current) => ({
    choice,
    efforts: ["low"],
    confirmed: [...new Set([...(current?.confirmed ?? []), pairOf(choice)])],
  }));
}

function entry(change: object = {}) {
  return { route: "cli", choice: CODEX, efforts: [], confirmed: ["codex:plan"], ...change };
}

function file(repositories: object, version = 1): string {
  return JSON.stringify({ version, repositories });
}

describe("the writers file", () => {
  it("holds one entry for a repository, in lower case, for the owner only", async () => {
    await choose(CODEX);
    await choose(ANTIGRAVITY, { ...ref, owner: "octo", number: 9 });
    expect(JSON.parse(readFileSync(writersPath(configDir), "utf8"))).toEqual({
      version: 1,
      repositories: {
        "octo/widgets": {
          route: "cli",
          choice: ANTIGRAVITY,
          efforts: ["low"],
          confirmed: ["codex:plan", "antigravity:key"],
        },
      },
    });
    expect(statSync(writersPath(configDir)).mode & 0o777).toBe(0o600);
    expect(readdirSync(configDir)).toEqual(["writers.json"]);
  });

  it("gets back its mode with the next write", async () => {
    await choose(CODEX);
    chmodSync(writersPath(configDir), 0o644);
    await choose(ANTIGRAVITY);
    expect(statSync(writersPath(configDir)).mode & 0o777).toBe(0o600);
  });

  it("counts an entry only under the route that it was made under, its confirmations too", async () => {
    await choose(CODEX);
    expect(await readWriter(configDir, ref, "api")).toBeNull();
    await changeWriter(configDir, ref, "api", (current) => {
      expect(current).toBeNull();
      return { choice: ANTIGRAVITY, efforts: [], confirmed: ["antigravity:key"] };
    });
    expect(await readWriter(configDir, ref, "cli")).toBeNull();
    expect((await readWriter(configDir, ref, "api"))?.confirmed).toEqual(["antigravity:key"]);
  });
});

describe("changes at the same moment", () => {
  it("lose nothing, and a read between them finds a whole file", async () => {
    const others = Array.from({ length: 12 }, (_, index) => ({ ...ref, repo: `gears-${index}` }));
    let writing = true;
    const written = Promise.all([choose(CODEX), choose(ANTIGRAVITY), ...others.map((each) => choose(CODEX, each))]);
    void written.finally(() => (writing = false));
    while (writing) await readWriter(configDir, ref, "cli");
    await written;
    expect((await readWriter(configDir, ref, "cli"))?.confirmed).toEqual(["codex:plan", "antigravity:key"]);
    for (const each of others) expect((await readWriter(configDir, each, "cli"))?.choice).toEqual(CODEX);
  });

  it("go on after one that was refused, which writes nothing", async () => {
    const refused = changeWriter(configDir, ref, "cli", () => {
      throw new Error("not confirmed");
    });
    const next = choose(CODEX, { ...ref, repo: "gears" });
    await expect(refused).rejects.toThrow("not confirmed");
    await next;
    expect(await readWriter(configDir, ref, "cli")).toBeNull();
  });
});

describe("a file that cannot be read", () => {
  it.each<[string, string]>([
    ["is cut off", file({ "octo/widgets": entry() }).slice(0, -9)],
    ["is empty", ""],
    ["has another version", file({}, 2)],
    ["has an unknown field", file({ "octo/widgets": entry({ key: "x" }) })],
    ["holds a choice without its confirmation", file({ "octo/widgets": entry({ confirmed: ["claude:plan"] }) })],
    ["holds a key as a model", file({ "octo/widgets": entry({ choice: { ...CODEX, model: "sk-SENTINEL" } }) })],
    ["has a name that prg would not find", file({ "Octo/Widgets": entry() })],
  ])("gives no writer and is not written over when it %s", async (_name, content) => {
    writeFileSync(writersPath(configDir), content);
    const error: unknown = await readWriter(configDir, ref, "cli").catch((thrown: unknown) => thrown);
    expect(error).toMatchObject({ code: "writer_not_ready", message: expect.stringContaining("no model call") });
    expect(String(error)).not.toContain("SENTINEL");
    await expect(choose(CODEX)).rejects.toMatchObject({ code: "writer_not_ready" });
    expect(readFileSync(writersPath(configDir), "utf8")).toBe(content);
  });

  it("is not the same as no file", async () => {
    expect(await readWriter(configDir, ref, "cli")).toBeNull();
    expect(existsSync(writersPath(configDir))).toBe(false);
  });
});
