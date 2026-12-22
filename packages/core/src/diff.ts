import { contentHash } from "./hash.js";
import type { ChangedFile, ContentHash, Hunk, HunkKey, LineRange } from "./types.js";

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

function lineRange(start: string | undefined, count: string | undefined): LineRange {
  return { start: Number(start), count: Number(count ?? 1) };
}

interface ChangedLine {
  readonly text: string;
  readonly line: number;
}

interface Section {
  readonly oldRange: LineRange;
  readonly newRange: LineRange;
  readonly added: ChangedLine[];
  readonly removed: ChangedLine[];
}

export function parseSections(patch: string): Section[] {
  const sections: Section[] = [];
  let oldLine = 0;
  let newLine = 0;

  for (const line of patch.split(/\r?\n|\r$/)) {
    const header = HUNK_HEADER.exec(line);
    if (header) {
      const oldRange = lineRange(header[1], header[2]);
      const newRange = lineRange(header[3], header[4]);
      sections.push({ oldRange, newRange, added: [], removed: [] });
      oldLine = oldRange.start;
      newLine = newRange.start;
    } else if (line.startsWith("+")) {
      sections.at(-1)?.added.push({ text: line.slice(1), line: newLine++ });
    } else if (line.startsWith("-")) {
      sections.at(-1)?.removed.push({ text: line.slice(1), line: oldLine++ });
    } else if (line.startsWith(" ")) {
      oldLine++;
      newLine++;
    }
  }

  return sections;
}

export function hunkTexts(file: ChangedFile): string[] {
  const texts: string[][] = [];
  for (const line of file.patch?.split("\n") ?? []) {
    if (HUNK_HEADER.test(line)) texts.push([line]);
    else texts.at(-1)?.push(line);
  }
  return texts.map((lines) => lines.join("\n"));
}

export function parseFile(file: ChangedFile): Hunk[] {
  if (file.patch === null) return [];

  const seen = new Map<ContentHash, number>();
  return parseSections(file.patch).map(({ oldRange, newRange, ...section }) => {
    const added = section.added.map(({ text }) => text);
    const removed = section.removed.map(({ text }) => text);
    const hash = contentHash(file.path, added, removed);
    const occurrence = seen.get(hash) ?? 0;
    seen.set(hash, occurrence + 1);
    return { path: file.path, oldRange, newRange, added, removed, contentHash: hash, occurrence };
  });
}

export function hunkKey(h: Hunk): HunkKey {
  return { path: h.path, contentHash: h.contentHash, occurrence: h.occurrence };
}
