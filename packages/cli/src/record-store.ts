import { randomUUID } from "node:crypto";
import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { RecordEvent, refKey, type PrRef } from "@prg/core";
import { isMissingFile, UserError } from "./errors.js";
import { appendJsonLines, readJsonLines } from "./json-lines.js";
import { USAGE_FILE } from "./model-usage.js";

export interface RecordFile {
  readonly path: string;
  readonly unit: string;
  readonly events: readonly RecordEvent[];
}

async function readRecord(path: string): Promise<RecordFile | null> {
  const events = await readJsonLines(path, "record file", (value) => RecordEvent.parse(value));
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
  for (const name of names.filter((each) => each.endsWith(".jsonl") && each !== USAGE_FILE).sort()) {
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
  await appendJsonLines(
    path,
    events.map((event) => RecordEvent.parse(event)),
  );
}

export async function writeRecordPage(path: string, page: string): Promise<void> {
  const target = path.replace(/\.jsonl$/, ".md");
  const draft = `${target}.${process.pid}.${randomUUID()}.tmp`;
  await mkdir(dirname(target), { recursive: true });
  await writeFile(draft, page);
  try {
    await rename(draft, target);
  } catch (error) {
    await rm(draft, { force: true }).catch(() => {});
    throw error;
  }
}
