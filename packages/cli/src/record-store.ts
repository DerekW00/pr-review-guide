import { mkdir, open, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { RecordEvent, refKey, type PrRef } from "@prg/core";
import { isMissingFile, UserError } from "./errors.js";

export interface RecordFile {
  readonly path: string;
  readonly unit: string;
  readonly events: readonly RecordEvent[];
}

function parseLine(line: string, path: string, number: number): RecordEvent {
  try {
    return RecordEvent.parse(JSON.parse(line));
  } catch {
    throw new UserError(`record file ${path}, line ${number} is broken. Fix it by hand.`);
  }
}

async function readRecord(path: string): Promise<RecordFile | null> {
  let source: string;
  try {
    source = await readFile(path, "utf8");
  } catch {
    throw new UserError(`cannot read record file ${path}`);
  }
  const events = source
    .split("\n")
    .flatMap((line, index) => (line.trim() === "" ? [] : [parseLine(line, path, index + 1)]));
  const [first] = events;
  return first ? { path, unit: first.unit, events } : null;
}

export async function readRecords(dir: string): Promise<RecordFile[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (error) {
    if (isMissingFile(error)) return [];
    throw new UserError(`cannot read record folder ${dir}`);
  }
  const records: RecordFile[] = [];
  for (const name of names.filter((each) => each.endsWith(".jsonl")).sort()) {
    const record = await readRecord(join(dir, name));
    if (record) records.push(record);
  }
  return records;
}

function prsIn(event: RecordEvent): readonly number[] {
  if ("prs" in event) return event.prs;
  return "pr" in event ? [event.pr] : [];
}

function holds({ unit, events }: RecordFile, wanted: ReadonlySet<string>): boolean {
  const [repo, named] = unit.split("#");
  const numbers = [Number(named), ...events.flatMap(prsIn)];
  return numbers.some((number) => wanted.has(`${repo}#${number}`.toLowerCase()));
}

export function findRecords(records: readonly RecordFile[], refs: readonly PrRef[]): RecordFile[] {
  const [bottom] = refs;
  if (!bottom) return [];
  const wanted = new Set(refs.map(refKey));
  const fromBottom = (record: RecordFile) => Number(record.unit.toLowerCase() === refKey(bottom));
  return records.filter((record) => holds(record, wanted)).sort((a, b) => fromBottom(b) - fromBottom(a));
}

export function recordPath(dir: string, unit: string): string {
  const [, owner, repo, number] = /^([^/\\]+)\/([^/\\]+)#(\d+)$/.exec(unit) ?? [];
  if (!owner || !repo || !number) throw new Error(`not a unit id: ${unit}`);
  return join(dir, `${owner}__${repo}__${number}.jsonl`);
}

export async function appendEvents(path: string, events: readonly RecordEvent[]): Promise<void> {
  const lines = events.map((event) => `${JSON.stringify(RecordEvent.parse(event))}\n`).join("");
  await mkdir(dirname(path), { recursive: true });
  const file = await open(path, "a+");
  try {
    const { size } = await file.stat();
    const last = Buffer.from("\n");
    if (size > 0) await file.read(last, 0, 1, size - 1);
    try {
      await file.appendFile(last.toString() === "\n" ? lines : `\n${lines}`);
    } catch (error) {
      await file.truncate(size);
      throw error;
    }
  } finally {
    await file.close();
  }
}

export async function writeRecordPage(path: string, page: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path.replace(/\.jsonl$/, ".md"), page);
}
