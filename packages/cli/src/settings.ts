import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { plainLine, type PrRef } from "@prg/core";
import { z } from "zod";
import { isMissingFile, UserError } from "./errors.js";
import { studyFields } from "./study-settings.js";
import { teachingFields } from "./teaching-settings.js";

const repoName = z.string().regex(/^[^/\s]+\/[^/\s]+$/);

const settingsShape = z.strictObject({
  port: z.int().min(1024).max(65535).optional(),
  dailyMinutes: z.int().min(1).max(1440).default(60),
  recordDirs: z
    .record(
      repoName,
      z.string().refine((dir) => dir.startsWith("~/") || isAbsolute(dir), "not an absolute or ~/ path"),
    )
    .default({}),
  ...teachingFields,
  modelRoute: z.record(repoName, z.enum(["off", "agent"])).default({}),
  ...studyFields,
});

export type Settings = Readonly<z.infer<typeof settingsShape>>;
export type ModelRoute = Settings["modelRoute"][string];

function settingsPath(configDir: string): string {
  return join(configDir, "settings.json");
}

export async function readSettings(configDir: string): Promise<Settings> {
  const path = settingsPath(configDir);
  let source: string;
  try {
    source = await readFile(path, "utf8");
  } catch (error) {
    if (isMissingFile(error)) return settingsShape.parse({});
    throw new UserError(`cannot read settings file ${path}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch {
    throw new UserError(`settings file ${path} is not JSON`);
  }
  const result = settingsShape.safeParse(json);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  const field = issue?.path.map(String).join(".") || "file";
  throw new UserError(plainLine(`settings file ${path} is not valid: ${field}: ${issue?.message}`));
}

export function expandHome(dir: string): string {
  return dir.startsWith("~/") ? join(homedir(), dir.slice(2)) : dir;
}

export function recordDirFor({ recordDirs }: Settings, { owner, repo }: PrRef): string | null {
  const wanted = `${owner}/${repo}`.toLowerCase();
  const found = Object.entries(recordDirs).find(([name]) => name.toLowerCase() === wanted);
  return found ? expandHome(found[1]) : null;
}

export function noRecordLocation(configDir: string, { owner, repo }: PrRef): UserError {
  return new UserError(
    `no record location for ${owner}/${repo}. Add it under "recordDirs" in ${settingsPath(configDir)}`,
  );
}

export function modelRouteFor({ modelRoute }: Settings, { owner, repo }: PrRef): ModelRoute {
  const wanted = `${owner}/${repo}`.toLowerCase();
  const routes = Object.entries(modelRoute)
    .filter(([name]) => name.toLowerCase() === wanted)
    .map(([, route]) => route);
  return routes.length > 0 && !routes.includes("off") ? "agent" : "off";
}

export function modelRouteOff(configDir: string, { owner, repo }: PrRef): UserError {
  return new UserError(
    `the model route is off for ${owner}/${repo}. To use it, set "modelRoute": {"${owner}/${repo}": "agent"} in ${settingsPath(configDir)}`,
  );
}
