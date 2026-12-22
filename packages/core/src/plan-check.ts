import { hunkKey } from "./diff.js";
import type { AreaHit, Hunk, HunkKey, PlanCheckResult, Stop } from "./types.js";

export const NOT_PLACED_STOP_ID = "not-placed";

function keyText(k: HunkKey): string {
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

export function defaultStops(hunks: readonly Hunk[], hits: readonly AreaHit[]): Stop[] {
  const areaOfPath = new Map<string, string>();
  for (const hit of hits) {
    if (hit.label !== "Possible" && !areaOfPath.has(hit.path)) areaOfPath.set(hit.path, hit.area);
  }
  const byStop = new Map<string, HunkKey[]>();
  for (const h of hunks) {
    const id = areaOfPath.get(h.path) ?? NOT_PLACED_STOP_ID;
    byStop.set(id, [...(byStop.get(id) ?? []), hunkKey(h)]);
  }
  return [...byStop.entries()]
    .sort(([a], [b]) => Number(a === NOT_PLACED_STOP_ID) - Number(b === NOT_PLACED_STOP_ID))
    .map(([id, keys]) => ({
      id,
      title: id === NOT_PLACED_STOP_ID ? "Not placed by a rule" : id,
      hunks: keys,
    }));
}
