import { join } from "node:path";
import { StudyEvent } from "@prg/core";
import { isMissingFile, UserError } from "./errors.js";
import { appendJsonLines, readJsonLines } from "./json-lines.js";

export function studyLogPath(configDir: string): string {
  return join(configDir, "study.ndjson");
}

export async function readStudyLog(configDir: string): Promise<StudyEvent[]> {
  try {
    return await readJsonLines(studyLogPath(configDir), "study log", (value) => StudyEvent.parse(value));
  } catch (error) {
    if (error instanceof UserError && isMissingFile(error.cause)) return [];
    throw error;
  }
}

export async function appendStudyEvents(configDir: string, events: readonly StudyEvent[]): Promise<void> {
  await appendJsonLines(
    studyLogPath(configDir),
    events.map((event) => StudyEvent.parse(event)),
    0o600,
  );
}
