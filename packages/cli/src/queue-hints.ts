import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { plainLine } from "@prg/core";
import { z } from "zod";
import { localIso } from "./clock.js";
import { isMissingFile } from "./errors.js";

export const QUEUE_HINTS_FILE = "queue-hints.json";

const MAX_BYTES = 256 * 1024;
const MAX_PRS = 500;
const MAX_AGE_MS = 48 * 60 * 60 * 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const dated = z.object({ readAt: z.iso.datetime({ offset: true }) });

const hint = z
  .strictObject({
    label: z.string().min(1).max(40),
    due: z.iso.date().optional(),
    urgent: z.boolean().optional(),
  })
  .refine(({ due, urgent }) => due !== undefined || urgent !== undefined);

const hintsShape = z.strictObject({
  version: z.literal(1),
  readAt: z.iso.datetime({ offset: true }),
  prs: z
    .record(z.string().regex(/^[1-9]\d*$/), hint)
    .refine((prs) => Object.keys(prs).length <= MAX_PRS),
});

export interface QueueHint {
  readonly label: string;
  readonly due: string | null;
  readonly urgent: boolean;
}

export type QueueHints = {
  readonly dues: ReadonlyMap<number, QueueHint>;
  readonly notice: string | null;
};

function unused(why: string): QueueHints {
  return { dues: new Map(), notice: `Ticket dates not used: ${why}` };
}

function fromDay(iso: string): QueueHints {
  return unused(`the file is from ${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`);
}

function parsed(source: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    return undefined;
  }
}

export async function readQueueHints(recordDir: string, now: Date): Promise<QueueHints> {
  const path = join(recordDir, QUEUE_HINTS_FILE);
  let written: string | null = null;
  let json: unknown;
  try {
    const found = await stat(path);
    written = localIso(found.mtime);
    if (!found.isFile() || found.size > MAX_BYTES) return fromDay(written);
    json = parsed(await readFile(path, "utf8"));
  } catch (error) {
    if (isMissingFile(error)) return { dues: new Map(), notice: null };
    return written === null ? unused("the file cannot be read") : fromDay(written);
  }
  const result = hintsShape.safeParse(json);
  if (!result.success) return fromDay(dated.safeParse(json).data?.readAt ?? written);
  const { readAt, prs } = result.data;
  const age = now.getTime() - Date.parse(readAt);
  if (age < 0 || age > MAX_AGE_MS) return fromDay(readAt);
  return {
    dues: new Map(
      Object.entries(prs).map(([number, { label, due, urgent }]) => [
        Number(number),
        { label: plainLine(label), due: due ?? null, urgent: urgent ?? false },
      ]),
    ),
    notice: null,
  };
}
