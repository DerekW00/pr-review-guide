export interface Span {
  readonly top: number;
  readonly bottom: number;
}

export interface Region {
  readonly id: string;
  readonly span: Span | null;
}

const READING_LINE = 0.28;
const MARK_KEYS: ReadonlySet<string> = new Set(["1", "2", "3", "4"]);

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

function keepsPlace({ span }: Region, free: Span): boolean {
  if (span === null) return true;
  return covers(span, readingLine(free)) || (span.top >= free.top && span.bottom <= free.bottom);
}

export function holds(region: Region | null, free: Span): boolean {
  if (region === null) return false;
  return keepsPlace(region, free) || (region.span !== null && fillsHalf(region.span, free));
}

export interface ScrollMoment {
  readonly regions: readonly Region[];
  readonly current: string | null;
  readonly free: Span;
  readonly held: boolean;
}

export function pickCurrent({ regions, current, free, held }: ScrollMoment): string | null {
  if (held) return current;
  const line = readingLine(free);
  const own = regions.find(({ id }) => id === current);
  if (own) {
    const otherOnLine = regions.some(({ span }) => span !== null && covers(span, line));
    if (keepsPlace(own, free) || (!otherOnLine && holds(own, free))) return current;
  }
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
  readonly inPlace: boolean;
}

export type MarkDecision = "mark" | "bring_into_view" | "still_saving" | "ignore";

export function markDecision({ locked, saving, allowed, inPlace }: MarkMoment): MarkDecision {
  if (locked) return "ignore";
  if (saving) return "still_saving";
  if (!allowed) return "ignore";
  return inPlace ? "mark" : "bring_into_view";
}

export interface SavedMoment {
  readonly pressedOn: string | null;
  readonly now: string | null;
  readonly typing: boolean;
}

export function goesOn({ pressedOn, now, typing }: SavedMoment): boolean {
  return pressedOn === now && !typing;
}

export function ignoresRepeat(key: string, repeat: boolean): boolean {
  return repeat && MARK_KEYS.has(key);
}
