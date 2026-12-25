import { DEPTHS, type Depth, type TimeBand } from "./types.js";

export interface DayCandidate {
  readonly id: string;
  readonly depth: Depth;
  readonly timeBand: TimeBand;
  readonly createdAt: string;
}

function inReadingOrder(a: DayCandidate, b: DayCandidate): number {
  return (
    DEPTHS.indexOf(b.depth) - DEPTHS.indexOf(a.depth) ||
    a.createdAt.localeCompare(b.createdAt) ||
    a.id.localeCompare(b.id)
  );
}

export function rankUnits<T extends DayCandidate>(candidates: readonly T[]): T[] {
  return [...candidates].sort(inReadingOrder);
}
