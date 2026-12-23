import { showBidi, type AskScope, type DayUsage, type LineRange, type ModelView, type TokenUsage } from "@prg/core";

const NUMBER_FORMAT = new Intl.NumberFormat("en-US");

const SCOPE_RANK: Readonly<Record<AskScope, number>> = {
  hunk: 0,
  file: 1,
  unit: 2,
};

const SENT_SCOPE_LABEL: Readonly<Record<AskScope, string>> = {
  hunk: "this hunk",
  file: "this file",
  unit: "the whole unit",
};

export interface SentScopeSummary {
  readonly scope: AskScope;
  readonly hunks: number;
  readonly listedOnly: number;
  readonly host?: string;
}

export type TextSegment =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "code"; readonly text: string };

export function formatCount(value: number): string {
  return NUMBER_FORMAT.format(value);
}

export function formatHunks(count: number): string {
  return `${formatCount(count)} ${count === 1 ? "hunk" : "hunks"}`;
}

export function formatLines({ start, count }: LineRange): string {
  return count > 1 ? `lines ${start}–${start + count - 1}` : `line ${start}`;
}

export function formatDestination(host: string | undefined): string {
  return host === undefined ? "the Claude API" : showBidi(host);
}

export function formatDayUsage({ tokens, limit }: DayUsage): string {
  return `Today: ${formatCount(tokens)} of ${formatCount(limit)} tokens`;
}

export function formatTokenUsage({ input, cacheRead, cacheWrite, output }: TokenUsage): string {
  const out = output === null ? "output not reported" : `output ${formatCount(output)} tokens`;
  return `Input ${formatCount(input)} · cache read ${formatCount(cacheRead)} · cache write ${formatCount(cacheWrite)} · ${out}, as the API reported`;
}

export function formatPreAskPrefix(
  model: ModelView,
  scope: AskScope = "hunk",
  pendingQuestion = false,
): string {
  const where = formatDestination(model.host);
  const scopeCode =
    scope === "unit"
      ? "the code of the whole unit (and paths and line ranges of the unit's other hunks if narrowed)"
      : `the code of ${SENT_SCOPE_LABEL[scope]}, the paths and line ranges of the unit's other hunks`;
  const openQuestion = pendingQuestion ? ", the tool's open question" : "";
  return `Goes to ${where}: ${scopeCode}, the files that were not checked, rule hits${openQuestion} and your question. The record keeps only that you asked.`;
}

export function formatPreAskLine(
  model: ModelView,
  today: DayUsage,
  scope: AskScope = "hunk",
  pendingQuestion = false,
): string {
  return `${formatPreAskPrefix(model, scope, pendingQuestion)} · ${showBidi(model.model)} (${model.askEffort}) · ${formatDayUsage(today)}`;
}

export function formatPreGuidePrefix(model: ModelView): string {
  const where = formatDestination(model.host);
  return `Goes to ${where}: ${formatHunks(model.hunks)} (${formatCount(model.chars)} characters) · ${showBidi(model.model)} (${model.guideEffort})`;
}

export function formatPreGuideLine(model: ModelView, today: DayUsage): string {
  return `${formatPreGuidePrefix(model)} · ${formatDayUsage(today)}`;
}

export function formatSentLine(
  sent: SentScopeSummary,
  requestedScope: AskScope,
  unitTooLarge: boolean,
): string {
  const total = sent.hunks + sent.listedOnly;
  const counts = `${formatCount(sent.hunks)} of ${formatCount(total)} ${total === 1 ? "hunk" : "hunks"}`;
  const hostPart = sent.host === undefined ? "" : ` to ${showBidi(sent.host)}`;
  const scopeLabel = SENT_SCOPE_LABEL[sent.scope];
  if (SCOPE_RANK[sent.scope] < SCOPE_RANK[requestedScope]) {
    const base = `Sent ${scopeLabel} only (${counts})${hostPart}.`;
    if (sent.scope === "hunk" || unitTooLarge) {
      return `${base} ${requestedScope === "unit" ? "The whole unit" : "This file"} is too large for one question.`;
    }
    if (requestedScope === "unit") {
      return `${base} The whole unit opens after your first mark, answer or skip.`;
    }
    return base;
  }
  return `Sent ${scopeLabel} (${counts})${hostPart}`;
}

export function formatListedOnlyLine(listedOnly: number): string | null {
  if (listedOnly <= 0) return null;
  if (listedOnly === 1) {
    return "The path and line range of 1 more hunk were sent, not its code.";
  }
  return `The paths and line ranges of ${formatCount(listedOnly)} more hunks were sent, not their code.`;
}

export function formatRemovedReason(reason: string): string {
  const clean = showBidi(reason).trim();
  const withSubject = /^(?:holds|says)\b/i.test(clean) ? `it ${clean}` : clean;
  const ended = /[.!?]$/.test(withSubject) ? withSubject : `${withSubject}.`;
  return `One sentence hidden: ${ended}`;
}

export function citeFileName(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash >= 0 ? path.slice(slash + 1) : path;
}

export function splitBackticks(text: string): readonly TextSegment[] {
  const segments: TextSegment[] = [];
  let cursor = 0;
  let plainStart = 0;

  while (cursor < text.length) {
    if (text.charAt(cursor) !== "`") {
      cursor += 1;
      continue;
    }
    let tickRun = 0;
    while (cursor + tickRun < text.length && text.charAt(cursor + tickRun) === "`") {
      tickRun += 1;
    }
    if (tickRun !== 1) {
      cursor += tickRun;
      continue;
    }
    let close = cursor + 1;
    while (close < text.length && text.charAt(close) !== "`" && text.charAt(close) !== "\n" && text.charAt(close) !== "\r") {
      close += 1;
    }
    const validClose =
      close < text.length &&
      close > cursor + 1 &&
      text.charAt(close) === "`" &&
      text.charAt(close + 1) !== "`";
    if (!validClose) {
      cursor += 1;
      continue;
    }
    if (cursor > plainStart) {
      segments.push({ kind: "text", text: text.slice(plainStart, cursor) });
    }
    segments.push({ kind: "code", text: text.slice(cursor + 1, close) });
    cursor = close + 1;
    plainStart = cursor;
  }

  if (plainStart < text.length) {
    segments.push({ kind: "text", text: text.slice(plainStart) });
  }
  return segments;
}
