import type { GuideConceptView, GuideStopView, GuideView, HunkView, LayerView, UnitView } from "@prg/core";
import { samePart } from "./parts.js";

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

export function sectionsAtFirst({ stops }: OpenGuide): OpenSections {
  const core = stops.filter(({ kind }) => kind === "core").map(({ id }) => id);
  return core.length === 0 ? withGroup(NO_SECTIONS, stops, true) : { stops: new Set(core), supporting: false };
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

export function withGroup(sections: OpenSections, stops: readonly GuideStopView[], open: boolean): OpenSections {
  const inGroup = stops.filter(({ kind }) => kind === "supporting").map(({ id }) => id);
  return { stops: open ? new Set([...sections.stops, ...inGroup]) : sections.stops, supporting: open };
}

export function sectionId(stopId: string): string {
  return `section-${stopId}`;
}

export function sectionTextId(stopId: string): string {
  return `section-text-${stopId}`;
}

export function conceptDomId(conceptId: string): string {
  return `concept-${conceptId}`;
}
