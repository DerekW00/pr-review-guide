import { resolve } from "node:path";
import { readRecords, type RecordFile } from "./record-store.js";
import { expandHome, type Settings } from "./settings.js";

export function recordFolders({ recordDirs }: Settings): string[] {
  return [...new Set(Object.values(recordDirs).map((dir) => resolve(expandHome(dir))))];
}

export async function readAllRecords(settings: Settings): Promise<{ folder: string; records: RecordFile[] }[]> {
  const all: { folder: string; records: RecordFile[] }[] = [];
  for (const folder of recordFolders(settings)) {
    all.push({ folder, records: await readRecords(folder) });
  }
  return all;
}
