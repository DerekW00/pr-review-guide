import type { HunkView, PartKey } from "@prg/core";

export function samePart(a: PartKey, b: PartKey): boolean {
  return a.pr === b.pr && a.path === b.path && a.contentHash === b.contentHash && a.occurrence === b.occurrence;
}

export function sameFile(a: PartKey, b: PartKey): boolean {
  return a.pr === b.pr && a.path === b.path;
}

export function hunkId({ pr, path, contentHash, occurrence }: PartKey): string {
  return `hunk-${pr}-${contentHash}-${occurrence}-${encodeURIComponent(path)}`;
}

export type FileHunks = [HunkView, ...HunkView[]];

export function byFile(hunks: readonly HunkView[]): FileHunks[] {
  const files: FileHunks[] = [];
  for (const hunk of hunks) {
    const file = files.find(([first]) => sameFile(first.part, hunk.part));
    if (file) file.push(hunk);
    else files.push([hunk]);
  }
  return files;
}
