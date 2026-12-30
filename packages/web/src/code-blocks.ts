import type { DiffLine } from "./diff-lines.js";

export interface CodeBlock {
  readonly start: number;
  readonly end: number;
  readonly changed: number;
}

const TAB = 2;
const MIN_HIDDEN = 2;

function indentOf({ kind, text }: DiffLine): number | null {
  if (kind === "header") return -1;
  const code = kind === "context" && !text.startsWith(" ") ? text : text.slice(1);
  if (code.trim() === "") return null;
  const lead = /^\s*/.exec(code)?.[0] ?? "";
  return [...lead].reduce((width, char) => width + (char === "\t" ? TAB : 1), 0);
}

export function codeBlocks(lines: readonly DiffLine[]): ReadonlyMap<number, CodeBlock> {
  const blocks = new Map<number, CodeBlock>();
  const opened: { readonly start: number; readonly indent: number; readonly removed: boolean }[] = [];
  let last = -1;
  const changedBefore = [0];
  for (const { kind } of lines) {
    changedBefore.push((changedBefore.at(-1) ?? 0) + (kind === "added" || kind === "removed" ? 1 : 0));
  }
  function closeTo(indent: number, atAdded = false) {
    const staysOpen = (top: { readonly indent: number; readonly removed: boolean }) =>
      top.indent < indent && !(atAdded && top.removed);
    for (let top = opened.at(-1); top !== undefined && !staysOpen(top); top = opened.at(-1)) {
      opened.pop();
      if (last - top.start < MIN_HIDDEN) continue;
      const changed = (changedBefore[last + 1] ?? 0) - (changedBefore[top.start + 1] ?? 0);
      blocks.set(top.start, { start: top.start, end: last, changed });
    }
  }
  lines.forEach((line, index) => {
    const indent = indentOf(line);
    if (indent === null) return;
    closeTo(indent, line.kind === "added");
    if (indent >= 0) opened.push({ start: index, indent, removed: line.kind === "removed" });
    last = index;
  });
  closeTo(-1);
  return blocks;
}
