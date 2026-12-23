import { hunkKey } from "./diff.js";
import type { GuideHunk, GuideSource } from "./guide-source.js";
import { wordingProblems } from "./guide-wording.js";
import { GUIDE_LIMITS, type Cite, type Guide, type StoredCite, type StoredGuide } from "./guide.js";
import { planCheck } from "./plan-check.js";
import type { PartKey } from "./record.js";
import { DEPTHS, type HunkKey } from "./types.js";

const COPIED_LINE_LENGTH = 12;

interface Field {
  readonly name: string;
  readonly text: string;
  readonly limit: number;
}

function fieldsOf({ stops, context, question, raiseDepth }: Guide): Field[] {
  const { title, text } = GUIDE_LIMITS;
  return [
    ...stops.flatMap((stop, index) => [
      { name: `stops.${index}.title`, text: stop.title, limit: title },
      { name: `stops.${index}.reason`, text: stop.reason, limit: text },
    ]),
    ...context.map((each, index) => ({ name: `context.${index}`, text: each.text, limit: text })),
    { name: "question", text: question, limit: text },
    ...(raiseDepth ? [{ name: "raiseDepth.reason", text: raiseDepth.reason, limit: text }] : []),
  ];
}

function commitSet(commits: GuideSource["commits"]): string {
  return JSON.stringify([...new Set(commits.map(({ pr, commit }) => `${pr} ${commit}`))].sort());
}

function identityProblems(guide: Guide, source: GuideSource): string[] {
  const problems: string[] = [];
  if (guide.unit.toLowerCase() !== source.unit.toLowerCase()) {
    problems.push(`unit: the guide is for ${guide.unit}, not ${source.unit}`);
  }
  if (commitSet(guide.commits) !== commitSet(source.commits)) {
    problems.push("commits: the guide was written for other commits. Export again.");
  }
  return problems;
}

function placementProblems(guide: Guide, source: GuideSource): string[] {
  const known = new Set(source.hunks.map((hunk) => hunk.id));
  const unknown = guide.stops.flatMap((stop, index) =>
    stop.hunks.filter((id) => !known.has(id)).map((id) => `stops.${index}.hunks: no hunk ${id}`),
  );

  const misplaced = new Map<string, string>();
  for (const pr of new Set(source.hunks.map((hunk) => hunk.pr))) {
    const layer = source.hunks.filter((hunk) => hunk.pr === pr);
    const keys = new Map(layer.map((each) => [each.id, hunkKey(each.hunk)]));
    const ids = new Map([...keys].map(([id, key]) => [JSON.stringify(key), id]));
    const stops = guide.stops.map(({ title, hunks }, index) => ({
      id: String(index),
      title,
      hunks: hunks.flatMap((id) => keys.get(id) ?? []),
    }));
    const result = planCheck(
      layer.map((each) => each.hunk),
      stops,
    );
    if (result.ok) continue;
    const report = (found: readonly HunkKey[], where: string) => {
      for (const key of found) {
        const id = ids.get(JSON.stringify(key));
        if (id) misplaced.set(id, `${id} is in ${where} stop`);
      }
    };
    report(result.missing, "no");
    report(result.duplicated, "more than one");
  }

  return [...unknown, ...source.hunks.flatMap((hunk) => misplaced.get(hunk.id) ?? [])];
}

function citesOf({ stops, context, raiseDepth }: Guide): (readonly [string, Cite])[] {
  return [
    ...stops.map((stop, index) => [`stops.${index}`, stop.cite] as const),
    ...context.flatMap((each, index) => (each.cite ? [[`context.${index}`, each.cite] as const] : [])),
    ...(raiseDepth ? [["raiseDepth", raiseDepth.cite] as const] : []),
  ];
}

function citeProblems(guide: Guide, hunks: ReadonlyMap<string, GuideHunk>): string[] {
  return citesOf(guide).flatMap(([field, { hunk: id, line, quote }]) => {
    const hunk = hunks.get(id);
    if (!hunk) return [`${field}.cite: no hunk ${id}`];
    const cited = hunk.lines[line - 1];
    if (!cited) return [`${field}.cite: ${id} has no line ${line}`];
    return cited.text === quote.replace(/\r$/, "") ? [] : [`${field}.cite: the quote is not line ${line} of ${id}`];
  });
}

