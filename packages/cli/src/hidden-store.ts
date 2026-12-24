import { join } from "node:path";
import { HiddenEvent, hiddenPrs, refKey, type PrRef } from "@prg/core";
import { localIso } from "./clock.js";
import { isMissingFile, UserError } from "./errors.js";
import { appendJsonLines, readJsonLines } from "./json-lines.js";

const OWNER_ONLY = 0o600;

export function hiddenPath(configDir: string): string {
  return join(configDir, "hidden.jsonl");
}

export async function readHidden(configDir: string): Promise<ReadonlySet<string>> {
  try {
    return hiddenPrs(await readJsonLines(hiddenPath(configDir), "hidden list", (value) => HiddenEvent.parse(value)));
  } catch (error) {
    if (error instanceof UserError && isMissingFile(error.cause)) return new Set();
    throw error;
  }
}

export async function appendHidden(
  configDir: string,
  at: Date,
  refs: readonly PrRef[],
  hidden: boolean,
): Promise<void> {
  const event = HiddenEvent.parse({ at: localIso(at), prs: refs.map(refKey), hidden });
  await appendJsonLines(hiddenPath(configDir), [event], OWNER_ONLY);
}
