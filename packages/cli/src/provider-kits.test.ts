import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PROVIDERS } from "@prg/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fakeAgy } from "./fake-agy.fixtures.js";
import { fakeCli } from "./fake-cli.fixtures.js";
import { fakeCodex } from "./fake-codex.fixtures.js";
import { providerKits } from "./provider-kits.js";
import { readSettings } from "./settings.js";
import { checksPath } from "./writer-checks.js";

let root: string;
let configDir: string;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "prg-kits-test-")));
  configDir = join(root, "config");
  const temp = join(root, "temp");
  mkdirSync(temp);
  vi.stubEnv("HOME", root);
  vi.stubEnv("TMPDIR", temp);
  vi.stubEnv("CODEX_HOME", undefined);
  vi.stubEnv("CLAUDE_CONFIG_DIR", undefined);
  for (const fake of [fakeCli, fakeCodex, fakeAgy]) vi.stubEnv("PATH", fake(root).path);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

it("offers every provider, and keeps the tool checks of two providers that end together", async () => {
  const settings = await readSettings(configDir);
  const kits = providerKits(configDir);
  expect(kits.map(({ provider }) => provider)).toEqual(PROVIDERS);
  const views = await Promise.all(kits.map((kit) => kit.access("plan", { again: false, settings })));
  expect(views.map(({ ready }) => ready)).toEqual([true, true, true]);
  const path = checksPath(configDir);
  expect(statSync(path).mode & 0o777).toBe(0o600);
  expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
    codex: { "9.1.0": expect.any(String) },
    antigravity: [expect.stringMatching(/^9\.8\.7 /)],
  });
});
