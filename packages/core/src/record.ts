import { z } from "zod";
import {
  DEPTHS,
  END_STATES,
  MATCH_LABELS,
  type ContentHash,
  type Depth,
  type EndState,
  type LineRange,
} from "./types.js";

const unitFields = {
  at: z.iso.datetime({ offset: true }),
  unit: z.string().min(1),
  commit: z.string().min(1),
};

const lineNumber = z.number().int().nonnegative();
const prNumber = z.number().int().positive();
const unitPrs = z.array(prNumber).min(1);

const partKeyFields = {
  pr: prNumber,
  path: z.string().min(1),
  contentHash: z.custom<ContentHash>((value) => typeof value === "string" && /^[0-9a-f]{16}$/.test(value)),
  occurrence: z.number().int().nonnegative(),
};

export const overrideReason = z.string().regex(/^.*\S.*$/);
export const ownerWords = z.string().regex(/\S/).max(4000);
export const guessWords = overrideReason.max(500);

export const PartKey = z.strictObject(partKeyFields);
export type PartKey = z.infer<typeof PartKey>;

export const partRange = z.strictObject({ start: lineNumber, count: lineNumber });

const partFields = {
  ...unitFields,
  ...partKeyFields,
  range: partRange,
};

function partEvent<const Type extends string>(type: Type) {
  return z.strictObject({ type: z.literal(type), ...partFields });
}

const Skipped = partEvent("skipped");
const MarkWithdrawn = partEvent("mark_withdrawn");

const QuestionAsked = z.strictObject({
  type: z.literal("question_asked"),
  ...partFields,
  scope: z.enum(["hunk", "file", "unit"]),
  turn: z.int().positive(),
});

export const CARD_EVENT_TYPES = [
  "card_matched",
  "card_shown",
  "card_guessed",
  "prompt_offered",
  "prompt_answered",
  "prompt_skipped",
  "card_self_marked",
  "card_not_applicable",
] as const;

const nameField = z.string().min(1);
const cardVersion = z.number().int().positive();
const meeting = z.literal([1, 2, 3]);

const EarlierRef = z.strictObject({
  unit: nameField,
  commit: nameField,
  ...partKeyFields,
  range: partFields.range,
});

const sessionField = { session: nameField.optional() };

function cardEvent<const Type extends string, Extra extends z.core.$ZodLooseShape>(type: Type, extra: Extra) {
  return z.strictObject({ type: z.literal(type), ...partFields, ...extra });
}

function promptEvent<const Type extends string, Extra extends z.core.$ZodLooseShape>(type: Type, extra: Extra) {
  return z.discriminatedUnion("prompt", [
    z.strictObject({
      type: z.literal(type),
      ...partFields,
      prompt: z.literal("area"),
      area: nameField,
      ...extra,
      ...sessionField,
    }),
    z.strictObject({
      type: z.literal(type),
      ...partFields,
      prompt: z.literal("card"),
      card: nameField,
      meeting,
      ...extra,
      ...sessionField,
    }),
  ]);
}

export const RecordEvent = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("unit_opened"), ...unitFields, prs: unitPrs }),
  partEvent("stop_shown"),
  cardEvent("card_matched", { card: nameField, rule: nameField, label: z.enum(["Confirmed", "Likely"]) }),
  cardEvent("card_shown", {
    card: nameField,
    cardVersion,
    rule: nameField,
    label: z.enum(MATCH_LABELS),
    meeting,
    view: z.enum(["glance", "full", "compare", "closed"]),
    why: z.enum(["due", "shipped", "new", "owner"]),
    ...sessionField,
  }),
  cardEvent("card_guessed", { card: nameField, words: guessWords, ...sessionField }),
  promptEvent("prompt_offered", {}),
  promptEvent("prompt_answered", {
    words: ownerWords,
    earlier: EarlierRef.nullable(),
    earlierMissing: z.enum(["commit_gone", "other_folder"]).nullable(),
  }),
  promptEvent("prompt_skipped", {}),
  cardEvent("card_self_marked", {
    card: nameField,
    cardVersion,
    meeting,
    points: z.record(nameField, z.boolean()),
    ...sessionField,
  }),
  cardEvent("card_not_applicable", { card: nameField, rule: nameField, ...sessionField }),
  partEvent("answered"),
  z.strictObject({ type: z.literal("self_marked"), ...partFields, result: z.enum(["explained", "gap"]) }),
  Skipped,
  partEvent("not_applicable"),
  MarkWithdrawn,
  QuestionAsked,
  z.strictObject({
    type: z.literal("depth_overridden"),
    ...unitFields,
    depth: z.enum(DEPTHS),
    from: z.enum(DEPTHS).optional(),
    reason: overrideReason,
  }),
  z.strictObject({
    type: z.literal("unit_closed"),
    ...unitFields,
    endState: z.enum(END_STATES),
    prs: unitPrs,
    parts: z.array(PartKey),
  }),
]);
export type RecordEvent = z.infer<typeof RecordEvent>;

