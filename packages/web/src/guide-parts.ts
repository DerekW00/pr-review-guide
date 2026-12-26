import {
  showBidi,
  type GuideConceptView,
  type GuideStopView,
  type GuideView,
  type HunkView,
  type LayerView,
  type ReadingView,
  type UnitView,
} from "@prg/core";
import { hunkId, samePart } from "./parts.js";

export type ReadingOrder = "rules" | "model";

export type OpenGuide = Extract<GuideView, { state: "open" }>;

export interface GuidePart {
  readonly number: number;
  readonly stop: GuideStopView;
  readonly concepts: readonly GuideConceptView[];
}

export interface OpenSections {
  readonly stops: ReadonlySet<string>;
  readonly supporting: boolean;
}

export const NO_SECTIONS: OpenSections = { stops: new Set<string>(), supporting: false };

export function openGuideOf(view: UnitView | null): OpenGuide | null {
  return view?.guide?.state === "open" ? view.guide : null;
}

export function partsOf({ stops, concepts }: OpenGuide): GuidePart[] {
  const isCore = ({ kind }: GuideStopView) => kind === "core";
  return [...stops.filter(isCore), ...stops.filter((stop) => !isCore(stop))].map((stop, index) => ({
    number: index + 1,
    stop,
    concepts: concepts.filter(({ stopId }) => stopId === stop.id),
  }));
}

export function guideHunks({ hunks }: GuideStopView, layers: readonly LayerView[]): HunkView[] {
  const present = layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
  return hunks.flatMap((part) => present.filter((hunk) => samePart(hunk.part, part)));
}

export function sameGuide(a: OpenGuide | null, b: OpenGuide | null): boolean {
  return JSON.stringify(a?.stops) === JSON.stringify(b?.stops);
}

export function onlySectionOf({ stops }: OpenGuide, hunk: string | null): OpenSections {
  const stop = stops.find(({ hunks }) => hunks.some((part) => hunkId(part) === hunk));
  return stop ? withStop(NO_SECTIONS, stop) : NO_SECTIONS;
}

export function countUnmarked(hunks: readonly HunkView[]): number {
  return hunks.filter(({ status }) => status === "open").length;
}

export function isMarked({ stop }: GuidePart, layers: readonly LayerView[]): boolean {
  const hunks = guideHunks(stop, layers);
  return hunks.length > 0 && countUnmarked(hunks) === 0;
}

export function nextPart(
  parts: readonly GuidePart[],
  { number }: GuidePart,
  layers: readonly LayerView[],
): GuidePart | null {
  const inTurn = [...parts.slice(number), ...parts.slice(0, number)];
  return inTurn.find(({ stop }) => countUnmarked(guideHunks(stop, layers)) > 0) ?? null;
}

export function partAfter(
  parts: readonly GuidePart[],
  part: GuidePart,
  layers: readonly LayerView[],
  locked: boolean,
): GuidePart | null {
  const later = parts.slice(part.number);
  if (locked) return later[0] ?? null;
  if (isMarked(part, layers)) return nextPart(parts, part, layers);
  return later.find(({ stop }) => countUnmarked(guideHunks(stop, layers)) > 0) ?? null;
}

export function endText({ number }: GuidePart, total: number): string {
  return `Section ${number} of ${total} is marked. Your marks are saved.`;
}

const LIST = new Intl.ListFormat("en", { type: "conjunction" });

export function backText(parts: readonly GuidePart[], layers: readonly LayerView[], hunk: string): string | null {
  const hunks = parts.flatMap(({ stop }) => guideHunks(stop, layers));
  const unmarked = countUnmarked(hunks);
  const at = parts.find(({ stop }) => stop.hunks.some((part) => hunkId(part) === hunk));
  if (!at || unmarked === hunks.length) return null;
  if (unmarked === 0) return "You are back. Every section is marked.";
  const done = parts.filter((part) => isMarked(part, layers)).map(({ number }) => String(number));
  const back = `You are back at section ${at.number}, ${showBidi(at.stop.title)}.`;
  if (done.length === 0) return back;
  return `${back} ${done.length === 1 ? "Section" : "Sections"} ${LIST.format(done)} ${done.length === 1 ? "is" : "are"} marked.`;
}

export function leftText(
  parts: readonly GuidePart[],
  { stops }: OpenGuide,
  { stopId, leftAt, day }: NonNullable<ReadingView["resume"]>,
): string {
  const left = leftAt === null ? undefined : stops[leftAt - 1];
  const at = parts.find(({ stop }) => stop.id === left?.id);
  if (!at) return `You left on ${day}. That section has changed.`;
  const opened = parts.find(({ stop }) => stop.id === stopId);
  return opened && opened !== at
    ? `You read section ${at.number} to the end on ${day}. This is section ${opened.number}.`
    : `You left at section ${at.number} on ${day}.`;
}

const MOST_NAMED = 3;

export function notReadText(parts: readonly GuidePart[], flagged: ReadingView["flagged"]): string | null {
  const named = parts.flatMap(({ number, stop }) => {
    const found = flagged.find(({ stopId }) => stopId === stop.id);
    return found ? [`${number}. ${stop.title} (${found.area})`] : [];
  });
  if (named.length === 0) return null;
  const more = named.length - MOST_NAMED;
  return showBidi(`Not read to the end: ${named.slice(0, MOST_NAMED).join(", ")}${more > 0 ? ` and ${more} more` : ""}`);
}

export function isShown({ stops, supporting }: OpenSections, { id, kind }: GuideStopView): boolean {
  return stops.has(id) && (kind === "core" || supporting);
}

export function withStop(sections: OpenSections, { id, kind }: GuideStopView): OpenSections {
  return { stops: new Set(sections.stops).add(id), supporting: sections.supporting || kind === "supporting" };
}

export function withoutStop(sections: OpenSections, { id }: GuideStopView): OpenSections {
  return { ...sections, stops: new Set([...sections.stops].filter((each) => each !== id)) };
}

export function withGroup(sections: OpenSections, open: boolean): OpenSections {
  return { ...sections, supporting: open };
}

export function sectionId(stopId: string): string {
  return `section-${stopId}`;
}

export function sectionTextId(stopId: string): string {
  return `section-text-${stopId}`;
}

export function sectionEndId(stopId: string): string {
  return `section-end-${stopId}`;
}

export function sectionNextId(stopId: string): string {
  return `section-next-${stopId}`;
}

export const BACK_ID = "back-at";
