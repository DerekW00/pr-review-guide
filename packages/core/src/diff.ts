import { contentHash } from "./hash.js";
import type { ChangedFile, ContentHash, Hunk, HunkKey, LineRange } from "./types.js";

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

function lineRange(start: string | undefined, count: string | undefined): LineRange {
  return { start: Number(start), count: Number(count ?? 1) };
}

export function parseFile(file: ChangedFile): Hunk[] {
  if (file.patch === null) return [];

  const sections: {
    oldRange: LineRange;
    newRange: LineRange;
    added: string[];
    removed: string[];
  }[] = [];

  for (const line of file.patch.split(/\r?\n|\r$/)) {
    const header = HUNK_HEADER.exec(line);
    if (header) {
      sections.push({
        oldRange: lineRange(header[1], header[2]),
        newRange: lineRange(header[3], header[4]),
        added: [],
        removed: [],
      });
    } else if (line.startsWith("+")) {
      sections.at(-1)?.added.push(line.slice(1));
    } else if (line.startsWith("-")) {
      sections.at(-1)?.removed.push(line.slice(1));
    }
  }

  const seen = new Map<ContentHash, number>();
  return sections.map((section) => {
    const hash = contentHash(file.path, section.added, section.removed);
    const occurrence = seen.get(hash) ?? 0;
    seen.set(hash, occurrence + 1);
    return { path: file.path, ...section, contentHash: hash, occurrence };
  });
}

export function hunkKey(h: Hunk): HunkKey {
  return { path: h.path, contentHash: h.contentHash, occurrence: h.occurrence };
}
