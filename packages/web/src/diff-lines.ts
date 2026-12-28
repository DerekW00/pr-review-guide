import type { LineRange } from "@prg/core";

export type DiffLineKind = "header" | "context" | "added" | "removed";

export interface DiffLine {
  readonly kind: DiffLineKind;
  readonly oldNumber: number | null;
  readonly newNumber: number | null;
  readonly text: string;
}

export interface DiffRanges {
  readonly oldRange?: LineRange;
  readonly newRange?: LineRange;
}

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

export function hunkContext(text: string): string {
  const end = text.search(/\r?\n|$/);
  const first = text.slice(0, end);
  const header = HUNK_HEADER.exec(first);
  return header ? first.slice(header[0].length).trim() : "";
}

export function diffLines(text: string, ranges?: DiffRanges): DiffLine[] {
  if (text === "") return [];
  let oldLine: number | null = ranges?.oldRange?.start ?? null;
  let newLine: number | null = ranges?.newRange?.start ?? null;
  const lines: DiffLine[] = [];

  for (const line of text.split(/\r?\n/)) {
    const header = HUNK_HEADER.exec(line);
    if (header) {
      if (ranges?.oldRange === undefined) oldLine = Number(header[1]);
      if (ranges?.newRange === undefined) newLine = Number(header[3]);
      lines.push({ kind: "header", oldNumber: null, newNumber: null, text: line });
    } else if (line.startsWith("@@") || line.startsWith("\\")) {
      lines.push({ kind: "header", oldNumber: null, newNumber: null, text: line });
    } else if (line.startsWith("+")) {
      const num = newLine;
      if (newLine !== null) newLine++;
      lines.push({ kind: "added", oldNumber: null, newNumber: num, text: line });
    } else if (line.startsWith("-")) {
      const num = oldLine;
      if (oldLine !== null) oldLine++;
      lines.push({ kind: "removed", oldNumber: num, newNumber: null, text: line });
    } else {
      const oldNum = oldLine;
      const newNum = newLine;
      if (oldLine !== null) oldLine++;
      if (newLine !== null) newLine++;
      lines.push({ kind: "context", oldNumber: oldNum, newNumber: newNum, text: line });
    }
  }

  return lines;
}
