import { join } from "node:path";
import { ACCESSES, dayOf, tokenTotal, type Access, type DayUsage, type TokenUsage } from "@prg/core";
import { z } from "zod";
import { localIso } from "./clock.js";
import { isMissingFile, UserError } from "./errors.js";
import { appendJsonLines, readJsonLines } from "./json-lines.js";

export const USAGE_FILE = "model-usage.jsonl";
const OWNER_ONLY = 0o600;

const count = z.int().min(0);

const UsageLine = z.object({
  at: z.iso.datetime({ offset: true }),
  input: count,
  cacheRead: count,
  cacheWrite: count,
  output: count.nullable(),
  access: z.enum(ACCESSES).optional(),
});
type UsageLine = z.infer<typeof UsageLine>;

export function modelUsagePath(configDir: string): string {
  return join(configDir, USAGE_FILE);
}

async function readUsage(configDir: string): Promise<UsageLine[]> {
  try {
    return await readJsonLines(modelUsagePath(configDir), "usage log", (value) => UsageLine.parse(value));
  } catch (error) {
    if (error instanceof UserError && isMissingFile(error.cause)) return [];
    throw error;
  }
}

export interface CallUsage extends TokenUsage {
  readonly access?: Access;
}

export async function appendUsage(configDir: string, at: Date, usage: CallUsage): Promise<void> {
  await appendJsonLines(modelUsagePath(configDir), [UsageLine.parse({ at: localIso(at), ...usage })], OWNER_ONLY);
}

export async function usageToday(configDir: string, limit: number | undefined, now: Date): Promise<DayUsage> {
  const today = dayOf(localIso(now));
  const lines = (await readUsage(configDir)).filter((line) => dayOf(line.at) === today && line.access !== "plan");
  return { tokens: lines.reduce((sum, line) => sum + tokenTotal(line), 0), limit: limit ?? null };
}
