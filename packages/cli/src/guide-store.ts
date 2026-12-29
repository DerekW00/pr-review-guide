import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { StoredGuide, type StoredGuideRead } from "@prg/core";
import { parseRef } from "./args.js";
import { isMissingFile } from "./errors.js";

export function guidePath(configDir: string, unit: string): string {
  const ref = parseRef(unit);
  if (!ref) throw new Error(`not a unit id: ${unit}`);
  const name = `${ref.owner}__${ref.repo}__${ref.number}.json`.toLowerCase();
  return join(configDir, "guides", name);
}

export async function readGuide(configDir: string, unit: string): Promise<StoredGuideRead> {
  const path = guidePath(configDir, unit);
  try {
    return StoredGuide.parse(JSON.parse(await readFile(path, "utf8")));
  } catch (error) {
    return isMissingFile(error) ? null : "unreadable";
  }
}

export async function writeGuide(configDir: string, guide: StoredGuide, signal?: AbortSignal): Promise<void> {
  const path = guidePath(configDir, guide.unit);
  const content = `${JSON.stringify(StoredGuide.parse(guide), null, 2)}\n`;
  const draft = `${path}.${process.pid}.${randomUUID()}.tmp`;
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(draft, content, { mode: 0o600 });
  try {
    if (signal?.aborted) await rm(draft, { force: true });
    else await rename(draft, path);
  } catch (error) {
    await rm(draft, { force: true }).catch(() => {});
    throw error;
  }
}