export type CardEvent = Extract<RecordEvent, { type: (typeof CARD_EVENT_TYPES)[number] }>;
export type QuestionAsked = z.infer<typeof QuestionAsked>;
export type CardMeeting = CardShown["meeting"];
export type CardShownView = CardShown["view"];
export type CardWhy = CardShown["why"];
export type EarlierRef = z.infer<typeof EarlierRef>;
export type EarlierMissing = NonNullable<Extract<CardEvent, { type: "prompt_answered" }>["earlierMissing"]>;

type CardShown = Extract<CardEvent, { type: "card_shown" }>;
type PartEvent = Extract<Exclude<StandingEvent, CardEvent | QuestionAsked>, { contentHash: ContentHash }>;

export type MarkWithdrawn = z.infer<typeof MarkWithdrawn>;
export type StandingEvent = Exclude<RecordEvent, MarkWithdrawn>;
export type MarkEvent = Extract<StandingEvent, { type: "self_marked" | "skipped" | "not_applicable" }>;

const cardEventTypes: ReadonlySet<string> = new Set(CARD_EVENT_TYPES);

export function isCardEvent(event: RecordEvent): event is CardEvent {
  return cardEventTypes.has(event.type);
}

function sessionOf(event: RecordEvent): string | undefined {
  return "session" in event ? event.session : undefined;
}

export function reviewEvents(events: readonly RecordEvent[]): RecordEvent[] {
  return events.filter((event) => sessionOf(event) === undefined);
}

export function sessionEvents(events: readonly RecordEvent[], session: string): RecordEvent[] {
  return events.filter((event) => sessionOf(event) === session);
}

export function withSession(events: readonly RecordEvent[], session: string): RecordEvent[] {
  return events.map((event) =>
    isCardEvent(event) && event.type !== "card_matched" ? { ...event, session } : event,
  );
}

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

function explains(event: PartEvent): boolean {
  return decides(event) && !(event.type === "self_marked" && event.result === "gap");
}

function recordedPart({ pr, path, contentHash, occurrence, range, commit, at }: PartEvent): RecordedPart {
  return { pr, path, contentHash, occurrence, range, commit, at };
}

function keyText({ pr, path, contentHash, occurrence }: PartKey): string {
  return JSON.stringify([pr, path, contentHash, occurrence]);
}

function isMark(event: RecordEvent): event is MarkEvent {
  return event.type === "self_marked" || event.type === "skipped" || event.type === "not_applicable";
}

export function withdrawnMarks(events: readonly RecordEvent[]): ReadonlyMap<MarkEvent, MarkWithdrawn> {
  const marks = new Map<string, MarkEvent[]>();
  const withdrawn = new Map<MarkEvent, MarkWithdrawn>();
  for (const event of events) {
    if (isMark(event)) {
      const key = keyText(event);
      marks.set(key, [...(marks.get(key) ?? []), event]);
    } else if (event.type === "mark_withdrawn") {
      const mark = marks.get(keyText(event))?.pop();
      if (mark) withdrawn.set(mark, event);
    }
  }
  return withdrawn;
}

export function standingEvents<Event extends RecordEvent>(events: readonly Event[]): Exclude<Event, MarkWithdrawn>[] {
  const withdrawn = withdrawnMarks(events);
  return events.filter(
    (event): event is Exclude<Event, MarkWithdrawn> =>
      event.type !== "mark_withdrawn" && !(isMark(event) && withdrawn.has(event)),
  );
}

export function hasStandingMark(events: readonly RecordEvent[], part: PartKey): boolean {
  const wanted = keyText(part);
  return standingEvents(events).some((event) => isMark(event) && keyText(event) === wanted);
}

