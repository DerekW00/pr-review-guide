export interface Span {
  readonly top: number;
  readonly bottom: number;
}

export interface Region {
  readonly id: string;
  readonly span: Span | null;
}

const READING_LINE = 0.28;
export const SETTLE_MS = 500;
const ONCE_KEYS: ReadonlySet<string> = new Set(["1", "2", "3", "4", "u", "f", "F", "g", "l"]);

export function readingLine(free: Span): number {
  return free.top + READING_LINE * (free.bottom - free.top);
}

function distanceTo(span: Span, line: number): number {
  if (span.top > line) return span.top - line;
  return Math.max(0, line - span.bottom);
}

function covers({ top, bottom }: Span, line: number): boolean {
  return top <= line && bottom > line;
}

function fillsHalf({ top, bottom }: Span, free: Span): boolean {
  const seen = Math.min(bottom, free.bottom) - Math.max(top, free.top);
  return seen >= (free.bottom - free.top) / 2;
}

function whollyIn({ top, bottom }: Span, free: Span): boolean {
  return top >= free.top && bottom <= free.bottom;
}

interface PlacedHunks {
  readonly regions: readonly Region[];
  readonly free: Span;
}

export function mayMark({ regions, id, free }: PlacedHunks & { readonly id: string }): boolean {
  if (free.bottom <= free.top) return false;
  const span = regions.find((region) => region.id === id)?.span ?? null;
  if (span === null) return false;
  const line = readingLine(free);
  if (covers(span, line) || whollyIn(span, free)) return true;
  const otherOnLine = regions.some((region) => region.span !== null && covers(region.span, line));
  return !otherOnLine && fillsHalf(span, free);
}

export interface ScrollMoment extends PlacedHunks {
  readonly current: string | null;
  readonly held: boolean;
}

export function pickCurrent({ regions, current, free, held }: ScrollMoment): string | null {
  if (held || (current !== null && mayMark({ regions, id: current, free }))) return current;
  const line = readingLine(free);
  const onLine = regions.find(({ span }) => span !== null && covers(span, line));
  if (onLine) return onLine.id;
  let nearest: { readonly id: string; readonly distance: number } | null = null;
  for (const { id, span } of regions) {
    if (span === null) continue;
    const distance = distanceTo(span, line);
    if (nearest === null || distance < nearest.distance) nearest = { id, distance };
  }
  return nearest?.id ?? current;
}

export interface ReaderFocus {
  readonly inField: boolean;
  readonly inText: boolean;
  readonly atDraft: boolean;
}

export function currentHeld({ inField, atDraft }: ReaderFocus): boolean {
  return inField || atDraft;
}

export interface MarkMoment {
  readonly locked: boolean;
  readonly saving: boolean;
  readonly allowed: boolean;
  readonly settling: boolean;
  readonly inPlace: boolean;
}

export type MarkDecision = "mark" | "bring_into_view" | "just_moved" | "still_saving" | "ignore";

export function markDecision({ locked, saving, allowed, settling, inPlace }: MarkMoment): MarkDecision {
  if (locked) return "ignore";
  if (saving) return "still_saving";
  if (!allowed) return "ignore";
  if (settling) return "just_moved";
  return inPlace ? "mark" : "bring_into_view";
}

export interface SavedMoment {
  readonly pressedOn: string | null;
  readonly now: string | null;
  readonly typing: boolean;
  readonly covered: boolean;
}

export function goesOn({ pressedOn, now, typing, covered }: SavedMoment): boolean {
  return pressedOn === now && !typing && !covered;
}

export function settling(movedAt: number | null, now: number): boolean {
  return movedAt !== null && now - movedAt < SETTLE_MS;
}

export function ignoresRepeat(key: string, repeat: boolean): boolean {
  return repeat && ONCE_KEYS.has(key);
}
