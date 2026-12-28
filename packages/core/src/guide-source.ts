import { bodyView, headOf } from "./body-view.js";
import { hunkTexts, parseFile } from "./diff.js";
import { showBidi } from "./text.js";
import type { AreaHit, Depth, Hunk, PrInfo } from "./types.js";

export interface HunkLine {
  readonly line: number;
  readonly side: "old" | "new";
  readonly fileLine: number;
  readonly text: string;
}

export interface GuideCommit {
  readonly pr: number;
  readonly commit: string;
}

export interface GuideHunk {
  readonly id: string;
  readonly pr: number;
  readonly hunk: Hunk;
  readonly lines: readonly HunkLine[];
}

export interface GuideDescription {
  readonly pr: number;
  readonly text: string;
  readonly cut: boolean;
}

export interface GuideSource {
  readonly unit: string;
  readonly depth: Depth;
  readonly commits: readonly GuideCommit[];
  readonly hits: readonly (AreaHit & { readonly pr: number })[];
  readonly notChecked: readonly { readonly pr: number; readonly text: string }[];
  readonly descriptions: readonly GuideDescription[];
  readonly hunks: readonly GuideHunk[];
}

export function hunkLines(hunk: Pick<Hunk, "oldRange" | "newRange">, text: string): HunkLine[] {
  const lines: HunkLine[] = [];
  let oldLine = hunk.oldRange.start;
  let newLine = hunk.newRange.start;

  for (const raw of text.split("\n")) {
    const marker = raw[0];
    if (marker !== "+" && marker !== "-" && marker !== " ") continue;
    const side = marker === "-" ? "old" : "new";
    const fileLine = side === "old" ? oldLine : newLine;
    lines.push({ line: lines.length + 1, side, fileLine, text: raw.replace(/\r$/, "") });
    if (marker !== "+") oldLine++;
    if (marker !== "-") newLine++;
  }

  return lines;
}

export const DESCRIPTION_CHARS = 4000;
const UNCLOSED_COMMENT = /<!--(?![\s\S]*-->)[\s\S]*$/;

function descriptionOf({ ref, body }: PrInfo): GuideDescription[] {
  const view = bodyView(body);
  const whole = view?.blocks.map(({ text }) => text).join("\n").replace(UNCLOSED_COMMENT, "") ?? "";
  if (whole.trim() === "") return [];
  const text = headOf(whole, DESCRIPTION_CHARS);
  return [{ pr: ref.number, text, cut: view?.cut === true || text.length < whole.length }];
}

export function guideSource(
  unit: string,
  depth: Depth,
  layers: readonly {
    readonly pr: PrInfo;
    readonly hits: readonly AreaHit[];
    readonly notChecked: readonly string[];
  }[],
): GuideSource {
  const hunks = layers.flatMap(({ pr }) => {
    const texts = pr.files.flatMap(hunkTexts);
    return pr.files
      .flatMap(parseFile)
      .map((hunk, index) => ({ pr: pr.ref.number, hunk, lines: hunkLines(hunk, texts[index] ?? "") }));
  });
  return {
    unit,
    depth,
    commits: layers.map(({ pr }) => ({ pr: pr.ref.number, commit: pr.headSha })),
    hits: layers.flatMap(({ pr, hits }) => hits.map((hit) => ({ ...hit, pr: pr.ref.number }))),
    notChecked: layers.flatMap(({ pr, notChecked }) => notChecked.map((text) => ({ pr: pr.ref.number, text }))),
    descriptions: layers.flatMap(({ pr }) => descriptionOf(pr)),
    hunks: hunks.map((each, index) => ({ id: `h${index + 1}`, ...each })),
  };
}

export function hunkPlace({ id, pr, hunk: { path, oldRange, newRange } }: GuideHunk) {
  return { id, pr, path, oldRange, newRange };
}

export function exportHunk(each: GuideHunk) {
  return { ...hunkPlace(each), lines: each.lines.map(({ line, text }) => ({ line, text })) };
}

export function exportSource({ unit, commits, depth, hits, notChecked, descriptions, hunks }: GuideSource) {
  return {
    unit,
    commits: commits.map(({ pr, commit }) => ({ pr, commit })),
    depth,
    hits: hits.map(({ pr, area, label, path, line, side, reason }) => ({ pr, area, label, path, line, side, reason })),
    notChecked: notChecked.map(({ pr, text }) => ({ pr, text })),
    descriptions: descriptions.map(({ pr, text, cut }) => ({ pr, text, cut })),
    hunks: hunks.map(exportHunk),
  };
}

export function safeJson(document: object, indent?: number): string {
  return showBidi(JSON.stringify(document, null, indent)).replace(
    /[\u007f-\u009f\u2028\u2029]/g,
    (control) => `\\u${control.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

export function renderGuideExport(source: GuideSource): string {
  return safeJson(exportSource(source), 2);
}
