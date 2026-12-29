import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PrRef } from "@prg/core";
import { clockFrom } from "./clock.js";
import { fixturesRunner } from "./fixtures-runner.js";
import { importGuide } from "./guide-command.js";
import { settingsPath } from "./settings.js";
import { createWorkbench } from "./workbench.js";

export const DEMO_FIXTURES = fileURLToPath(new URL("../../../fixtures", import.meta.url));
const DEMO_REPOS = ["better-auth/better-auth", "cli/cli", "honojs/hono", "triggerdotdev/trigger.dev"];
const DEMO_UNIT: PrRef = { owner: "better-auth", repo: "better-auth", number: 13094 };

export interface Demo {
  readonly configDir: string;
  readonly ref: PrRef;
}

/** Sets up a new folder with sample settings and guides. It reads no user settings and calls no model. */
export async function prepareDemo(parent: string): Promise<Demo> {
  const root = await mkdtemp(join(parent, "prg-demo-"));
  const configDir = join(root, "config");
  await mkdir(configDir);
  const recordDirs = Object.fromEntries(DEMO_REPOS.map((name) => [name, join(root, "records", name.replace("/", "__"))]));
  const modelRoute = Object.fromEntries(DEMO_REPOS.map((name) => [name, "agent"]));
  await writeFile(settingsPath(configDir), JSON.stringify({ recordDirs, modelRoute }));

  const workbench = createWorkbench({ run: await fixturesRunner(DEMO_FIXTURES), configDir, now: clockFrom() });
  const guides = join(DEMO_FIXTURES, "guides");
  for (const file of (await readdir(guides)).filter((name) => name.endsWith(".json"))) {
    await importGuide(workbench, configDir, join(guides, file));
  }
  return { configDir, ref: DEMO_UNIT };
}
