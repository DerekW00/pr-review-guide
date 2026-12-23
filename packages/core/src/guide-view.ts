import { hunkLines } from "./guide-source.js";
import type { GuideOrigin, StoredCite, StoredGuide, StoredGuideRead } from "./guide.js";
import { partStatus, reviewEvents, type PartKey, type RecordEvent } from "./record.js";
import { DEPTHS, maxDepth, type Depth } from "./types.js";
import type { HunkView, UnitView } from "./views.js";

export const MODEL_LABEL = "Written by a model";
export const RAISED_LABEL = "raised by a model";

export function modelTextOpen({
  depth,
  ruleDepth,
  events,
  parts,
}: {
  depth: Depth;
  ruleDepth: Depth;
  events: readonly RecordEvent[];
  parts: readonly PartKey[];
}): boolean {
  const deepest = maxDepth(depth, ruleDepth);
  if (deepest === "Skim" || deepest === "Standard") return true;
  const prompted = reviewEvents(events).some(({ type }) => type === "prompt_answered" || type === "prompt_skipped");
  return prompted || parts.some((part) => partStatus(events, part) !== "open");
}

export interface CiteView {
  readonly pr: number;
  readonly path: string;
  readonly side: "old" | "new";
  readonly line: number;
  readonly text: string;
}

export interface GuideStopView {
  readonly id: string;
  readonly title: string;
  readonly reason: string;
  readonly cite: CiteView;
  readonly hunks: readonly PartKey[];
}

export type GuideView =
  | { readonly state: "unreadable" }
  | { readonly state: "outdated" }
  | { readonly state: "closed" }
  | {
      readonly state: "open";
      readonly stops: readonly GuideStopView[];
      readonly context: readonly { readonly text: string; readonly cite: CiteView | null }[];
      readonly question: string;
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

function citesOf({ stops, context, raiseDepth }: StoredGuide): StoredCite[] {
  return [
    ...stops.map((stop) => stop.cite),
    ...context.flatMap((each) => each.cite ?? []),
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
  return {
    state: "open",
    stops: stored.stops.map(({ title, reason, cite, hunks: parts }, index) => ({
      id: `g${index + 1}`,
      title,
      reason,
      cite: cited(cite),
      hunks: parts,
    })),
    context: stored.context.map(({ text, cite }) => ({ text, cite: cite && cited(cite) })),
    question: stored.question,
    raised: higher ? { depth: raiseDepth.depth, reason: raiseDepth.reason, cite: cited(raiseDepth.cite) } : null,
    ...(stored.origin && { origin: stored.origin }),
  };
}

function guideView(view: UnitView, stored: StoredGuide | "unreadable", events: readonly RecordEvent[]): GuideView {
  if (stored === "unreadable") return { state: "unreadable" };
  const present = view.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
  const guide = openGuide(view, new Map(present.map((hunk) => [keyText(hunk.part), hunk])), stored);
  if (!guide) return { state: "outdated" };
  const { depth, ruleDepth } = view;
  const open = modelTextOpen({ depth, ruleDepth, events, parts: present.map((hunk) => hunk.part) });
  return open ? guide : { state: "closed" };
}

export function withGuide(view: UnitView, stored: StoredGuideRead, events: readonly RecordEvent[]): UnitView {
  return stored === null ? view : { ...view, guide: guideView(view, stored, events) };
}
