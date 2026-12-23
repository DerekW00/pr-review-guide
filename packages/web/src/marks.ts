import { isOpen, type HunkView, type LayerView, type LineRange, type PartStatus, type UnitAction } from "@prg/core";
import { hunkId } from "./parts.js";

export type Mark = Extract<UnitAction, { action: "mark" }>["mark"];

export interface MarkOption {
  readonly mark: Mark;
  readonly status: PartStatus;
  readonly label: string;
  readonly key: "1" | "2" | "3" | "4";
  readonly sign: string;
}

export const MARKS: readonly MarkOption[] = [
  { mark: "explained", status: "explained", label: "I read and can explain this", key: "1", sign: "✓" },
  { mark: "gap", status: "gap", label: "I have a gap here", key: "2", sign: "!" },
  { mark: "skip", status: "skipped", label: "skip", key: "3", sign: "–" },
  { mark: "not_applicable", status: "not_applicable", label: "not applicable", key: "4", sign: "·" },
];

export const STATUS_WORDS: Readonly<Record<PartStatus, string>> = {
  open: "no mark",
  explained: "I read and can explain this",
  gap: "I have a gap here",
  skipped: "skip",
  not_applicable: "not applicable",
};

export const STATUS_ANNOUNCEMENT: Readonly<Record<PartStatus, string>> = {
  open: "no mark",
  explained: "I read and can explain this",
  gap: "gap",
  skipped: "skipped",
  not_applicable: "not applicable",
};

export const STATUS_SIGNS: Readonly<Record<PartStatus, string>> = {
  open: "○",
  explained: "✓",
  gap: "!",
  skipped: "–",
  not_applicable: "·",
};

export function markToStatus(mark: Mark): PartStatus {
  return mark === "skip" ? "skipped" : mark;
}

export function canSkip(status: PartStatus): boolean {
  return status === "open" || status === "skipped";
}

export function lineLabel(oldRange: LineRange, newRange: LineRange): string {
  const range = newRange.count > 0 ? newRange : oldRange;
  const prefix = newRange.count > 0 ? "" : "old ";
  if (range.count <= 1) return `${prefix}line ${range.start}`;
  return `${prefix}lines ${range.start}–${range.start + range.count - 1}`;
}

export function shortRangeLabel(oldRange: LineRange, newRange: LineRange): string {
  const range = newRange.count > 0 ? newRange : oldRange;
  const prefix = newRange.count > 0 ? "L" : "old L";
  if (range.count <= 1) return `${prefix}${range.start}`;
  return `${prefix}${range.start}–${range.start + range.count - 1}`;
}

export function hunkCountLabel(count: number): string {
  return `${count} ${count === 1 ? "hunk" : "hunks"}`;
}

export interface UnitCounts {
  readonly total: number;
  readonly unmarked: number;
  readonly gaps: number;
  readonly skipped: number;
  readonly explained: number;
  readonly notApplicable: number;
  readonly openServer: number;
}

export function countUnitHunks(layers: readonly LayerView[]): UnitCounts {
  const all = layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
  let unmarked = 0;
  let gaps = 0;
  let skipped = 0;
  let explained = 0;
  let notApplicable = 0;
  let openServer = 0;
  for (const hunk of all) {
    if (isOpen(hunk.status)) openServer++;
    if (hunk.status === "open") unmarked++;
    else if (hunk.status === "gap") gaps++;
    else if (hunk.status === "skipped") skipped++;
    else if (hunk.status === "explained") explained++;
    else if (hunk.status === "not_applicable") notApplicable++;
  }
  return { total: all.length, unmarked, gaps, skipped, explained, notApplicable, openServer };
}

export function formatProgressCounts(counts: UnitCounts): string {
  const parts: string[] = [];
  if (counts.unmarked > 0) parts.push(`${counts.unmarked} with no mark`);
  if (counts.gaps > 0) parts.push(`${counts.gaps} ${counts.gaps === 1 ? "gap" : "gaps"}`);
  if (counts.skipped > 0) parts.push(`${counts.skipped} skipped`);
  return parts.length === 0 ? "0 with no mark" : parts.join(", ");
}

export function splitPath(path: string): { readonly dir: string; readonly name: string } {
  const slash = path.lastIndexOf("/");
  if (slash < 0) return { dir: "", name: path };
  return { dir: path.slice(0, slash), name: path.slice(slash + 1) };
}

export function fileNameOf(path: string): string {
  return splitPath(path).name;
}

export function shortDir(dir: string, maxChars = 24): string {
  if (dir.length <= maxChars) return dir;
  const segments = dir.split("/");
  const kept: string[] = [];
  let length = 1;
  for (let index = segments.length - 1; index >= 0; index--) {
    const segment = segments[index];
    if (segment === undefined) continue;
    const addition = segment.length + 1;
    if (kept.length > 0 && length + addition > maxChars) break;
    kept.unshift(segment);
    length += addition;
  }
  const joined = `…/${kept.join("/")}`;
  if (joined.length <= maxChars) return joined;
  return `…${dir.slice(-(maxChars - 1))}`;
}

export type LastMarked =
  | {
      readonly kind: "hunk";
      readonly id: string;
      readonly path: string;
      readonly range: string;
      readonly statusLabel: string;
    }
  | { readonly kind: "file"; readonly id: string; readonly path: string; readonly count: number };

export function lastMarkedText(marked: LastMarked): string {
  const file = fileNameOf(marked.path);
  return marked.kind === "file"
    ? `Marked ${hunkCountLabel(marked.count)} in ${file}`
    : `Marked ${marked.range} in ${file} (${marked.statusLabel})`;
}

export function goBackLabel(marked: LastMarked): string {
  return marked.kind === "file" ? "Go back" : "Go back to the last hunk";
}

export function hunkGroupLabel(hunk: HunkView): string {
  return `${hunk.part.path}, ${lineLabel(hunk.oldRange, hunk.newRange)}, ${STATUS_WORDS[hunk.status]}`;
}

export function hunkAtLine(
  hunks: readonly HunkView[],
  pr: number,
  path: string,
  side: "old" | "new",
  line: number,
): string | null {
  const holding = hunks.filter((hunk) => {
    const { start, count } = side === "old" ? hunk.oldRange : hunk.newRange;
    return hunk.part.path === path && line >= start && line < start + count;
  });
  const found = holding.find((hunk) => hunk.part.pr === pr) ?? holding[0];
  return found ? hunkId(found.part) : null;
}
