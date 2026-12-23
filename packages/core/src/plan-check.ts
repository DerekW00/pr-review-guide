import { hunkKey } from "./diff.js";
import { hitDepth, isGeneratedPath, isTestPath } from "./triage.js";
import {
  DEPTHS,
  type AreaHit,
  type Depth,
  type Hunk,
  type HunkKey,
  type PlanCheckResult,
  type Stop,
} from "./types.js";

export const NOT_PLACED_STOP_ID = "not-placed";

export function keyText(k: HunkKey): string {
  return `${k.path}\u0000${k.contentHash}\u0000${k.occurrence}`;
}

export function planCheck(hunks: readonly Hunk[], stops: readonly Stop[]): PlanCheckResult {
  const seen = new Map<string, number>();
  const placed = stops.flatMap((s) => s.hunks);
  for (const k of placed) seen.set(keyText(k), (seen.get(keyText(k)) ?? 0) + 1);

  const wanted = hunks.map(hunkKey);
  const wantedTexts = new Set(wanted.map(keyText));
  const missing = wanted.filter((k) => !seen.has(keyText(k)));
  const duplicatedTexts = new Set<string>();
  const duplicated = placed.filter((k) => {
    const text = keyText(k);
    const extra = (seen.get(text) ?? 0) > 1 || !wantedTexts.has(text);
    if (!extra || duplicatedTexts.has(text)) return false;
    duplicatedTexts.add(text);
    return true;
  });

  return missing.length === 0 && duplicated.length === 0
    ? { ok: true }
    : { ok: false, missing, duplicated };
}

interface Placement {
  readonly area: string;
  readonly rank: number;
}

interface Group {
  readonly id: string;
  rank: number;
  firstPath: string;
  readonly keys: HunkKey[];
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

const DOC_PATH = /\.(md|mdx|txt)$/i;

function readingGroup(path: string): number {
  if (isGeneratedPath(path) || DOC_PATH.test(path)) return 2;
  return isTestPath(path) ? 1 : 0;
}

function inReadingOrder(a: HunkKey, b: HunkKey): number {
  return readingGroup(a.path) - readingGroup(b.path) || compareText(a.path, b.path);
}

export function hunkHolds(hunk: Hunk, { path, side, line }: AreaHit): boolean {
  if (path !== hunk.path) return false;
  if (side === "file") return true;
  const { start, count } = side === "old" ? hunk.oldRange : hunk.newRange;
  return line >= start && line < start + count;
}

function placementOf(
  hunk: Hunk,
  hits: readonly AreaHit[],
  areaDepths: Readonly<Record<string, Depth>> | undefined,
): Placement {
  const [best] = hits
    .filter((hit) => hit.label !== "Possible" && hunkHolds(hunk, hit))
    .map((hit) => ({ area: hit.area, rank: DEPTHS.indexOf(hitDepth(hit, areaDepths)) }))
    .sort((a, b) => b.rank - a.rank || compareText(a.area, b.area));
  return best ?? { area: NOT_PLACED_STOP_ID, rank: -1 };
}

export function defaultStops(
  hunks: readonly Hunk[],
  hits: readonly AreaHit[],
  areaDepths?: Readonly<Record<string, Depth>>,
): Stop[] {
  const groups = new Map<string, Group>();
  for (const hunk of hunks) {
    const { area, rank } = placementOf(hunk, hits, areaDepths);
    const group = groups.get(area) ?? { id: area, rank, firstPath: hunk.path, keys: [] };
    group.rank = Math.max(group.rank, rank);
    if (compareText(hunk.path, group.firstPath) < 0) group.firstPath = hunk.path;
    group.keys.push(hunkKey(hunk));
    groups.set(area, group);
  }
  return [...groups.values()]
    .sort((a, b) => b.rank - a.rank || compareText(a.firstPath, b.firstPath) || compareText(a.id, b.id))
    .map(({ id, keys }) => ({
      id,
      title: id === NOT_PLACED_STOP_ID ? "Not placed by a rule" : id,
      hunks: keys.sort(inReadingOrder),
    }));
}
