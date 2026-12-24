import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fixturesRunner } from "./fixtures-runner.js";
import type { Runner } from "./gh.js";
import { createWorkbench, type Workbench } from "./workbench.js";

const REPLY = JSON.stringify(JSON.stringify({ version: 1, sections: [] }));

export const ANSWERS = `given(() => process.stdout.write(${REPLY}));`;
export const SLOW = `given(() => setTimeout(() => process.stdout.write(${REPLY}), 400));`;

export async function contextWorkbench(
  root: string,
  contextCommand: object,
  edit: (run: Runner) => Runner = (run) => run,
): Promise<Workbench> {
  const recordDirs = { "honojs/hono": join(root, "records") };
  writeFileSync(join(root, "settings.json"), JSON.stringify({ recordDirs, contextCommand }));
  return createWorkbench({
    run: edit(await fixturesRunner(fileURLToPath(new URL("../../../fixtures/", import.meta.url)))),
    configDir: root,
    now: () => new Date(2026, 11, 22),
  });
}

export function entry(path: string, extra: object = {}): object {
  return { "honojs/hono": { command: [path], ...extra } };
}
