import { utf8ToBytes } from "@noble/hashes/utils.js";
import { z } from "zod";
import { RAISED_LABEL } from "./guide-view.js";
import { PartKey } from "./record.js";
import { hitDepth } from "./triage.js";
import { DEPTHS, type Depth, type HitSide } from "./types.js";
import type { HunkView, UnitView } from "./views.js";

export const TIME_LIMITS = { sections: 500, concepts: 200, bytes: 256 * 1024 } as const;

const FEWEST_SECONDS = 5;
const LAST_FROM_SECONDS = 20;

const count = z.int().nonnegative();
const positive = z.int().positive();
const isoDay = z.iso.date();

const Section = z.strictObject({
  first: PartKey.nullable(),
  lines: count,
  seconds: count,
  endSeen: z.boolean(),
  day: isoDay,
});

const Concept = z.strictObject({ name: z.string().min(1), day: isoDay });

export const TimeFile = z.strictObject({
  version: z.literal(1),
  unit: z.string().min(1),
  depth: z.enum(DEPTHS),
  lines: count,
  prs: positive,
  last: PartKey.nullable(),
  sections: z.array(Section).max(TIME_LIMITS.sections),
  concepts: z.array(Concept).max(TIME_LIMITS.concepts),
});
export type TimeFile = z.infer<typeof TimeFile>;

export type AddedTime =
  | {
      readonly first: PartKey | null;
      readonly lines: number;
      readonly seconds: number;
      readonly endSeen: boolean;
    }
  | { readonly concept: string };

export interface Flagged {
  readonly pr: number;
  readonly path: string;
  readonly side: HitSide;
  readonly line: number;
  readonly area: string;
}

export interface KeptTime {
  readonly keptIn: ReadingView["keptIn"];
  readonly others: readonly TimeFile[];
}

export interface ReadingView {
  readonly keptIn: { readonly host: string; readonly folder: string };
  readonly resume: { readonly stopId: string; readonly leftAt: number | null; readonly day: string } | null;
  readonly flagged: readonly { readonly stopId: string; readonly area: string }[];
  readonly readStops: readonly string[];
  readonly explained: readonly { readonly conceptId: string; readonly day: string; readonly unit: string }[];
}

interface ReadStop {
  readonly id: string;
  readonly first: string | null;
  readonly parts: readonly PartKey[];
  readonly read: boolean;
}

export function isReadToEnd(section: { lines: number; seconds: number; endSeen: boolean }): boolean {
  return section.endSeen && section.seconds >= Math.max(FEWEST_SECONDS, section.lines);
}

function keyText(part: PartKey | null): string {
  return JSON.stringify(part && [part.pr, part.path, part.contentHash, part.occurrence]);
}

function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function withoutOldest<T extends { readonly day: string }>(entries: readonly T[]): T[] {
  const oldest = entries.reduce((found, entry) => (entry.day < found.day ? entry : found));
  return entries.toSpliced(entries.indexOf(oldest), 1);
}

function bounded(file: TimeFile): TimeFile {
  let { sections, concepts } = file;
  while (sections.length > TIME_LIMITS.sections) sections = withoutOldest(sections);
  while (concepts.length > TIME_LIMITS.concepts) concepts = withoutOldest(concepts);
  const tooBig = () => utf8ToBytes(JSON.stringify({ ...file, sections, concepts })).length > TIME_LIMITS.bytes;
  while (sections.length > 0 && tooBig()) sections = withoutOldest(sections);
  return { ...file, sections, concepts };
}

export function addTime(file: TimeFile, added: readonly AddedTime[], day: string): TimeFile {
  const sections = [...file.sections];
  let { concepts, last } = file;
  for (const item of added) {
    if ("concept" in item) {
      const name = nameKey(item.concept);
      concepts = [...concepts.filter((concept) => nameKey(concept.name) !== name), { name: item.concept, day }];
      continue;
    }
    const { first, lines } = item;
    const index = sections.findIndex((section) => keyText(section.first) === keyText(first));
    const seconds = item.seconds + (sections[index]?.seconds ?? 0);
    const endSeen = item.endSeen || (sections[index]?.endSeen ?? false);
    sections.splice(index < 0 ? sections.length : index, 1, { first, lines, seconds, endSeen, day });
    if (first && seconds >= LAST_FROM_SECONDS) last = first;
  }
  return bounded({ ...file, last, sections, concepts });
}

