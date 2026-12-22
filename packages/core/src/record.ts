import { z } from "zod";
import {
  DEPTHS,
  END_STATES,
  type ContentHash,
  type EndState,
  type LineRange,
} from "./types.js";

const unitFields = {
  at: z.iso.datetime({ offset: true }),
  unit: z.string().min(1),
  commit: z.string().min(1),
};

const lineNumber = z.number().int().nonnegative();

const partKeyFields = {
  pr: z.number().int().positive(),
  path: z.string().min(1),
  contentHash: z.custom<ContentHash>((value) => typeof value === "string" && /^[0-9a-f]{16}$/.test(value)),
  occurrence: z.number().int().nonnegative(),
};

export const PartKey = z.strictObject(partKeyFields);
export type PartKey = z.infer<typeof PartKey>;

const partFields = {
  ...unitFields,
  ...partKeyFields,
  range: z.strictObject({ start: lineNumber, count: lineNumber }),
};

function partEvent<const Type extends string>(type: Type) {
  return z.strictObject({ type: z.literal(type), ...partFields });
}

const Skipped = partEvent("skipped");

export const RecordEvent = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("unit_opened"), ...unitFields }),
  partEvent("stop_shown"),
  partEvent("card_shown"),
  partEvent("prompt_offered"),
  partEvent("answered"),
  partEvent("self_marked"),
  Skipped,
  partEvent("not_applicable"),
  z.strictObject({
    type: z.literal("depth_overridden"),
    ...unitFields,
    depth: z.enum(DEPTHS),
    reason: z.string().regex(/^.*\S.*$/),
  }),
  z.strictObject({
    type: z.literal("unit_closed"),
    ...unitFields,
    endState: z.enum(END_STATES),
    parts: z.array(PartKey),
  }),
]);
export type RecordEvent = z.infer<typeof RecordEvent>;

type PartEvent = Extract<RecordEvent, { contentHash: ContentHash }>;

export interface RecordedPart extends PartKey {
  readonly range: LineRange;
  readonly commit: string;
  readonly at: string;
}

export interface OpenPart extends RecordedPart {
  readonly reopened: boolean;
}

export interface LayerState {
  readonly pr: number;
  readonly open: readonly OpenPart[];
  readonly explained: readonly RecordedPart[];
  readonly skipped: readonly z.infer<typeof Skipped>[];
}

export interface UnitState {
  readonly layers: readonly LayerState[];
  readonly endState: EndState | null;
}

function decides({ type }: PartEvent): boolean {
  return type === "answered" || type === "self_marked" || type === "not_applicable";
}

function recordedPart({ pr, path, contentHash, occurrence, range, commit, at }: PartEvent): RecordedPart {
  return { pr, path, contentHash, occurrence, range, commit, at };
}

function keyText({ pr, path, contentHash, occurrence }: PartKey): string {
  return JSON.stringify([pr, path, contentHash, occurrence]);
}

export function deriveState(events: readonly RecordEvent[], current: readonly PartKey[]): UnitState {
  const currentKeys = new Set(current.map(keyText));
  const parts = new Map<string, PartEvent>();
  const replaced = new Set<string>();
  const skipped: z.infer<typeof Skipped>[] = [];
  let closedAs: EndState | null = null;
  let closedWith = new Set<string>();

  for (const event of events) {
    if (event.type === "unit_closed") {
      closedAs = event.endState;
      closedWith = new Set(event.parts.map(keyText));
      for (const key of parts.keys()) if (!closedWith.has(key)) replaced.add(key);
      for (const key of closedWith) replaced.delete(key);
    }
    if (event.type === "skipped") skipped.push(event);
    if (!("contentHash" in event)) continue;
    const key = keyText(event);
    replaced.delete(key);
    const previous = parts.get(key);
    if (!previous || decides(event) || !decides(previous)) parts.set(key, event);
  }

  const open: OpenPart[] = [];
  const explained: RecordedPart[] = [];
  for (const [key, event] of parts) {
    if (event.type === "not_applicable") continue;
    const isCurrent = currentKeys.has(key);
    if (!isCurrent && replaced.has(key)) continue;
    if (decides(event) && isCurrent) explained.push(recordedPart(event));
    else if (decides(event) || isCurrent) open.push({ ...recordedPart(event), reopened: !isCurrent });
  }

  const prs = new Set([...current, ...parts.values()].map(({ pr }) => pr));
  const layers = [...prs].map((pr) => ({
    pr,
    open: open.filter((part) => part.pr === pr),
    explained: explained.filter((part) => part.pr === pr),
    skipped: skipped.filter((part) => part.pr === pr),
  }));

  const outdated = open.some((part) => part.reopened) || [...currentKeys].some((key) => !closedWith.has(key));
  return { layers, endState: closedAs === "can_explain" && outdated ? null : closedAs };
}
