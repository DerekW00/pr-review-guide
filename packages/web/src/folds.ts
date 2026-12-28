import type { HunkView } from "@prg/core";
import { hunkId } from "./parts.js";

export type Folds = ReadonlyMap<string, boolean>;

export function isFolded(folds: Folds, { part, status }: Pick<HunkView, "part" | "status">): boolean {
  return folds.get(hunkId(part)) ?? status !== "open";
}
