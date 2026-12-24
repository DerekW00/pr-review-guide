import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UserError } from "./errors.js";
import { appendUsage, modelUsagePath, usageToday } from "./model-usage.js";

let configDir: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-usage-"));
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

const usage = { input: 1, cacheRead: 20, cacheWrite: 300, output: 4000 };

describe("the usage log", () => {
  it("holds one line of counts per call and nothing else", async () => {
    const at = new Date(2026, 11, 23, 9);
    await appendUsage(configDir, at, { ...usage, text: "const secret = 1" } as typeof usage);
    await appendUsage(configDir, at, { ...usage, output: null });
    expect(modelUsagePath(configDir)).toBe(join(configDir, "model-usage.jsonl"));
    const lines = readFileSync(modelUsagePath(configDir), "utf8").trimEnd().split("\n");
    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      { at: expect.stringMatching(/^2026-12-23T09:00:00/) as string, ...usage },
      { at: expect.stringMatching(/^2026-12-23T09:00:00/) as string, ...usage, output: null },
    ]);
  });

  it("is readable for the owner only, also when it was there before", async () => {
    const mode = () => statSync(modelUsagePath(configDir)).mode & 0o777;
    await appendUsage(configDir, new Date(), usage);
    expect(mode()).toBe(0o600);
    chmodSync(modelUsagePath(configDir), 0o644);
    await appendUsage(configDir, new Date(), usage);
    expect(mode()).toBe(0o600);
  });

  it("sums the owner's local day", async () => {
    await appendUsage(configDir, new Date(2026, 11, 22, 23, 59, 59), usage);
    await appendUsage(configDir, new Date(2026, 11, 23, 0, 0, 0), usage);
    await appendUsage(configDir, new Date(2026, 11, 23, 23, 59, 59), { ...usage, output: null });
    const day = (at: Date) => usageToday(configDir, 9, at);
    await expect(day(new Date(2026, 11, 23, 12))).resolves.toEqual({ tokens: 4321 + 321, limit: 9 });
    await expect(day(new Date(2026, 11, 22, 1))).resolves.toEqual({ tokens: 4321, limit: 9 });
    await expect(day(new Date(2026, 11, 24))).resolves.toEqual({ tokens: 0, limit: 9 });
  });

  it("sums calls with a key and lines without an access, and not those of a plan", async () => {
    const at = new Date(2026, 11, 23, 9);
    await appendUsage(configDir, at, { ...usage, access: "key" });
    await appendUsage(configDir, at, usage);
    await appendUsage(configDir, at, { ...usage, access: "plan" });
    await expect(usageToday(configDir, 9, at)).resolves.toEqual({ tokens: 2 * 4321, limit: 9 });
    expect(readFileSync(modelUsagePath(configDir), "utf8")).toContain('"access":"plan"');
  });

  it("is empty without a file and names a broken line", async () => {
    await expect(usageToday(configDir, 9, new Date())).resolves.toEqual({ tokens: 0, limit: 9 });
    writeFileSync(modelUsagePath(configDir), '{"at":"today","input":-1}\n');
    const error: unknown = await usageToday(configDir, 9, new Date()).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(UserError);
    expect((error as UserError).message).toContain("model-usage.jsonl, line 1");
  });
});
