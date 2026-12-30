import { CONTEXT_LIMITS, type BodyBlock, type BodyView } from "./context.js";
import { showBidi } from "./text.js";

const HTML_TAGS = new Set(
  (
    "a abbr address article aside b bdi bdo blockquote br button caption center cite code col colgroup dd del " +
    "details dfn div dl dt em figcaption figure font footer h1 h2 h3 h4 h5 h6 header hr i iframe img input ins " +
    "kbd li main mark nav ol p picture pre q rp rt ruby s samp script section small source span strike strong " +
    "style sub summary sup table tbody td tfoot th thead tr tt u ul video"
  ).split(" "),
);

const TOKEN = /\n|`+|<|!\[/g;
const PARAGRAPH_END = /\n(?=[ \t]*(?:\n|$|```|~~~|#{1,6}[ \t]|[-*+][ \t]|\d{1,9}[.)][ \t]))/g;
const TAG =
  /<\/?([a-z][a-z0-9]*)(?:\s+[^\s"'<>/=`]+(?:\s*=\s*(?:"[^"<]*"|'[^'<]*'|[^\s"'<>=`]+))?)*\s*\/?>/iy;
const IMAGE = /!\[[^[\]\n]*\](?:\([^()\n]*(?:\([^()\n]*\)[^()\n]*)*\)|\[[^[\]\n]*\])/y;
const FENCE_OPEN = /([ \t]*)(`{3,}(?=[^`\n]*(?:\n|$))|~{3,})[^\n]*(?:\n|$)/y;
const FENCE_CLOSE = /^[ \t]*(`{3,}|~{3,})[ \t]*$/;
const LIST_FENCE = /[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+(?=```|~~~)/y;
const HEADING = /^ {0,3}#{1,6}(?=[ \t]|$)/;
const ITEM = /^([ \t]*)(?:[-*+]|(\d{1,9}[.)]))(?:[ \t]+|$)/;

type Part = { readonly code: boolean; readonly text: string };
type Left = { -readonly [K in keyof BodyView["left"]]: number };

export function headOf(text: string, length: number): string {
  const last = text.charCodeAt(length - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff && length < text.length ? length - 1 : length);
}

function matchAt(pattern: RegExp, source: string, at: number): RegExpExecArray | null {
  pattern.lastIndex = at;
  return pattern.exec(source);
}

function fenceAt(
  source: string,
  at: number,
  itemWidth = 0,
): { readonly text: string; readonly end: number } | null {
  const open = matchAt(FENCE_OPEN, source, at);
  if (open === null) return null;
  const [opening, spaces = "", marker = ""] = open;
  const indent = spaces.length + itemWidth;
  const lines: string[] = [];
  let next = at + opening.length;
  while (next < source.length) {
    const newline = source.indexOf("\n", next);
    const end = newline < 0 ? source.length : newline;
    const line = source.slice(next, end);
    if (line.trim() !== "" && line.length - line.trimStart().length < itemWidth) break;
    next = end + 1;
    const closing = FENCE_CLOSE.exec(line)?.[1];
    if (closing !== undefined && closing[0] === marker[0] && closing.length >= marker.length) break;
    let cut = 0;
    while (cut < indent && (line[cut] === " " || line[cut] === "\t")) cut++;
    lines.push(line.slice(cut));
  }
  return { text: lines.join("\n").trimEnd(), end: next };
}

function codeSpanEnds(source: string): (at: number, length: number) => number | null {
  const runs = new Map<number, { readonly starts: number[]; next: number }>();
  for (const { 0: run, index } of source.matchAll(/`+/g)) {
    const known = runs.get(run.length);
    if (known) known.starts.push(index);
    else runs.set(run.length, { starts: [index], next: 0 });
  }
  let paragraphEnd = -1;
  return (at, length) => {
    if (paragraphEnd < at) paragraphEnd = matchAt(PARAGRAPH_END, source, at)?.index ?? source.length;
    const same = runs.get(length);
    if (!same) return null;
    while ((same.starts[same.next] ?? Infinity) <= at) same.next++;
    const closer = same.starts[same.next];
    return closer !== undefined && closer < paragraphEnd ? closer + length : null;
  };
}

function separate(source: string): { readonly parts: readonly Part[]; readonly left: Left } {
  const parts: Part[] = [];
  const left: Left = { comments: 0, images: 0, html: 0 };
  const codeSpanEnd = codeSpanEnds(source);
  let prose: string[] = [];
  let commentsClose = true;
  let lineStart = true;
  let at = 0;
  const flush = () => {
    parts.push({ code: false, text: prose.join("") });
    prose = [];
  };
  while (at < source.length) {
    const item = lineStart ? (matchAt(LIST_FENCE, source, at)?.[0] ?? "") : "";
    const fence = lineStart ? fenceAt(source, at + item.length, item.length) : null;
    if (fence) {
      prose.push(item);
      flush();
      parts.push({ code: true, text: fence.text });
      at = fence.end;
      continue;
    }
    const found = matchAt(TOKEN, source, at);
    if (!found) {
      prose.push(source.slice(at));
      break;
    }
    const [token] = found;
    const { index } = found;
    prose.push(source.slice(at, index));
    let kept = token;
    at = index + token.length;
    lineStart = token === "\n";
    if (token.startsWith("`")) {
      const end = codeSpanEnd(index, token.length);
      if (end !== null) {
        kept = source.slice(index, end);
        at = end;
      }
    } else if (token === "![") {
      const image = matchAt(IMAGE, source, index);
      if (image) {
        left.images++;
        kept = "";
        at = index + image[0].length;
      }
    } else if (token === "<") {
      if (source.startsWith("<!--", index)) {
        const close: number = commentsClose ? source.indexOf("-->", index + 2) : -1;
        commentsClose = close >= 0;
        if (commentsClose) {
          left.comments++;
          kept = "";
          at = close + 3;
        }
      } else {
        const tag = matchAt(TAG, source, index);
        const raw = tag?.[1] ?? "";
        const name = raw === raw.toLowerCase() || raw === raw.toUpperCase() ? raw.toLowerCase() : "";
        if (tag && HTML_TAGS.has(name)) {
          if (name === "img") left.images++;
          else left.html++;
          kept = name === "br" ? "\n" : "";
          at = index + tag[0].length;
        }
      }
    }
    prose.push(kept);
  }
  flush();
  return { parts, left };
}

function headingText(rest: string): string {
  const text = rest.trim();
  const bare = text.replace(/(?<!#)#+$/, "");
  return bare === "" || /[ \t]$/.test(bare) ? bare.trimEnd() : text;
}

function depthOf(indents: number[], indent: string): 0 | 1 | 2 {
  const width = indent.replaceAll("\t", "    ").length;
  while (width < (indents.at(-1) ?? 0)) indents.pop();
  if (indents.length === 0 || width > (indents.at(-1) ?? 0)) indents.push(width);
  return indents.length === 1 ? 0 : indents.length === 2 ? 1 : 2;
}

function proseBlocks(prose: string): BodyBlock[] {
  const blocks: BodyBlock[] = [];
  const indents: number[] = [];
  let open: { readonly depth: 0 | 1 | 2 | null; readonly lines: string[] } | null = null;
  const close = () => {
    const text = open?.lines.join("\n") ?? "";
    const depth = open?.depth ?? null;
    if (text !== "") blocks.push(depth === null ? { kind: "text", text } : { kind: "item", text, depth });
    open = null;
  };
  for (const raw of prose.split("\n")) {
    const line = raw.trimEnd();
    const heading = HEADING.exec(line);
    const item = ITEM.exec(line);
    const number = item?.[2];
    const interrupts = number === undefined || open?.depth !== null || Number.parseInt(number, 10) === 1;
    if (line === "") {
      close();
    } else if (heading) {
      close();
      indents.length = 0;
      const text = headingText(line.slice(heading[0].length));
      if (text !== "") blocks.push({ kind: "heading", text });
    } else if (item && interrupts) {
      close();
      const rest = line.slice(item[0].length);
      const words = [number, rest].filter((each) => each !== undefined && each !== "").join(" ");
      open = { depth: depthOf(indents, item[1] ?? ""), lines: words === "" ? [] : [words] };
    } else if (open) {
      open.lines.push(open.depth === null ? line : line.trimStart());
    } else {
      indents.length = 0;
      open = { depth: null, lines: [line] };
    }
  }
  close();
  return blocks;
}

export function bodyView(body: string | null): BodyView | null {
  if (body === null || body.trim() === "") return null;
  const { parts, left } = separate(body.replace(/\r\n?/g, "\n"));
  const all = parts.flatMap(({ code, text }): BodyBlock[] => {
    if (!code) return proseBlocks(text);
    return text === "" ? [] : [{ kind: "code", text }];
  });
  const blocks: BodyBlock[] = [];
  let room: number = CONTEXT_LIMITS.body;
  let cut = false;
  for (const block of all) {
    const text = showBidi(block.text);
    const held = headOf(text, room);
    if (held !== "") blocks.push({ ...block, text: held });
    room -= held.length;
    if (held.length < text.length) {
      cut = true;
      break;
    }
  }
  return { blocks, left, cut };
}

export function bodyPreview(view: BodyView, chars: number): BodyView {
  const blocks: BodyBlock[] = [];
  let room = chars;
  let headings = 0;
  let clipped = false;
  for (const block of view.blocks) {
    const bare = blocks.every(({ kind }) => kind === "heading");
    if (block.kind === "heading" && ++headings >= 2 && !bare) break;
    if (block.text.length > room) {
      const held = headOf(block.text, room || chars);
      if (held !== "" && bare) {
        blocks.push({ ...block, text: held });
        clipped = true;
        room = 0;
      }
      if (bare && block.kind === "heading") continue;
      break;
    }
    blocks.push(block);
    room -= block.text.length;
  }
  return { blocks, left: view.left, cut: view.cut || clipped || blocks.length < view.blocks.length };
}
