import { plainLine } from "./text.js";

export type CardInline = { kind: "text" | "code"; text: string };

export type CardBlock =
  | { kind: "paragraph"; content: readonly CardInline[] }
  | { kind: "list"; ordered: boolean; items: readonly (readonly CardInline[])[] }
  | { kind: "code"; text: string };

export class CardTextError extends Error {
  constructor(message: string) {
    super(plainLine(message.replace(/\s+/g, " ")));
    this.name = "CardTextError";
  }
}

export interface FenceLine {
  line: string;
  fence: "none" | "open" | "body" | "close";
}

const FENCE = /^[ \t]*(`{3,}(?=[^`]*$)|~{3,})/;

export function scanFences(source: string): { lines: FenceLine[]; unclosed: boolean } {
  let marker: string | null = null;
  const lines = source.split("\n").map((line): FenceLine => {
    if (marker === null) {
      marker = FENCE.exec(line)?.[1] ?? null;
      return { line, fence: marker === null ? "none" : "open" };
    }
    const end = line.trim();
    if (!end.startsWith(marker) || end !== marker.charAt(0).repeat(end.length)) return { line, fence: "body" };
    marker = null;
    return { line, fence: "close" };
  });
  return { lines, unclosed: marker !== null };
}

const CODE_SPAN = /(?<!`)(`+)(?!`)(.*?[^`])\1(?!`)/g;

function inline(source: string): CardInline[] {
  const parts: CardInline[] = [];
  let from = 0;
  const addText = (to: number) => {
    if (to > from) parts.push({ kind: "text", text: source.slice(from, to) });
  };
  for (const match of source.matchAll(CODE_SPAN)) {
    addText(match.index);
    const body = match[2] ?? "";
    parts.push({ kind: "code", text: /^ .*[^ ].* $/.test(body) ? body.slice(1, -1) : body });
    from = match.index + match[0].length;
  }
  addText(source.length);
  return parts;
}

const ITEM = /^([ \t]*)(?:[-*+]|(\d{1,9})[.)])[ \t]+(\S.*)$/;

export function parseCardMarkdown(source: string): CardBlock[] {
  const blocks: CardBlock[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; indent: number; numbered: Set<number>; items: string[] } | null = null;
  let code: { indent: number; lines: string[] } | null = null;
  let afterBlank = false;

  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: "paragraph", content: inline(paragraph.join(" ")) });
    if (list) blocks.push({ kind: "list", ordered: list.ordered, items: list.items.map(inline) });
    paragraph = [];
    list = null;
  };

  const scanned = scanFences(source);
  if (scanned.unclosed) throw new CardTextError("a code fence is not closed");

  for (const { line, fence } of scanned.lines) {
    if (fence === "open") {
      flush();
      code = { indent: line.search(/[`~]/), lines: [] };
      continue;
    }
    if (code) {
      if (fence === "body") code.lines.push(line.replace(new RegExp(`^[ \\t]{0,${code.indent}}`), ""));
      else {
        blocks.push({ kind: "code", text: code.lines.join("\n") });
        code = null;
      }
      continue;
    }
    if (line.trim() === "") {
      if (!list) flush();
      afterBlank = true;
      continue;
    }

    const item = ITEM.exec(line);
    const ordered = item?.[2] !== undefined;
    const indent = item?.[1]?.length ?? 0;
    const inNumbering = list !== null && ((list.ordered && indent <= list.indent) || list.numbered.has(indent));
    const inText = !afterBlank && (paragraph.length > 0 || (list !== null && !inNumbering));
    const wrappedNumber = inText && ordered && item?.[2] !== "1";
    if (item && !wrappedNumber) {
      if (!list || (list.ordered !== ordered && indent <= list.indent)) {
        flush();
        list = { ordered, indent, numbered: new Set(), items: [] };
      }
      if (ordered) list.numbered.add(indent);
      list.items.push(item[3]?.trim() ?? "");
    } else if (list && !afterBlank) {
      list.items.push(`${list.items.pop()} ${line.trim()}`);
    } else {
      if (list) flush();
      paragraph.push(line.trim());
    }
    afterBlank = false;
  }
  flush();
  return blocks;
}

const HTML = /<[A-Za-z/!?]/;

export function refuseHtml(text: string): void {
  const inlines = parseCardMarkdown(text).flatMap((block) => {
    if (block.kind === "code") return [];
    return block.kind === "paragraph" ? block.content : block.items.flat();
  });
  if (inlines.some((part) => part.kind === "text" && HTML.test(part.text))) {
    throw new CardTextError("HTML is not allowed");
  }
}
