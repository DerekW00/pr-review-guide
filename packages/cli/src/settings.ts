import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join, resolve } from "node:path";
import { Effort, githubPrUrl, linearReviewUrl, plainLine, type CommandState, type PrLinks, type PrRef } from "@prg/core";
import { z } from "zod";
import { isMissingFile, UserError } from "./errors.js";
import { ModelRefusal } from "./model-failure.js";
import { repeatedKeyIn } from "./repeated-key.js";
import { studyFields } from "./study-settings.js";
import { teachingFields } from "./teaching-settings.js";

const repoName = z.string().regex(/^[^/\s]+\/[^/\s]+$/);

const homeOrAbsolute = z
  .string()
  .refine((value) => value.startsWith("~/") || isAbsolute(value), "not an absolute or ~/ path");

const contextEntry = z.strictObject({
  command: z.tuple([homeOrAbsolute], z.string()),
  name: z.string().min(1).max(40).optional(),
  timeoutMs: z.int().min(500).max(30_000).default(8000),
});

export const LIVE_ROUTES = ["api", "cli"] as const;
export type LiveRoute = (typeof LIVE_ROUTES)[number];

const settingsShape = z.strictObject({
  port: z.int().min(1024).max(65535).optional(),
  dailyMinutes: z.int().min(1).max(1440).default(60),
  recordDirs: z.record(repoName, homeOrAbsolute).default({}),
  ...teachingFields,
  modelRoute: z.record(repoName, z.enum(["off", "agent", ...LIVE_ROUTES])).default({}),
  contextCommand: z.record(repoName, contextEntry).default({}),
  linearReview: z.array(repoName).default([]),
  model: z
    .strictObject({
      id: z
        .string()
        .regex(/^claude-[a-z0-9-]+$/)
        .default("claude-opus-5-6"),
      askEffort: Effort.default("medium"),
      guideEffort: Effort.default("medium"),
      dailyTokens: z.int().min(0).max(50_000_000).default(1_000_000),
      maxContextChars: z.int().min(20_000).max(2_000_000).default(240_000),
      fallback: z.enum(["default", "off"]).default("default"),
    })
    .prefault({}),
  ...studyFields,
});

export type Settings = Readonly<z.infer<typeof settingsShape>>;
export type ModelRoute = Settings["modelRoute"][string];

export function settingsPath(configDir: string): string {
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
  for (const field of ["modelRoute", "contextCommand"]) {
    const repeated = repeatedKeyIn(field, source);
    if (repeated !== null) {
      throw new UserError(
        plainLine(`settings file ${path} is not valid: ${field}: the key "${repeated}" is there more than once`),
      );
    }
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

export function underHome(dir: string): string {
  const home = join(homedir(), "/");
  return dir.startsWith(home) ? `~/${dir.slice(home.length)}` : dir;
}

export function recordDirFor({ recordDirs }: Settings, { owner, repo }: PrRef): string | null {
  const wanted = `${owner}/${repo}`.toLowerCase();
  const found = Object.entries(recordDirs).find(([name]) => name.toLowerCase() === wanted);
  return found ? expandHome(found[1]) : null;
}

export function sharesRecordDir({ recordDirs }: Settings, dir: string): boolean {
  const names = Object.entries(recordDirs)
    .filter(([, each]) => resolve(expandHome(each)) === resolve(dir))
    .map(([name]) => name.toLowerCase());
  return new Set(names).size > 1;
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
  const [first = "off"] = routes;
  if (routes.includes("off")) return "off";
  return routes.every((route) => route === first) ? first : "agent";
}

export function modelRouteOff(configDir: string, { owner, repo }: PrRef): UserError {
  return new UserError(
    `the model route is off for ${owner}/${repo}. To use it, set "modelRoute": {"${owner}/${repo}": "agent"} in ${settingsPath(configDir)}`,
  );
}

export class LiveRouteOff extends ModelRefusal {
  constructor(configDir: string, { owner, repo }: PrRef) {
    super(
      "route_off",
      `live model calls are off for ${owner}/${repo}. To allow them, set "modelRoute": {"${owner}/${repo}": "cli"} in ${settingsPath(configDir)} to start with your own Claude Code, or "api" to start with the Claude API. The page can then change the writer`,
    );
  }
}

export function liveRouteFor(settings: Settings, ref: PrRef): LiveRoute | null {
  const route = modelRouteFor(settings, ref);
  return LIVE_ROUTES.find((each) => each === route) ?? null;
}

export async function liveSettings(configDir: string, ref: PrRef, only?: LiveRoute): Promise<Settings> {
  const settings = await readSettings(configDir);
  const route = liveRouteFor(settings, ref);
  if (route === null || (only !== undefined && route !== only)) throw new LiveRouteOff(configDir, ref);
  return settings;
}

export function namesRepository({ owner, repo }: PrRef, repository: string | null): boolean {
  return repository?.toLowerCase() === `${owner}/${repo}`.toLowerCase();
}

export function otherRepository(configDir: string, { owner, repo, number }: PrRef, repository: string | null): UserError {
  const asked = `${owner}/${repo}`;
  return new ModelRefusal(
    "route_off",
    repository === null
      ? `GitHub did not name the repository of ${asked}#${number}, so the tool cannot tell which "modelRoute" decides.`
      : plainLine(
          `${asked} is now ${repository} on GitHub, and the route of ${repository} decides. Set it under "modelRoute" in ${settingsPath(configDir)}, then open ${repository}#${number}.`,
        ),
  );
}

export interface ContextProgram {
  readonly command: readonly [string, ...string[]];
  readonly name: string;
  readonly timeoutMs: number;
}

export type ContextCommandFound =
  | Exclude<CommandState, { state: "set" }>
  | { readonly state: "set"; readonly program: ContextProgram };

export interface NamedLayer {
  readonly pr: { readonly ref: PrRef };
  readonly repository: string | null;
}

export function contextCommandFor({ contextCommand }: Settings, layers: readonly NamedLayer[]): ContextCommandFound {
  const [found, second] = Object.entries(contextCommand).filter(([name]) =>
    layers.some(({ pr }) => namesRepository(pr.ref, name)),
  );
  if (!found) {
    const renamed = Object.keys(contextCommand).some((name) =>
      layers.some(({ repository }) => repository?.toLowerCase() === name.toLowerCase()),
    );
    return renamed ? { state: "refused", reason: "other_repository" } : { state: "none" };
  }
  if (second) return { state: "refused", reason: "two_entries" };
  if (!layers.every(({ pr, repository }) => namesRepository(pr.ref, repository))) {
    return { state: "refused", reason: "other_repository" };
  }
  const [, { command, name, timeoutMs }] = found;
  const [program, ...args] = command;
  return {
    state: "set",
    program: { command: [expandHome(program), ...args], name: name ?? basename(program), timeoutMs },
  };
}

export function linksFor({ linearReview }: Settings, ref: PrRef, repository: string | null): PrLinks {
  const listed = linearReview.some(
    (name) => namesRepository(ref, name) || repository?.toLowerCase() === name.toLowerCase(),
  );
  const github = githubPrUrl(ref);
  return listed ? { github, linear: linearReviewUrl(ref) } : { github };
}
