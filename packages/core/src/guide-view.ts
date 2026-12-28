import { hunkLines } from "./guide-source.js";
import type { GuideOrigin, StopKind, StoredCite, StoredGuide, StoredGuideRead } from "./guide.js";
import type { PartKey } from "./record.js";
import { DEPTHS, type Depth } from "./types.js";
import type { HunkView, UnitView } from "./views.js";

export const MODEL_LABEL = "Written by a model";
export const RAISED_LABEL = "raised by a model";
export const CONCEPT_LABEL = "General idea, not about this repo";

export interface CiteView {
  readonly pr: number;
  readonly path: string;
  readonly side: "old" | "new";
  readonly line: number;
  readonly lastLine?: number;
  readonly text: string;
}

export interface GuideAnswerView {
  readonly text: string;
  readonly cite: CiteView;
}

export interface GuideStopView {
  readonly id: string;
  readonly title: string;
  readonly kind: StopKind;
  readonly reason: string;
  readonly look: string | null;
  readonly cite: CiteView;
  readonly answer?: CiteView;
  readonly says?: string;
  readonly hunks: readonly PartKey[];
}

export interface GuideConceptView {
  readonly id: string;
  readonly name: string;
  readonly explains: string;
  readonly here: { readonly text: string; readonly cite: CiteView };
  readonly question: string;
  readonly points: readonly string[];
  readonly stopId: string;
}

export type GuideView =
  | { readonly state: "unreadable" }
  | { readonly state: "outdated" }
  | {
      readonly state: "open";
      readonly summary: string | null;
      readonly why?: string;
      readonly stops: readonly GuideStopView[];
      readonly concepts: readonly GuideConceptView[];
      readonly context: readonly { readonly text: string; readonly cite: CiteView | null }[];
      readonly question: string;
      readonly answer?: GuideAnswerView;
      readonly raised: { readonly depth: Depth; readonly reason: string; readonly cite: CiteView } | null;
      readonly origin?: GuideOrigin;
    };

type OpenGuide = Extract<GuideView, { state: "open" }>;

function keyText({ pr, path, contentHash, occurrence }: PartKey): string {
  return JSON.stringify([pr, path, contentHash, occurrence]);
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
}

function sameCommits(view: UnitView, stored: StoredGuide): boolean {
  return sameList(
    view.layers.map(({ ref, commit }) => `${ref.number} ${commit}`),
    stored.commits.map(({ pr, commit }) => `${pr} ${commit}`),
  );
}

function citeView(hunks: ReadonlyMap<string, HunkView>, { part, line }: StoredCite): CiteView | null {
  const hunk = hunks.get(keyText(part));
  const found = hunk && hunkLines(hunk, hunk.text)[line - 1];
  if (!found) return null;
  return { pr: part.pr, path: part.path, side: found.side, line: found.fileLine, text: found.text };
}

function citesOf({ stops, concepts = [], context, answer, raiseDepth }: StoredGuide): StoredCite[] {
  return [
    ...stops.map((stop) => stop.cite),
    ...stops.flatMap((stop) => stop.answer ?? []),
    ...concepts.map(({ here }) => here.cite),
    ...context.flatMap((each) => each.cite ?? []),
    ...(answer ? [answer.cite] : []),
    ...(raiseDepth ? [raiseDepth.cite] : []),
  ];
}

function openGuide(view: UnitView, hunks: ReadonlyMap<string, HunkView>, stored: StoredGuide): OpenGuide | null {
  if (!sameCommits(view, stored)) return null;
  const placed = stored.stops.flatMap((stop) => stop.hunks.map(keyText));
  if (!sameList(placed, [...hunks.keys()])) return null;
  if (citesOf(stored).some((cite) => !citeView(hunks, cite))) return null;

  const cited = (cite: StoredCite) => citeView(hunks, cite)!;
  const { raiseDepth } = stored;
  const higher = raiseDepth && DEPTHS.indexOf(raiseDepth.depth) > DEPTHS.indexOf(view.ruleDepth);
  const stops = stored.stops.map(({ title, kind = "core", reason, look = null, says, cite, answer, hunks: parts }, index) => ({
    id: `g${index + 1}`,
    title,
    kind,
    reason,
    look,
    cite: cited(cite),
    ...(answer && { answer: cited(answer) }),
    ...(says !== undefined && { says }),
    hunks: parts,
  }));
  const stopIds = new Map(stops.flatMap(({ id, hunks: parts }) => parts.map((part) => [keyText(part), id] as const)));
  return {
    state: "open",
    summary: stored.summary ?? null,
    ...(stored.why && { why: stored.why }),
    stops,
    concepts: (stored.concepts ?? []).map(({ here, ...concept }, index) => ({
      id: `c${index + 1}`,
      ...concept,
      here: { text: here.text, cite: cited(here.cite) },
      stopId: stopIds.get(keyText(here.cite.part))!,
    })),
    context: stored.context.map(({ text, cite }) => ({ text, cite: cite && cited(cite) })),
    question: stored.question,
    ...(stored.answer && { answer: { text: stored.answer.text, cite: cited(stored.answer.cite) } }),
    raised: higher ? { depth: raiseDepth.depth, reason: raiseDepth.reason, cite: cited(raiseDepth.cite) } : null,
    ...(stored.origin && { origin: stored.origin }),
  };
}

function guideView(view: UnitView, stored: StoredGuide | "unreadable"): GuideView {
  if (stored === "unreadable") return { state: "unreadable" };
  const present = view.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
  return openGuide(view, new Map(present.map((hunk) => [keyText(hunk.part), hunk])), stored) ?? { state: "outdated" };
}

export function withGuide(view: UnitView, stored: StoredGuideRead): UnitView {
  return stored === null ? view : { ...view, guide: guideView(view, stored) };
}