export function flaggedLines(view: UnitView, areaDepths?: Readonly<Record<string, Depth>>): readonly Flagged[] {
  const rank = (depth: Depth) => DEPTHS.indexOf(depth);
  const hits = view.layers
    .flatMap(({ ref, hits }) => hits.map((hit) => ({ pr: ref.number, hit, depth: hitDepth(hit, areaDepths) })))
    .filter(({ depth }) => rank(depth) >= rank("Deep"))
    .sort((a, b) => rank(b.depth) - rank(a.depth))
    .map(({ pr, hit: { path, side, line, area } }) => ({ pr, path, side, line, area }));
  const raised = view.guide?.state === "open" ? view.guide.raised : null;
  if (!raised) return hits;
  const { pr, path, side, line } = raised.cite;
  return [...hits, { pr, path, side, line, area: RAISED_LABEL }];
}

function holds(hunk: HunkView, { pr, path, side, line }: Flagged): boolean {
  if (hunk.part.pr !== pr || hunk.part.path !== path) return false;
  if (side === "file") return true;
  const { start, count } = side === "old" ? hunk.oldRange : hunk.newRange;
  return line >= start && line < start + count;
}

function readStopsOf(file: TimeFile | null, view: UnitView): readonly ReadStop[] {
  if (view.guide?.state !== "open") return [];
  const entries = new Map(file?.sections.map((section) => [keyText(section.first), section]));
  return view.guide.stops.map(({ id, hunks }) => {
    const first = hunks[0] ? keyText(hunks[0]) : null;
    const entry = first === null ? undefined : entries.get(first);
    return { id, first, parts: hunks, read: entry !== undefined && isReadToEnd(entry) };
  });
}

function resumeAt(file: TimeFile | null, stops: readonly ReadStop[]): ReadingView["resume"] {
  if (!file?.last) return null;
  const last = keyText(file.last);
  const left = file.sections.find((section) => keyText(section.first) === last);
  if (!left) return null;
  const index = stops.findIndex((stop) => stop.first === last);
  const at = stops[index];
  const unread = (stop: ReadStop) => !stop.read;
  const target =
    at && !at.read ? at : (stops.slice(index + 1).find(unread) ?? stops.find(unread) ?? at ?? stops[0]);
  return target ? { stopId: target.id, leftAt: at ? index + 1 : null, day: left.day } : null;
}

function flaggedUnread(
  view: UnitView,
  stops: readonly ReadStop[],
  flagged: readonly Flagged[],
): ReadingView["flagged"] {
  const hunks = new Map(
    view.layers.flatMap((layer) =>
      layer.stops.flatMap((stop) => stop.hunks.map((hunk) => [keyText(hunk.part), hunk] as const)),
    ),
  );
  return stops
    .filter((stop) => !stop.read)
    .flatMap((stop) => {
      const found = flagged.find((line) =>
        stop.parts.some((part) => {
          const hunk = hunks.get(keyText(part));
          return hunk !== undefined && holds(hunk, line);
        }),
      );
      return found ? [{ stopId: stop.id, area: found.area }] : [];
    });
}

function explainedBefore(view: UnitView, others: readonly TimeFile[]): ReadingView["explained"] {
  if (view.guide?.state !== "open") return [];
  const earlier = others
    .filter((file) => file.unit !== view.id)
    .flatMap(({ unit, concepts }) => concepts.map(({ name, day }) => ({ name: nameKey(name), day, unit })))
    .sort((a, b) => b.day.localeCompare(a.day));
  return view.guide.concepts.flatMap(({ id, name }) => {
    const found = earlier.find((concept) => concept.name === nameKey(name));
    return found ? [{ conceptId: id, day: found.day, unit: found.unit }] : [];
  });
}

export function readingView(
  file: TimeFile | null,
  view: UnitView,
  flagged: readonly Flagged[],
  { keptIn, others }: KeptTime,
): ReadingView {
  const stops = readStopsOf(file, view);
  return {
    keptIn,
    resume: resumeAt(file, stops),
    flagged: flaggedUnread(view, stops, flagged),
    readStops: stops.filter((stop) => stop.read).map((stop) => stop.id),
    explained: explainedBefore(view, others),
  };
}
