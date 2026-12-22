import type { HitSide, Hunk } from "./types.js";

export interface ThreadComment {
  readonly author: string;
  readonly body: string;
  readonly createdAt: string;
}

export interface ReviewThread {
  readonly path: string;
  readonly line: number | null;
  readonly side: HitSide;
  readonly outdated: boolean;
  readonly comments: readonly ThreadComment[];
}

export interface PlacedThreads {
  readonly byHunk: readonly (readonly ReviewThread[])[];
  readonly other: readonly ReviewThread[];
}

function holds(hunk: Hunk, { path, line, side, outdated }: ReviewThread): boolean {
  if (outdated || line === null || side === "file" || hunk.path !== path) return false;
  const { start, count } = side === "old" ? hunk.oldRange : hunk.newRange;
  return line >= start && line < start + count;
}

export function placeThreads(hunks: readonly Hunk[], threads: readonly ReviewThread[]): PlacedThreads {
  const byHunk = hunks.map((): ReviewThread[] => []);
  const other: ReviewThread[] = [];
  for (const thread of threads) {
    const index = hunks.findIndex((hunk) => holds(hunk, thread));
    (byHunk[index] ?? other).push(thread);
  }
  return { byHunk, other };
}
