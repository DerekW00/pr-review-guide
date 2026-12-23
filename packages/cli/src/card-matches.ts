import { defaultStops, parseFile, type MatchLayer } from "@prg/core";
import type { TriagedUnit } from "./load-units.js";

export function matchLayers({ layers }: TriagedUnit): MatchLayer[] {
  return layers.map(({ pr, triage, pack }) => ({
    pr: pr.ref.number,
    commit: pr.headSha,
    files: pr.files,
    hits: triage.hits,
    stops: defaultStops(pr.files.flatMap(parseFile), triage.hits, pack.areaDepths),
  }));
}
