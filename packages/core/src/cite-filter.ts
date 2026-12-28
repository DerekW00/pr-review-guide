import type { GuideHunk } from "./guide-source.js";
import { plainWords, wordingProblems } from "./guide-wording.js";
import { ASK_LIMITS, type AskFrame } from "./model.js";

export interface CiteFilter {
  push(text: string): AskFrame[];
  end(): AskFrame[];
}

const TAIL = 40;
const ENTRY = 40;
const SHORT_LINE = 40;

const ENTRIES = String.raw`[^[\],;]{0,${ENTRY}}(?:[,;][^[\],;]{0,${ENTRY}})*`;
const CLOSED = String.raw`(?:(?<![\w)])|(?=\[\s*h\d+\s*:))\[\s*h\d+\s*(?:[:,;–-]${ENTRIES})?\]`;
const UNCLOSED = String.raw`\[\s*h\d+\s*:\s*\d*(?:\s*[,;]\s*h\d+\s*:\s*\d*)*`;
const BARE = String.raw`(?<![\w/.:-])h\d+:\d+(?:[–-]\d+)?\b`;

const CITATIONS = new RegExp(`(${CLOSED}|${UNCLOSED}|${BARE})`, "i");
const CITED_LINES = /^(h\d+)\s*:\s*(\d+)(?:\s*[–-]\s*(?:\1\s*:\s*)?(\d+))?$/i;
const WHOLE_CITATION = new RegExp(`^${CLOSED}$`, "i");
const CITATION_HEAD = /^\[\s*(?:h\d*\s*)?$/i;
const CITATION_BODY = /^\[\s*h\d+\s*[:,;–-]$/i;

const SPACE = /\s/;
const CLOSING_MARKS = "\"')]*_`";
const ABBREVIATION = /(?:^|[^a-z])(?:e\.g|i\.e|etc|vs|cf|approx|incl|resp|al)$/i;
const ITEM_NUMBER = /^\s*\d+$/;
const ITEM_MARK = /^\s*(?:[-*•]|\d+[.)])$/;
const HINT_LINE = /^\s*HINT\s*$/;

function lastWords(text: string): string {
  const plain = plainWords(text);
  return plain.length <= TAIL ? plain : `x${plain.slice(-TAIL)}`;
}

function sentenceFilter(sent: readonly GuideHunk[]) {
  const hunks = new Map(sent.map((hunk) => [hunk.id, hunk]));
  let tail = "";

  function citeFrame(raw: string, closed: boolean): AskFrame {
    const [, id = "", first, last = first] = CITED_LINES.exec(raw) ?? [];
    const hunk = closed ? hunks.get(id.toLowerCase()) : undefined;
    const range = Number(first) > 0 ? hunk?.lines.slice(Number(first) - 1, Number(last)) : undefined;
    const end = hunk?.lines[Number(last) - 1];
    const found = range?.find(({ side }) => side === end?.side);
    if (!hunk || !found || !end) return { type: "bad_cite", raw };
    const { side, fileLine, text } = found;
    const lines = end.fileLine > fileLine ? { line: fileLine, lastLine: end.fileLine } : { line: fileLine };
    return { type: "cite", cite: { pr: hunk.pr, path: hunk.hunk.path, side, ...lines, text } };
  }

  function citeFrames(token: string): AskFrame[] {
    return token
      .replace(/^\[|\]$/g, "")
      .split(/[,;]/)
      .map((entry) => entry.trim())
      .filter((entry) => entry !== "")
      .map((entry) => citeFrame(entry, !token.startsWith("[") || token.endsWith("]")));
  }

  return (piece: string): AskFrame[] => {
    const parts = piece.split(CITATIONS);
    const words = tail + parts.filter((_, index) => index % 2 === 0).join("");
    const problems = new Set([...wordingProblems(piece), ...wordingProblems(words)]);
    if (problems.size > 0) return [{ type: "removed", reason: [...problems].join(" and ") }];
    tail = lastWords(words);
    return parts.flatMap((part, index): AskFrame[] => {
      if (index % 2 === 1) return citeFrames(part);
      return part === "" ? [] : [{ type: "text", text: part }];
    });
  };
}

export function citeFilter(sent: readonly GuideHunk[]): CiteFilter {
  const checked = sentenceFilter(sent);
  let frames: AskFrame[] = [];
  let atStart = true;

  let held = "";
  let last = "";
  let ending: "no" | "marked" | "spaced" = "no";
  let hasWords = false;
  let blankLine = true;
  let lineStart = 0;
  let lastSpace = 0;

  let bracket = "";
  let entryLength: number | null = null;

  function release(length: number): void {
    if (length > 0) {
      frames.push(...checked(held.slice(0, length)));
      atStart = false;
    }
    held = held.slice(length);
    hasWords = held.trim() !== "";
    lineStart = Math.max(0, lineStart - length);
    lastSpace = Math.max(0, lastSpace - length);
    if (held === "") ending = "no";
  }

  function takeHint(): boolean {
    if (!atStart || held.length > SHORT_LINE || !HINT_LINE.test(held)) return false;
    frames.push({ type: "hint" });
    held = "";
    atStart = false;
    release(0);
    return true;
  }

  function lineMatches(pattern: RegExp): boolean {
    return held.length - lineStart <= SHORT_LINE && pattern.test(held.slice(lineStart));
  }

  function endsSentence(mark: string): boolean {
    if (!".!?".includes(mark) || held === "" || last === "." || SPACE.test(last)) return false;
    return mark !== "." || !(ABBREVIATION.test(held.slice(-12)) || lineMatches(ITEM_NUMBER));
  }

  function takeSpace(char: string): void {
    if (lineStart > 0 && lineMatches(ITEM_MARK)) release(lineStart);
    const newLine = char === "\n";
    if (newLine && takeHint()) return;
    if (ending === "marked" || (newLine && blankLine && hasWords)) ending = "spaced";
    held += char;
    last = char;
    lastSpace = held.length;
    if (newLine) {
      lineStart = held.length;
      blankLine = true;
    }
  }

  function takeVisible(text: string): void {
    held += text;
    last = text.slice(-1);
    hasWords = true;
    blankLine = false;
  }

  function takePlain(text: string): void {
    for (let index = 0; index < text.length; index++) {
      const char = text.charAt(index);
      const space = SPACE.test(char);
      if (ending === "spaced" && !space) release(held.length);
      if (held.length >= ASK_LIMITS.sentence && lastSpace > 0) release(lastSpace);
      if (space) {
        takeSpace(char);
        continue;
      }
      const closing = ending === "marked" && CLOSING_MARKS.includes(char);
      if (!closing) ending = endsSentence(char) ? "marked" : "no";
      takeVisible(char);
    }
  }

  function takeCitation(text: string): void {
    if (ending === "spaced") ending = "marked";
    takeVisible(text);
  }

  function closeBracket(take: (text: string) => void): void {
    const text = bracket;
    bracket = "";
    entryLength = null;
    take(text);
  }

  function mayBeCitation(char: string): boolean {
    if (entryLength !== null) {
      entryLength = char === "," || char === ";" ? 0 : entryLength + 1;
      return entryLength <= ENTRY;
    }
    if (bracket.length > SHORT_LINE) return false;
    if (CITATION_BODY.test(bracket)) entryLength = 0;
    return entryLength !== null || CITATION_HEAD.test(bracket);
  }

  function take(char: string): void {
    if (char === "[") {
      closeBracket(takePlain);
      bracket = char;
    } else if (bracket === "") {
      takePlain(char);
    } else {
      bracket += char;
      if (char === "]") closeBracket(WHOLE_CITATION.test(bracket) ? takeCitation : takePlain);
      else if (!mayBeCitation(char)) closeBracket(takePlain);
    }
  }

  function drain(): AskFrame[] {
    const ready = frames;
    frames = [];
    return ready;
  }

  return {
    push(text) {
      for (let index = 0; index < text.length; index++) take(text.charAt(index));
      return drain();
    },
    end() {
      closeBracket(takePlain);
      if (!takeHint()) release(held.length);
      return drain();
    },
  };
}
