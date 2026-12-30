const BLOCK_COMMENT = String.raw`\/\*.*?(?:\*\/|$)`;
const BLOCK_CONTINUATION = String.raw`^\s*\*(?![^\s/]).*?(?:\*\/|$)`;
const DOUBLE = String.raw`"(?:\\.|[^"\\])*"`;
const SINGLE = String.raw`'(?:\\.|[^'\\])*'`;
const SQL_SINGLE = String.raw`'(?:''|[^'])*'`;
const SQL_ESCAPE_SINGLE = String.raw`'(?<=\b[Ee]')(?:\\.|''|[^'\\])*'`;
const RAW = String.raw`\x60[^\x60]*(?:\x60|$)`;
const TRIPLE = String.raw`"""(?:\\.|[^\\])*?(?:"""|$)|'''(?:\\.|[^\\])*?(?:'''|$)`;
const CHAR = String.raw`'(?:\\[^']+|[^\\'])'`;
const REGEX_LITERAL = String.raw`\/(?<=(?:(?:^|[(,=:[!&|?{;+*%~^>-]|\breturn)\s*)\/)(?![/*])(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\[])+\/`;

function tokens(comments: string[], strings: string[], kept: string[] = []): RegExp {
  const keep = kept.length > 0 ? `|(?<keep>${kept.join("|")})` : "";
  return new RegExp(`(?<comment>${comments.join("|")})${keep}|${strings.join("|")}`, "g");
}

const SLASH_COMMENTS = [String.raw`\/\/.*`, BLOCK_COMMENT, BLOCK_CONTINUATION];

const SCRIPT = tokens(
  SLASH_COMMENTS,
  [DOUBLE, SINGLE, String.raw`(?<template>\x60)`, "(?<brace>[{}])"],
  [REGEX_LITERAL],
);

const LANGUAGES = new Map<string, RegExp>([
  ...["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts"].map((ext) => [ext, SCRIPT] as const),
  ["go", tokens(SLASH_COMMENTS, [DOUBLE, SINGLE, RAW])],
  ["rs", tokens(SLASH_COMMENTS, [DOUBLE, CHAR])],
  ["java", tokens(SLASH_COMMENTS, [TRIPLE, DOUBLE, SINGLE])],
  ["py", tokens(["#.*"], [TRIPLE, DOUBLE, SINGLE])],
  ["sql", tokens(["--.*", BLOCK_COMMENT, BLOCK_CONTINUATION], [SQL_ESCAPE_SINGLE, SQL_SINGLE], [DOUBLE, RAW])],
]);

const MAX_TEMPLATE_NESTING = 50;

type TokenGroups = { comment?: string; keep?: string; template?: string; brace?: string };

function blank(text: string): string {
  return " ".repeat(text.length);
}

function maskString(literal: string): string {
  const quote = /^(?:"""|'''|.)/.exec(literal)?.[0] ?? "";
  const closed = literal.length >= quote.length * 2 && literal.endsWith(quote);
  const body = literal.slice(quote.length, closed ? -quote.length : undefined);
  return quote + blank(body) + (closed ? quote : "");
}

function maskToken(match: string, groups: TokenGroups): string {
  if (groups.comment !== undefined) return blank(match);
  if (groups.keep !== undefined) return match;
  return maskString(match);
}

function mask(line: string, language: RegExp): string {
  return line.replace(language, (match: string, ...rest: unknown[]) => maskToken(match, rest.at(-1) as TokenGroups));
}

function maskScript(line: string, from: number, inInterpolation: boolean, nesting: number): [string, number] {
  let masked = "";
  let at = from;
  let depth = 0;
  for (;;) {
    SCRIPT.lastIndex = at;
    const found = SCRIPT.exec(line);
    if (!found) return [masked + line.slice(at), line.length];
    masked += line.slice(at, found.index);
    at = SCRIPT.lastIndex;
    const match = found[0];
    const groups = found.groups as TokenGroups;
    if (groups.template !== undefined) {
      const [template, end] = maskTemplate(line, at, nesting + 1);
      masked += match + template;
      at = end;
    } else if (groups.brace !== undefined) {
      if (match === "}" && depth === 0 && inInterpolation) return [masked, found.index];
      depth += match === "{" ? 1 : -1;
      masked += match;
    } else {
      masked += maskToken(match, groups);
    }
  }
}

function maskTemplate(line: string, from: number, nesting: number): [string, number] {
  let masked = "";
  let at = from;
  while (at < line.length) {
    if (line[at] === "`") return [`${masked}\``, at + 1];
    if (line.startsWith("${", at)) {
      if (nesting > MAX_TEMPLATE_NESTING) return [masked + blank(line.slice(at)), line.length];
      const [code, end] = maskScript(line, at + 2, true, nesting);
      masked += `\${${code}${line.charAt(end)}`;
      at = end + 1;
    } else {
      const escaped = line.slice(at, at + (line[at] === "\\" ? 2 : 1));
      masked += blank(escaped);
      at += escaped.length;
    }
  }
  return [masked, line.length];
}

export function isMaskable(ext: string): boolean {
  return LANGUAGES.has(ext);
}

export function maskLine(line: string, ext: string): string {
  const language = LANGUAGES.get(ext);
  if (!language) return line;
  return language === SCRIPT ? maskScript(line, 0, false, 0)[0] : mask(line, language);
}
