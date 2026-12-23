import type { GuideHunk, GuideSource } from "./guide-source.js";
import { modelSourceChars, type SentHunks } from "./model-source.js";
import type { AskScope } from "./model.js";
import type { PartKey } from "./record.js";

export interface AskContext extends SentHunks {
  readonly chars: number;
}

const LADDER: Readonly<Record<AskScope, readonly AskScope[]>> = {
  unit: ["unit", "file", "hunk"],
  file: ["file", "hunk"],
  hunk: ["hunk"],
};

export function anchorHunk(source: GuideSource, { pr, path, contentHash, occurrence }: PartKey): GuideHunk | undefined {
  return source.hunks.find(
    (each) =>
      each.pr === pr &&
      each.hunk.path === path &&
      each.hunk.contentHash === contentHash &&
      each.hunk.occurrence === occurrence,
  );
}

function inScope(scope: AskScope, anchor: GuideHunk, each: GuideHunk): boolean {
  switch (scope) {
    case "unit":
      return true;
    case "file":
      return each.pr === anchor.pr && each.hunk.path === anchor.hunk.path;
    case "hunk":
      return each.id === anchor.id;
  }
}

export function askContext(
  source: GuideSource,
  anchor: PartKey,
  wanted: AskScope,
  gateOpen: boolean,
  maxChars: number,
): AskContext | null {
  const hunk = anchorHunk(source, anchor);
  if (!hunk) return null;
  for (const scope of LADDER[wanted === "unit" && !gateOpen ? "file" : wanted]) {
    const sent = source.hunks.filter((each) => inScope(scope, hunk, each));
    const listedOnly = source.hunks.filter((each) => !inScope(scope, hunk, each));
    const chars = modelSourceChars(source, { scope, sent, listedOnly });
    if (chars <= maxChars) return { scope, sent, listedOnly, chars };
  }
  return null;
}
