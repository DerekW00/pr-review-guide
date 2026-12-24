import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { keepPageToken, pageTokenPath, readPageToken } from "./page-token.js";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prg-token-"));
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("the kept page token", () => {
  it("is made once, stays the same and only the owner can read it", async () => {
    const configDir = join(root, "new");
    const token = await keepPageToken(configDir);
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(await keepPageToken(configDir)).toBe(token);
    expect(await readPageToken(configDir)).toBe(token);
    expect(statSync(pageTokenPath(configDir)).mode & 0o777).toBe(0o600);
  });

  it("does not make a token on a read", async () => {
    expect(await readPageToken(root)).toBeNull();
    expect(() => statSync(pageTokenPath(root))).toThrow();
  });

  it("refuses a file that other users can read", async () => {
    await keepPageToken(root);
    chmodSync(pageTokenPath(root), 0o640);
    await expect(keepPageToken(root)).rejects.toThrow("Other users can read");
  });

  it.each(["", "short", `${"a".repeat(43)}\n${"b".repeat(43)}`])("refuses a damaged file and keeps it: %j", async (text) => {
    writeFileSync(pageTokenPath(root), text, { mode: 0o600 });
    await expect(keepPageToken(root)).rejects.toThrow("is damaged");
    expect(readFileSync(pageTokenPath(root), "utf8")).toBe(text);
  });
});
