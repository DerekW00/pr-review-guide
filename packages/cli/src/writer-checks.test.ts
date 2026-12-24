import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { changeChecks, checksPath, readChecks } from "./writer-checks.js";

let configDir: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-checks-test-"));
});

afterEach(() => rmSync(configDir, { recursive: true, force: true }));

it("keeps every change of writes at the same time, and leaves no draft", async () => {
  const names = ["a", "b", "c", "d"];
  await Promise.all(names.map((name) => changeChecks(configDir, (checks) => ({ ...checks, [name]: true }))));
  expect(await readChecks(configDir)).toEqual({ a: true, b: true, c: true, d: true });
  expect(readdirSync(configDir)).toEqual(["writer-checks.json"]);
});

it.each(["{", "[]"])("reads a broken file as no checks: %s", async (text) => {
  writeFileSync(checksPath(configDir), text);
  expect(await readChecks(configDir)).toEqual({});
});