function explainedKeys(events: readonly RecordEvent[]): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const event of standingEvents(events)) {
    if (isCardEvent(event) || event.type === "question_asked" || !("contentHash" in event)) continue;
    if (explains(event)) keys.add(keyText(event));
    else if (decides(event)) keys.delete(keyText(event));
  }
  return keys;
}

export function deriveState(events: readonly RecordEvent[], current: readonly PartKey[]): UnitState {
  const currentKeys = new Set(current.map(keyText));
  const parts = new Map<string, PartEvent>();
  const replaced = new Set<string>();
  const skipped: z.infer<typeof Skipped>[] = [];
  let closedAs: EndState | null = null;
  let closedWith = new Set<string>();

  for (const event of standingEvents(events)) {
    if (isCardEvent(event) || event.type === "question_asked") continue;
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
    if (explains(event)) {
      if (isCurrent) explained.push(recordedPart(event));
      else open.push({ ...recordedPart(event), reopened: true });
    } else if (isCurrent) open.push({ ...recordedPart(event), reopened: false });
  }

  const prs = new Set([...current, ...parts.values()].map(({ pr }) => pr));
  const layers = [...prs].map((pr) => ({
    pr,
    open: open.filter((part) => part.pr === pr),
    explained: explained.filter((part) => part.pr === pr),
    skipped: skipped.filter((part) => part.pr === pr),
  }));

  const changed = [...currentKeys].some((key) => !closedWith.has(key));
  const explainedAtClose = explainedKeys(events.slice(0, events.findLastIndex(({ type }) => type === "unit_closed") + 1));
  const explainedNow = explainedKeys(events);
  const unexplained =
    open.some((part) => part.reopened) ||
    [...currentKeys].some((key) => {
      const event = parts.get(key);
      const isGap = event?.type === "self_marked" && event.result === "gap";
      return isGap || (explainedAtClose.has(key) && !explainedNow.has(key));
    });
  return { layers, endState: changed || (closedAs === "can_explain" && unexplained) ? null : closedAs };
}

export function effectiveOverride(events: readonly RecordEvent[], ruleDepth: Depth) {
  const latest = events.findLast((event) => event.type === "depth_overridden");
  if (!latest) return undefined;
  const outdated = [latest.from ?? latest.depth, latest.depth].every(
    (depth) => DEPTHS.indexOf(ruleDepth) > DEPTHS.indexOf(depth),
  );
  return outdated ? undefined : latest;
}

export type PartStatus = "open" | "explained" | "gap" | "skipped" | "not_applicable";

export function partStatus(events: readonly RecordEvent[], part: PartKey): PartStatus {
  const wanted = keyText(part);
  let status: PartStatus = "open";
  for (const event of standingEvents(events)) {
    if (isCardEvent(event) || event.type === "question_asked") continue;
    if (!("contentHash" in event) || keyText(event) !== wanted) continue;
    if (event.type === "not_applicable") status = "not_applicable";
    else if (decides(event)) status = explains(event) ? "explained" : "gap";
    else if (event.type === "skipped" && status === "open") status = "skipped";
  }
  return status;
}

export function isOpen(status: PartStatus): boolean {
  return status !== "explained" && status !== "not_applicable";
}

export function openParts(events: readonly RecordEvent[], current: readonly PartKey[]): PartKey[] {
  return current.filter((part) => isOpen(partStatus(events, part)));
}

export function checkClose(
  events: readonly RecordEvent[],
  current: readonly PartKey[],
  endState: EndState,
): { ok: true } | { ok: false; open: readonly PartKey[] } {
  const open = endState === "can_explain" ? openParts(events, current) : [];
  return open.length === 0 ? { ok: true } : { ok: false, open };
}

export function eventsForPrs(events: readonly RecordEvent[], prs: readonly number[]): RecordEvent[] {
  const asked = new Set(prs);
  return events.flatMap((event): RecordEvent[] => {
    if ("contentHash" in event) return asked.has(event.pr) ? [event] : [];
    if (event.type !== "unit_closed") return [event];
    if (!prs.every((pr) => event.prs.includes(pr))) return [];
    return [{ ...event, parts: event.parts.filter((part) => asked.has(part.pr)) }];
  });
}
