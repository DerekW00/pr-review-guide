import { hunkKey, parseFile, parseSections } from "./diff.js";
import { hunkHolds, keyText } from "./plan-check.js";
import type { PartKey } from "./record.js";
import { matchRules, type RulePack } from "./rules.js";
import type { AreaHit, ChangedFile, HitSide, Hunk, LineRange, MatchLabel, Stop } from "./types.js";

export interface MatchLayer {
  readonly pr: number;
  readonly commit: string;
  readonly files: readonly ChangedFile[];
  readonly hits: readonly AreaHit[];
  readonly stops: readonly Stop[];
}

export interface Placed {
  readonly part: PartKey;
  readonly range: LineRange;
  readonly commit: string;
  readonly stopId: string;
  readonly order: number;
}

export interface CardMatch extends Placed {
  readonly card: string;
  readonly rule: string;
  readonly label: MatchLabel;
  readonly reason: string;
  readonly side: HitSide;
  readonly line: number;
  readonly text: string;
}

export interface AreaMatch extends Placed {
  readonly area: string;
}

interface PlacedHunk {
  readonly hunk: Hunk;
  readonly at: Placed;
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function inReadingOrder(layers: readonly MatchLayer[]): { layer: MatchLayer; hunks: PlacedHunk[] }[] {
  let order = 0;
  return layers.map((layer) => {
    const byKey = new Map(layer.files.flatMap(parseFile).map((hunk) => [keyText(hunkKey(hunk)), hunk]));
    const hunks = layer.stops.flatMap((stop) =>
      stop.hunks.flatMap((key) => {
        const hunk = byKey.get(keyText(key));
        if (!hunk) return [];
        const part = { pr: layer.pr, ...key };
        return [{ hunk, at: { part, range: hunk.newRange, commit: layer.commit, stopId: stop.id, order: order++ } }];
      }),
    );
    return { layer, hunks };
  });
}

function lineText(files: readonly ChangedFile[], { path, side, line }: AreaHit): string {
  if (side === "file") return "";
  const patch = files.find((file) => file.path === path)?.patch ?? "";
  const lines = parseSections(patch).flatMap((section) => (side === "new" ? section.added : section.removed));
  return lines.find((each) => each.line === line)?.text ?? "";
}

function inPatchOrder(hunks: readonly PlacedHunk[], files: readonly ChangedFile[]): PlacedHunk[] {
  const placed = new Map(hunks.map((each) => [keyText(hunkKey(each.hunk)), each]));
  return files.flatMap(parseFile).flatMap((hunk) => placed.get(keyText(hunkKey(hunk))) ?? []);
}

export function matchCards(layers: readonly MatchLayer[], pack: RulePack): CardMatch[] {
  const matches = inReadingOrder(layers).flatMap(({ layer, hunks }) => {
    const ordered = inPatchOrder(hunks, layer.files);
    const hits = matchRules([...layer.files], ordered.map((each) => each.hunk), pack);
    return hits
      .sort((a, b) => a.line - b.line)
      .flatMap((hit) => {
        const found = ordered.find((each) => hunkHolds(each.hunk, hit));
        if (!found) return [];
        const { area: card, ruleId: rule, label, reason, side, line } = hit;
        return [{ ...found.at, card, rule, label, reason, side, line, text: lineText(layer.files, hit) }];
      });
  });

  const first = new Map<string, CardMatch>();
  for (const match of matches) {
    const key = `${match.order}\u0000${match.card}\u0000${match.rule}`;
    if (!first.has(key)) first.set(key, match);
  }
  return [...first.values()].sort(
    (a, b) => a.order - b.order || a.line - b.line || compareText(a.rule, b.rule),
  );
}

export function matchAreas(layers: readonly MatchLayer[]): AreaMatch[] {
  const areas = new Map<string, AreaMatch>();
  for (const { layer, hunks } of inReadingOrder(layers)) {
    const counted = layer.hits.filter((hit) => hit.label !== "Possible");
    for (const { hunk, at } of hunks) {
      for (const hit of counted) {
        if (!areas.has(hit.area) && hunkHolds(hunk, hit)) areas.set(hit.area, { ...at, area: hit.area });
      }
    }
  }
  return [...areas.values()].sort((a, b) => a.order - b.order || compareText(a.area, b.area));
}
