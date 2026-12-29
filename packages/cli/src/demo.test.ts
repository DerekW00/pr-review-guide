import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { clockFrom } from "./clock.js";
import { DEMO_FIXTURES, prepareDemo, type Demo } from "./demo.js";
import { fixturesRunner } from "./fixtures-runner.js";
import { readSettings, recordDirFor } from "./settings.js";
import { createWorkbench } from "./workbench.js";

let parent: string;
let demo: Demo;

beforeAll(async () => {
  parent = mkdtempSync(join(tmpdir(), "prg-demo-test-"));
  demo = await prepareDemo(parent);
});

afterAll(() => rmSync(parent, { recursive: true, force: true }));

it("stores the sample guides, so the first unit opens with one", async () => {
  expect(readdirSync(join(demo.configDir, "guides"))).toEqual(readdirSync(join(DEMO_FIXTURES, "guides")));
});

it("can open each unit of the sample queue, with all records in its own folder", async () => {
  const settings = await readSettings(demo.configDir);
  const run = await fixturesRunner(DEMO_FIXTURES);
  const { items } = await createWorkbench({ run, configDir: demo.configDir, now: clockFrom() }).queue();
  expect(items.length).toBeGreaterThan(0);
  for (const { prs } of items) {
    for (const { ref } of prs) expect(recordDirFor(settings, ref)).toContain(parent);
  }
});

it("allows no model call", async () => {
  const { modelRoute } = await readSettings(demo.configDir);
  expect(new Set(Object.values(modelRoute))).toEqual(new Set(["agent"]));
});
