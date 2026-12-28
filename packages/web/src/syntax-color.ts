import { common, createLowlight } from "lowlight";
import { diffLines, type DiffLine } from "./diff-lines.js";

export type CodeColor = "keyword" | "string" | "value" | "name" | "type" | "comment";

export interface CodeToken {
  readonly text: string;
  readonly color: CodeColor | null;
}

const MAX_LINE = 1_000;
const MAX_CHARS = 100_000;
const MAX_CHARS_SLOW = 20_000;
const SLOW = new Set("arduino c cc cpp cs cxx h hh hpp hxx ini ino toml".split(" "));
const lowlight = createLowlight(common);
type CodeNode = ReturnType<typeof lowlight.highlight>["children"][number];

const COLORS: ReadonlyMap<string, CodeColor | null> = new Map([
  ["keyword", "keyword"],
  ["selector-tag", "keyword"],
  ["meta", "keyword"],
  ["string", "string"],
  ["regexp", "string"],
  ["code", "string"],
  ["number", "value"],
  ["literal", "value"],
  ["symbol", "value"],
  ["attr", "name"],
  ["attribute", "name"],
  ["title", "name"],
  ["section", "name"],
  ["name", "name"],
  ["selector-class", "name"],
  ["selector-id", "name"],
  ["type", "type"],
  ["built_in", "type"],
  ["comment", "comment"],
  ["quote", "comment"],
  ["subst", null],
]);

const BLOCK_COMMENTS = new Set(
  "c cc cjs cpp cs css cts go h hpp java js jsx kt less mjs mts php rs scss swift ts tsx".split(" "),
);
const STYLES = new Set(["css", "less", "scss"]);
const COMMENT_LINE = /^\s*\*(?:\s|\/|$)/;

function languageOf(path: string): string | null {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  const extension = name.slice(name.lastIndexOf(".") + 1);
  const language = extension === "mdx" ? "md" : extension;
  return lowlight.registered(language) ? language : null;
}

function colorOf(className: unknown, outer: CodeColor | null): CodeColor | null {
  const [first] = Array.isArray(className) ? className : [];
  const own = COLORS.get(String(first));
  return own === undefined ? outer : own;
}

function textOf(node: CodeNode): string {
  if (node.type === "text") return node.value;
  return node.type === "element" ? node.children.map(textOf).join("") : "";
}

function isBlock(node: CodeNode): boolean {
  if (node.type !== "element") return false;
  const color = colorOf(node.properties.className, null);
  return (color === "string" || color === "comment") && textOf(node).includes("\n");
}

function endsInOpenBlock(nodes: readonly CodeNode[]): boolean {
  const last = nodes.at(-1);
  if (last?.type !== "element") return false;
  return isBlock(last) ? !/(?:\*\/|-->)$/.test(textOf(last)) : endsInOpenBlock(last.children);
}

function flatten(nodes: readonly CodeNode[], color: CodeColor | null, plainBlocks: boolean): CodeToken[] {
  return nodes.flatMap((node) => {
    if (node.type === "text") return [{ text: node.value, color }];
    if (node.type !== "element") return [];
    if (plainBlocks && isBlock(node)) return [{ text: textOf(node), color: null }];
    return flatten(node.children, colorOf(node.properties.className, color), plainBlocks);
  });
}

function toLines(tokens: readonly CodeToken[]): CodeToken[][] {
  const lines: CodeToken[][] = [[]];
  for (const { text, color } of tokens) {
    text.split("\n").forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (part !== "") lines.at(-1)?.push({ text: part, color });
    });
  }
  return lines;
}

function startsInComment(language: string, code: readonly string[]): boolean {
  if (!BLOCK_COMMENTS.has(language)) return false;
  const end = code.findIndex((line) => !COMMENT_LINE.test(line));
  const run = end === -1 ? code : code.slice(0, end);
  if (run.length === 0) return false;
  if (run.some((line) => /^(?:(?!\/\*).)*\*\//.test(line))) return true;
  return end === -1 && !STYLES.has(language);
}

function colorCode(language: string, code: readonly string[]): CodeToken[][] {
  const opened = startsInComment(language, code);
  const { children } = lowlight.highlight(language, [...(opened ? ["/*"] : []), ...code].join("\n"), { prefix: "" });
  return toLines(flatten(children, null, !opened && endsInOpenBlock(children))).slice(opened ? 1 : 0);
}

const codeOf = ({ kind, text }: DiffLine) => (kind === "context" && !text.startsWith(" ") ? text : text.slice(1));

interface PlacedLine {
  readonly line: DiffLine;
  readonly index: number;
}

function colorSides(language: string, lines: readonly PlacedLine[]): ReadonlyMap<number, readonly CodeToken[]> {
  const colored = new Map<number, readonly CodeToken[]>();
  for (const side of ["removed", "added"] as const) {
    const shown = lines.filter(({ line }) => line.kind === side || line.kind === "context");
    const tokens = colorCode(language, shown.map(({ line }) => codeOf(line)));
    shown.forEach(({ line, index }, at) => {
      const found = tokens[at];
      if (found && found.map((token) => token.text).join("") === codeOf(line)) colored.set(index, found);
    });
  }
  return colored;
}

export function colorDiff(path: string, text: string): ReadonlyMap<number, readonly CodeToken[]> {
  const language = languageOf(path);
  const lines = diffLines(text).map((line, index) => ({ line, index }));
  if (language === null || text.length > (SLOW.has(language) ? MAX_CHARS_SLOW : MAX_CHARS)) return new Map();
  if (lines.some(({ line }) => line.text.length > MAX_LINE)) return new Map();
  try {
    return colorSides(language, lines);
  } catch {
    return new Map();
  }
}