function depthProblems({ raiseDepth }: Guide, source: GuideSource): string[] {
  if (!raiseDepth || DEPTHS.indexOf(raiseDepth.depth) > DEPTHS.indexOf(source.depth)) return [];
  return [`raiseDepth: ${raiseDepth.depth} is not higher than ${source.depth}, the depth from the rules`];
}

function limitProblems(guide: Guide, fields: readonly Field[]): string[] {
  const { stops, context } = GUIDE_LIMITS;
  return [
    ...(guide.stops.length > stops ? [`stops: more than ${stops}`] : []),
    ...(guide.context.length > context ? [`context: more than ${context}`] : []),
    ...fields
      .filter(({ text, limit }) => text.length > limit)
      .map(({ name, limit }) => `${name}: longer than ${limit} characters`),
  ];
}

function copyProblems(fields: readonly Field[], source: GuideSource): string[] {
  const lines = source.hunks
    .flatMap((hunk) => hunk.lines)
    .map(({ text }) => text.slice(1).trim())
    .filter((line) => line.length >= COPIED_LINE_LENGTH);
  return fields
    .filter(({ text }) => lines.some((line) => text.includes(line)))
    .map(({ name }) => `${name}: copies a line of the diff`);
}

function uncitedProblems({ context }: Guide, source: GuideSource): string[] {
  const ids = new Set(source.hunks.map((hunk) => hunk.id));
  const paths = [...source.hunks.map((hunk) => hunk.hunk.path), ...source.hits.map((hit) => hit.path)];
  const names = paths.map((path) => path.slice(path.lastIndexOf("/") + 1));
  const pointsAtCode = (text: string) =>
    text.includes("`") ||
    (text.match(/\bh\d+\b/g) ?? []).some((id) => ids.has(id)) ||
    names.some((name) => text.includes(name));
  return context.flatMap(({ text, cite }, index) =>
    cite === null && pointsAtCode(text) ? [`context.${index}: points at code and has no cite`] : [],
  );
}

function toStored(guide: Guide, source: GuideSource, hunks: ReadonlyMap<string, GuideHunk>): StoredGuide {
  const partOf = (id: string): PartKey => {
    const { pr, hunk } = hunks.get(id)!;
    return { pr, ...hunkKey(hunk) };
  };
  const stored = ({ hunk, line }: Cite): StoredCite => ({ part: partOf(hunk), line });
  return {
    unit: source.unit,
    commits: [...source.commits],
    stops: guide.stops.map(({ title, reason, cite, hunks: ids }) => ({
      title,
      reason,
      cite: stored(cite),
      hunks: ids.map(partOf),
    })),
    context: guide.context.map(({ text, cite }) => ({ text, cite: cite && stored(cite) })),
    question: guide.question,
    raiseDepth: guide.raiseDepth ? { ...guide.raiseDepth, cite: stored(guide.raiseDepth.cite) } : null,
  };
}

export function checkGuide(
  guide: Guide,
  source: GuideSource,
): { ok: true; stored: StoredGuide } | { ok: false; problems: readonly string[] } {
  const hunks = new Map(source.hunks.map((hunk) => [hunk.id, hunk]));
  const fields = fieldsOf(guide);
  const identity = identityProblems(guide, source);
  const problems = [
    ...identity,
    ...(identity.length > 0
      ? []
      : [...placementProblems(guide, source), ...citeProblems(guide, hunks), ...depthProblems(guide, source)]),
    ...limitProblems(guide, fields),
    ...fields.flatMap(({ name, text }) => wordingProblems(text).map((message) => `${name}: ${message}`)),
    ...copyProblems(fields, source),
    ...uncitedProblems(guide, source),
  ];
  return problems.length > 0 ? { ok: false, problems } : { ok: true, stored: toStored(guide, source, hunks) };
}
