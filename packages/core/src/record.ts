import { z } from "zod";
import {
  DEPTHS,
  END_STATES,
  type ContentHash,
  type EndState,
  type HunkKey,
  type LineRange,
} from "./types.js";

const unitFields = {
  at: z.iso.datetime({ offset: true }),
  unit: z.string().min(1),
  commit: z.string().min(1),
};

const lineNumber = z.number().int().nonnegative();

const partFields = {
  ...unitFields,
  path: z.string().min(1),
  contentHash: z.custom<ContentHash>((value) => typeof value === "string" && value !== ""),
  occurrence: z.number().int().nonnegative(),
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
    reason: z.string().regex(/^.+$/),
  }),
  z.strictObject({
    type: z.literal("unit_closed"),
    ...unitFields,
    endState: z.enum(END_STATES),
  }),
]);
export type RecordEvent = z.infer<typeof RecordEvent>;

type PartEvent = Extract<RecordEvent, { contentHash: ContentHash }>;

export interface RecordedPart extends HunkKey {
  readonly range: LineRange;
  readonly commit: string;
  readonly at: string;
}

export interface OpenPart extends RecordedPart {
  readonly reopened: boolean;
}

export interface UnitState {
  readonly open: readonly OpenPart[];
  readonly explained: readonly RecordedPart[];
  readonly skipped: readonly z.infer<typeof Skipped>[];
  readonly endState: EndState | null;
}

function decides({ type }: PartEvent): boolean {
  return type === "answered" || type === "self_marked" || type === "not_applicable";
}

function recordedPart({ path, contentHash, occurrence, range, commit, at }: PartEvent): RecordedPart {
  return { path, contentHash, occurrence, range, commit, at };
}

export function deriveState(events: RecordEvent[], currentHashes: Set<string>): UnitState {
  const parts = new Map<string, PartEvent>();
  const skipped: z.infer<typeof Skipped>[] = [];
  let closedAs: EndState | null = null;

  for (const event of events) {
    if (event.type === "unit_closed") closedAs = event.endState;
    if (event.type === "skipped") skipped.push(event);
    if (!("contentHash" in event)) continue;
    const key = JSON.stringify([event.path, event.contentHash, event.occurrence]);
    const previous = parts.get(key);
    if (!previous || decides(event) || !decides(previous)) parts.set(key, event);
  }

  const open: OpenPart[] = [];
  const explained: RecordedPart[] = [];
  for (const event of parts.values()) {
    if (event.type === "not_applicable") continue;
    const current = currentHashes.has(event.contentHash);
    if (decides(event) && current) explained.push(recordedPart(event));
    else if (decides(event) || current) open.push({ ...recordedPart(event), reopened: !current });
  }

  const claimOutdated = closedAs === "can_explain" && open.some((part) => part.reopened);
  return { open, explained, skipped, endState: claimOutdated ? null : closedAs };
}
