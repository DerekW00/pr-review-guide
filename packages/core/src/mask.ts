const BLOCK_COMMENT = String.raw`\/\*.*?(?:\*\/|$)`;
const BLOCK_CONTINUATION = String.raw`^\s*\*(?![^\s/]).*?(?:\*\/|$)`;
const DOUBLE = String.raw`"(?:\\.|[^"\\])*"`;
const SINGLE = String.raw`'(?:\\.|[^'\\])*'`;
const TEMPLATE = String.raw`\x60(?:\\.|[^\x60\\])*(?:\x60|$)`;
const RAW = String.raw`\x60[^\x60]*(?:\x60|$)`;
const TRIPLE = String.raw`"""(?:\\.|[^\\])*?(?:"""|$)|'''(?:\\.|[^\\])*?(?:'''|$)`;
const CHAR = String.raw`'(?:\\[^']+|[^\\'])'`;
const REGEX_LITERAL = String.raw`(?<=(?:^|[(,=:[!&|?{;+*%~^>-]|\breturn)\s*)\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\[])+\/`;

function tokens(comments: string[], strings: string[], kept: string[] = []): RegExp {
  const keep = kept.length > 0 ? `|(?<keep>${kept.join("|")})` : "";
  return new RegExp(`(?<comment>${comments.join("|")})${keep}|${strings.join("|")}`, "g");
}

const SLASH_COMMENTS = [String.raw`\/\/.*`, BLOCK_COMMENT, BLOCK_CONTINUATION];

const SCRIPT = tokens(SLASH_COMMENTS, [DOUBLE, SINGLE, TEMPLATE], [REGEX_LITERAL]);

const LANGUAGES = new Map<string, RegExp>([
  ...["ts", "tsx", "js", "jsx", "mjs", "cjs"].map((ext) => [ext, SCRIPT] as const),
  ["go", tokens(SLASH_COMMENTS, [DOUBLE, SINGLE, RAW])],
  ["rs", tokens(SLASH_COMMENTS, [DOUBLE, CHAR])],
  ["java", tokens(SLASH_COMMENTS, [TRIPLE, DOUBLE, SINGLE])],
  ["py", tokens(["#.*"], [TRIPLE, DOUBLE, SINGLE])],
  ["sql", tokens(["--.*", BLOCK_COMMENT, BLOCK_CONTINUATION], [SINGLE], [DOUBLE, RAW])],
]);

const INTERPOLATION = /(\$\{(?:[^{}]|\{[^{}]*\})*\})/;

function blank(text: string): string {
  return " ".repeat(text.length);
}

function maskString(literal: string, language: RegExp): string {
  const quote = /^(?:"""|'''|.)/.exec(literal)?.[0] ?? "";
  const closed = literal.length >= quote.length * 2 && literal.endsWith(quote);
  const body = literal.slice(quote.length, closed ? -quote.length : undefined);
  const masked =
    quote === "`" && language === SCRIPT
      ? body
          .split(INTERPOLATION)
          .map((part, i) => (i % 2 === 1 ? `\${${mask(part.slice(2, -1), language)}}` : blank(part)))
          .join("")
      : blank(body);
  return quote + masked + (closed ? quote : "");
}

function mask(line: string, language: RegExp): string {
  return line.replace(language, (match: string, ...rest: unknown[]) => {
    const groups = rest.at(-1) as { comment?: string; keep?: string };
    if (groups.comment !== undefined) return blank(match);
    if (groups.keep !== undefined) return match;
    return maskString(match, language);
  });
}

export function isMaskable(ext: string): boolean {
  return LANGUAGES.has(ext);
}

export function maskLine(line: string, ext: string): string {
  const language = LANGUAGES.get(ext);
  return language ? mask(line, language) : line;
}
