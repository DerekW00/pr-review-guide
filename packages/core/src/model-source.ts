import { exportHunk, exportSource, hunkPlace, safeJson, type GuideHunk, type GuideSource } from "./guide-source.js";
import type { AskScope } from "./model.js";

export const MODEL_KEY_LENGTH = 32;

const MODEL_KEY = /^[0-9a-f]{32}$/;

export interface SentHunks {
  readonly scope: AskScope;
  readonly sent: readonly GuideHunk[];
  readonly listedOnly: readonly GuideHunk[];
}

function hitsFor({ hits }: GuideSource, { scope, sent }: SentHunks): GuideSource["hits"] {
  if (scope === "unit") return hits;
  const paths = new Map<number, Set<string>>();
  for (const { pr, hunk } of sent) paths.set(pr, (paths.get(pr) ?? new Set<string>()).add(hunk.path));
  return hits.filter(({ pr, path }) => paths.get(pr)?.has(path));
}

function modelDocument(source: GuideSource, context: SentHunks | "all"): object {
  if (context === "all") return exportSource(source);
  const { scope, sent, listedOnly } = context;
  const { descriptions, ...shared } = exportSource({ ...source, hits: hitsFor(source, context), hunks: [] });
  return {
    ...shared,
    ...(scope === "unit" && { descriptions }),
    hunks: sent.map(exportHunk),
    listedOnly: listedOnly.map(hunkPlace),
  };
}

export function renderModelSource(source: GuideSource, context: SentHunks | "all", key: string): string {
  if (!MODEL_KEY.test(key)) throw new Error(`the key of the diff block needs ${MODEL_KEY_LENGTH} hexadecimal characters`);
  return [`DIFF DATA key=${key}`, safeJson(modelDocument(source, context)), `END DIFF DATA key=${key}`].join("\n");
}

export function modelSourceChars(source: GuideSource, context: SentHunks | "all"): number {
  return renderModelSource(source, context, "0".repeat(MODEL_KEY_LENGTH)).length;
}

function tagged(tag: "tool_note" | "owner_question" | "earlier_answer", text: string): string {
  return `<${tag}>\n${text.replaceAll("<", "&lt;")}\n</${tag}>`;
}

export function earlierAnswerText(text: string): string {
  return tagged("earlier_answer", text);
}

export function askText(notes: readonly string[], question: string): string {
  return [...notes.map((note) => tagged("tool_note", note)), tagged("owner_question", question)].join("\n");
}
