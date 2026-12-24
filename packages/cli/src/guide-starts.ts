import { join } from "node:path";
import { z } from "zod";
import { localIso } from "./clock.js";
import { isMissingFile, UserError } from "./errors.js";
import { appendJsonLines, readJsonLines } from "./json-lines.js";

const OWNER_ONLY = 0o600;

const GuideStart = z.strictObject({
  at: z.iso.datetime({ offset: true }),
  unit: z.string(),
  commits: z.string(),
  state: z.enum(["started", "not_sent"]),
});
type GuideStart = z.infer<typeof GuideStart>;

export function guideStartsPath(configDir: string): string {
  return join(configDir, "guide-starts.jsonl");
}

async function readStarts(configDir: string): Promise<GuideStart[]> {
  try {
    return await readJsonLines(guideStartsPath(configDir), "guide start log", (value) => GuideStart.parse(value));
  } catch (error) {
    if (error instanceof UserError && isMissingFile(error.cause)) return [];
    throw error;
  }
}

export async function appendStart(configDir: string, at: Date, start: Omit<GuideStart, "at">): Promise<void> {
  await appendJsonLines(guideStartsPath(configDir), [GuideStart.parse({ at: localIso(at), ...start })], OWNER_ONLY);
}

export async function wasStarted(configDir: string, unit: string, commits: string): Promise<boolean> {
  const own = (await readStarts(configDir)).filter((each) => each.unit === unit && each.commits === commits);
  const count = (state: GuideStart["state"]) => own.filter((each) => each.state === state).length;
  return count("started") > count("not_sent");
}
