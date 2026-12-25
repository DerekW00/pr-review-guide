import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { addTime, TIME_LIMITS, TimeFile, type AddedTime } from "@prg/core";
import { z } from "zod";
import { isMissingFile, UserError } from "./errors.js";
import { recordPath } from "./record-store.js";
import { inTurn } from "./writers-store.js";

export const MOST_TIME_FILES = 200;

const OWNER_ONLY = 0o600;
const TIME_NAME = /^[\w.-]+__[\w.-]+__[1-9]\d*\.time\.json$/;
const TIME_OR_DRAFT_NAME = /^[\w.-]+__[\w.-]+__[1-9]\d*\.time\.json(?:\.\d+\.[0-9a-f]{12}\.tmp)?$/;
const UNIT_ID = /^[\w.-]+\/[\w.-]+#[1-9]\d*$/;
const NO_LINK = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

const SwitchFile = z.strictObject({ version: z.literal(1), on: z.boolean() });

export type TimeRead = TimeFile | "unreadable" | null;
export type UnitTimeSize = Pick<TimeFile, "unit" | "depth" | "lines" | "prs">;

export function switchPath(configDir: string): string {
  return join(configDir, "reading-time.json");
}

export function timePath(dir: string, unit: string): string {
  return recordPath(dir, unit).replace(/\.jsonl$/, ".time.json");
}

async function writeWhole(path: string, content: string): Promise<void> {
  const draft = `${path}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(draft, content, { mode: OWNER_ONLY, flag: "wx" });
    await rename(draft, path);
  } catch (error) {
    await rm(draft, { force: true }).catch(() => undefined);
    throw new UserError(`cannot write ${path}`, { cause: error });
  }
}

async function isAbsent(path: string): Promise<boolean> {
  return lstat(path).then(() => false, isMissingFile);
}

async function readSwitch(configDir: string): Promise<boolean | "unreadable"> {
  const path = switchPath(configDir);
  try {
    return SwitchFile.parse(JSON.parse(await readFile(path, "utf8"))).on;
  } catch (error) {
    return isMissingFile(error) && (await isAbsent(path)) ? true : "unreadable";
  }
}

export async function readingIsOn(configDir: string): Promise<boolean> {
  return (await readSwitch(configDir)) === true;
}

export function turnReading(configDir: string, on: boolean): Promise<void> {
  const path = switchPath(configDir);
  return inTurn(path, async () => {
    const found = await readSwitch(configDir);
    if (found === "unreadable") {
      if (on) throw new UserError(`prg cannot read ${path}, so reading time stays off. Delete the file, then turn it on again.`);
      return;
    }
    if (found !== on) await writeWhole(path, `${JSON.stringify({ version: 1, on })}\n`);
  });
}

async function readTimeAt(path: string): Promise<TimeRead> {
  try {
    const file = await open(path, NO_LINK);
    try {
      const found = await file.stat();
      if (!found.isFile() || found.size > TIME_LIMITS.bytes) return "unreadable";
      const time = TimeFile.parse(JSON.parse(await file.readFile("utf8")));
      const ours = UNIT_ID.test(time.unit) && timePath(dirname(path), time.unit) === path;
      return ours ? time : "unreadable";
    } finally {
      await file.close();
    }
  } catch (error) {
    return isMissingFile(error) ? null : "unreadable";
  }
}

export async function readTime(dir: string, unit: string): Promise<TimeRead> {
  return UNIT_ID.test(unit) ? readTimeAt(timePath(dir, unit)) : "unreadable";
}

async function writtenAt(path: string): Promise<number | null> {
  try {
    const found = await lstat(path);
    return found.isFile() ? found.mtimeMs : null;
  } catch {
    return null;
  }
}

async function pathsIn(folder: string, wanted: RegExp): Promise<string[]> {
  try {
    return (await readdir(folder)).filter((name) => wanted.test(name)).map((name) => join(folder, name));
  } catch (error) {
    if (isMissingFile(error)) return [];
    throw new UserError(`cannot read record folder ${folder}`, { cause: error });
  }
}

export async function readTimes(folders: readonly string[]): Promise<TimeFile[]> {
  const paths = (await Promise.all(folders.map((folder) => pathsIn(folder, TIME_NAME).catch(() => [])))).flat();
  const dated = await Promise.all(paths.map(async (path) => ({ path, at: await writtenAt(path) })));
  const newest = dated
    .flatMap(({ path, at }) => (at === null ? [] : [{ path, at }]))
    .sort((a, b) => b.at - a.at)
    .slice(0, MOST_TIME_FILES);
  const read = await Promise.all(newest.map(({ path }) => readTimeAt(path)));
  const byUnit = new Map<string, TimeFile>();
  for (const time of read) {
    if (time === null || time === "unreadable" || byUnit.has(time.unit)) continue;
    byUnit.set(time.unit, time);
  }
  return [...byUnit.values()];
}

export function keepTime(
  configDir: string,
  dir: string,
  size: UnitTimeSize,
  added: readonly AddedTime[],
  day: string,
): Promise<TimeRead | "off"> {
  return inTurn(switchPath(configDir), async () => {
    if (!(await readingIsOn(configDir))) return "off";
    const found = await readTime(dir, size.unit);
    if (found === "unreadable" || added.length === 0) return found;
    const { last, sections, concepts } = found ?? { last: null, sections: [], concepts: [] };
    const time = TimeFile.parse(addTime({ version: 1, ...size, last, sections, concepts }, added, day));
    await writeWhole(timePath(dir, size.unit), JSON.stringify(time));
    return time;
  });
}

async function deleteAt(path: string): Promise<string | null> {
  const readable = path.endsWith(".tmp") || (await readTimeAt(path)) !== "unreadable";
  if (!readable) return `prg cannot read ${path}, so it stays`;
  return rm(path, { force: true }).then(
    () => null,
    () => `cannot delete ${path}`,
  );
}

export function deleteTimes(configDir: string, folders: readonly string[]): Promise<void> {
  return inTurn(switchPath(configDir), async () => {
    const problems: string[] = [];
    for (const folder of folders) {
      const paths = await pathsIn(folder, TIME_OR_DRAFT_NAME).catch(() => null);
      if (paths === null) problems.push(`cannot read record folder ${folder}`);
      for (const path of paths ?? []) {
        const problem = await deleteAt(path);
        if (problem !== null) problems.push(problem);
      }
    }
    if (problems.length > 0) throw new UserError(`Not all reading times were deleted: ${problems.join("; ")}`);
  });
}
