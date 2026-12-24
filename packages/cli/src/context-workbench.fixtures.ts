import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AboutView, CommandState, PrInfo, ReplyRead } from "@prg/core";
import { fixturesRunner } from "./fixtures-runner.js";
import { createWorkbench, type Workbench } from "./workbench.js";

export const ECHO = `given((input) => process.stdout.write(input));`;
export const SLOW = `given((input) => setTimeout(() => process.stdout.write(input), 400));`;

export async function contextWorkbench(root: string, contextCommand: object): Promise<Workbench> {
  const recordDirs = { "honojs/hono": join(root, "records") };
  writeFileSync(join(root, "settings.json"), JSON.stringify({ recordDirs, contextCommand }));
  return createWorkbench({
    run: await fixturesRunner(fileURLToPath(new URL("../../../fixtures/", import.meta.url))),
    configDir: root,
    now: () => new Date(2026, 11, 22),
    aboutOf: (_prs: readonly PrInfo[], command: CommandState): AboutView => ({
      descriptions: [],
      folders: [],
      moreFolders: 0,
      command,
    }),
    readReply: (stdout: string): ReplyRead => ({ ok: true, sections: [], notes: [stdout] }),
  });
}

export function entry(path: string, extra: object = {}): object {
  return { "honojs/hono": { command: [path], ...extra } };
}
