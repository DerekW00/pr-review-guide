import {
  changedLogicLines,
  defaultStops,
  deriveState,
  effectiveOverride,
  eventsForPrs,
  githubPrUrl,
  hitDepth,
  hunkTexts,
  layersOf,
  minutesFor,
  openParts,
  parseFile,
  partStatus,
  placeThreads,
  unitTimeBand,
  type Depth,
  type HunkKey,
  type HunkView,
  type LayerView,
  type Minutes,
  type PartKey,
  type ReadUnit,
  type RecordEvent,
  type ReviewThread,
  type UnitView,
} from "@prg/core";
import type { TriagedLayer, TriagedUnit } from "./load-units.js";
import { linksFor, type Settings } from "./settings.js";

export const THREADS_UNREAD = "review threads: could not be read from GitHub";

export type LayerThreads = readonly ReviewThread[] | null;

export function currentParts({ unit }: TriagedUnit): PartKey[] {
  return layersOf(unit).flatMap((pr) =>
    pr.files.flatMap(parseFile).map(({ path, contentHash, occurrence }) => ({
      pr: pr.ref.number,
      path,
      contentHash,
      occurrence,
    })),
  );
}

export function unitEvents({ unit }: TriagedUnit, history: readonly RecordEvent[]): RecordEvent[] {
  return eventsForPrs(
    history,
    layersOf(unit).map((pr) => pr.ref.number),
  );
}

export function unitMinutes({ unit }: TriagedUnit, depth: Depth, read: readonly ReadUnit[]): Minutes {
  const prs = layersOf(unit);
  const lines = prs.reduce((sum, pr) => sum + changedLogicLines(pr.files), 0);
  return minutesFor({ depth, lines, prs: prs.length }, read);
}

function keyText({ path, contentHash, occurrence }: HunkKey): string {
  return JSON.stringify([path, contentHash, occurrence]);
}

function layerView(
  { pr, triage, pack }: TriagedLayer,
  threads: LayerThreads,
  events: readonly RecordEvent[],
): LayerView {
  const hunks = pr.files.flatMap(parseFile);
  const texts = pr.files.flatMap(hunkTexts);
  const placed = placeThreads(hunks, threads ?? []);
  const views = new Map(
    hunks.map((hunk, index): [string, HunkView] => {
      const part = {
        pr: pr.ref.number,
        path: hunk.path,
        contentHash: hunk.contentHash,
        occurrence: hunk.occurrence,
      };
      const view = {
        part,
        oldRange: hunk.oldRange,
        newRange: hunk.newRange,
        text: texts[index] ?? "",
        status: partStatus(events, part),
        threads: placed.byHunk[index] ?? [],
      };
      return [keyText(hunk), view];
    }),
  );
  return {
    ref: pr.ref,
    links: { github: githubPrUrl(pr.ref) },
    title: pr.title,
    commit: pr.headSha,
    depth: triage.depth,
    timeBand: triage.timeBand,
    hits: triage.hits,
    logicLines: changedLogicLines(pr.files),
    sizeDecides: !triage.hits.some((hit) => hitDepth(hit, pack.areaDepths) === triage.depth),
    notChecked: threads === null ? [...triage.notChecked, THREADS_UNREAD] : triage.notChecked,
    stops: defaultStops(hunks, triage.hits, pack.areaDepths).map((stop) => ({
      id: stop.id,
      title: stop.title,
      hunks: stop.hunks.flatMap((key) => views.get(keyText(key)) ?? []),
    })),
    otherThreads: placed.other,
  };
}

export function buildUnitView(
  triaged: TriagedUnit,
  threads: readonly LayerThreads[],
  history: readonly RecordEvent[],
): UnitView {
  const { id, layers, depth } = triaged;
  const events = unitEvents(triaged, history);
  const current = currentParts(triaged);
  const override = effectiveOverride(events, depth);
  const shownDepth = override?.depth ?? depth;
  return {
    id,
    depth: shownDepth,
    ruleDepth: depth,
    override: override ? { depth: override.depth, reason: override.reason } : null,
    timeBand: unitTimeBand(layers.map((layer) => layer.triage)),
    minutes: unitMinutes(triaged, shownDepth, []),
    layers: layers.map((layer, index) => layerView(layer, threads[index] ?? null, events)),
    openHunks: openParts(events, current).length,
    endState: deriveState(events, current).endState,
  };
}

export function withLinks(view: UnitView, settings: Settings, { layers }: TriagedUnit): UnitView {
  return {
    ...view,
    layers: view.layers.map((layer, index) => ({
      ...layer,
      links: linksFor(settings, layer.ref, layers[index]?.repository ?? null),
    })),
  };
}
