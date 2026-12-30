import { hunkKey } from "./diff.js";
import type { GuideHunk, GuideSource } from "./guide-source.js";
import { generalWordingProblems, wordingProblems } from "./guide-wording.js";
import {
  GUIDE_LIMITS,
  GUIDE_OUTER_LIMITS,
  type Cite,
  type Guide,
  type GuideLimits,
  type StoredCite,
  type StoredGuide,
} from "./guide.js";
import { planCheck } from "./plan-check.js";
import type { PartKey } from "./record.js";
import { DEPTHS, type HunkKey } from "./types.js";

const COPIED_LINE_LENGTH = 12;
const WORDS = /[\p{L}\p{N}_$]+/gu;
const IDENTIFIER = /^[\w$]+$/;

interface Field {
  readonly name: string;
  readonly text: string;
  readonly limit: number;
  readonly general?: boolean;
}

function fieldsOf({ summary, why, stops, concepts = [], context, question, answer, raiseDepth }: Guide, limits: GuideLimits): Field[] {
  const { title, reason, look, says, conceptName, explains, conceptQuestion, point } = limits;
  return [
    ...(summary === undefined ? [] : [{ name: "summary", text: summary, limit: limits.summary }]),
    ...(why ? [{ name: "why", text: why, limit: limits.why }] : []),
    ...stops.flatMap((stop, index) => [
      { name: `stops.${index}.title`, text: stop.title, limit: title },
      { name: `stops.${index}.reason`, text: stop.reason, limit: reason },
      ...(stop.look === undefined ? [] : [{ name: `stops.${index}.look`, text: stop.look, limit: look }]),
      ...(stop.says === undefined ? [] : [{ name: `stops.${index}.says`, text: stop.says, limit: says }]),
    ]),
    ...concepts.flatMap((each, index) => [
      { name: `concepts.${index}.name`, text: each.name, limit: conceptName },
      { name: `concepts.${index}.explains`, text: each.explains, limit: explains, general: true },
      { name: `concepts.${index}.here.text`, text: each.here.text, limit: limits.hereText },
      { name: `concepts.${index}.question`, text: each.question, limit: conceptQuestion, general: true },
      ...each.points.map((said, at) => ({
        name: `concepts.${index}.points.${at}`,
        text: said,
        limit: point,
        general: true,
      })),
    ]),
    ...context.map((each, index) => ({ name: `context.${index}`, text: each.text, limit: limits.contextText })),
    { name: "question", text: question, limit: limits.closingQuestion },
    ...(answer ? [{ name: "answer.text", text: answer.text, limit: limits.closingAnswer }] : []),
    ...(raiseDepth ? [{ name: "raiseDepth.reason", text: raiseDepth.reason, limit: limits.raiseReason }] : []),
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

function citesOf({ stops, concepts = [], context, answer, raiseDepth }: Guide): (readonly [string, Cite])[] {
  return [
    ...stops.map((stop, index) => [`stops.${index}.cite`, stop.cite] as const),
    ...stops.flatMap((stop, index) => (stop.answer ? [[`stops.${index}.answer`, stop.answer] as const] : [])),
    ...concepts.map(({ here }, index) => [`concepts.${index}.here.cite`, here.cite] as const),
    ...context.flatMap((each, index) => (each.cite ? [[`context.${index}.cite`, each.cite] as const] : [])),
    ...(answer ? [["answer.cite", answer.cite] as const] : []),
    ...(raiseDepth ? [["raiseDepth.cite", raiseDepth.cite] as const] : []),
  ];
}

function citeProblems(guide: Guide, hunks: ReadonlyMap<string, GuideHunk>): string[] {
  return citesOf(guide).flatMap(([field, { hunk: id, line, quote }]) => {
    const hunk = hunks.get(id);
    if (!hunk) return [`${field}: no hunk ${id}`];
    const cited = hunk.lines[line - 1];
    if (!cited) return [`${field}: ${id} has no line ${line}`];
    return cited.text === quote.replace(/\r$/, "") ? [] : [`${field}: the quote is not line ${line} of ${id}`];
  });
}

function answerProblems({ stops }: Guide, known: ReadonlyMap<string, GuideHunk>): string[] {
  return stops.flatMap(({ cite, answer, hunks }, index) => [
    ...(known.has(cite.hunk) && !hunks.includes(cite.hunk) ? [`stops.${index}.cite: ${cite.hunk} is not in this stop`] : []),
    ...(answer && !hunks.includes(answer.hunk) ? [`stops.${index}.answer: ${answer.hunk} is not in this stop`] : []),
  ]);
}

function whyProblems({ why }: Guide, { descriptions }: GuideSource): string[] {
  return why && descriptions.length === 0 ? ["why: there is no description to take it from"] : [];
}

function depthProblems({ raiseDepth }: Guide, source: GuideSource): string[] {
  if (!raiseDepth || DEPTHS.indexOf(raiseDepth.depth) > DEPTHS.indexOf(source.depth)) return [];
  return [`raiseDepth: ${raiseDepth.depth} is not higher than ${source.depth}, the depth from the rules`];
}

function limitProblems(guide: Guide, fields: readonly Field[], limits: GuideLimits): string[] {
  const { stops, context, concepts, fewestPoints, points } = limits;
  const taught = guide.concepts ?? [];
  const firstSupporting = guide.stops.findIndex(({ kind }) => kind === "supporting");
  const coreAfterSupporting =
    firstSupporting >= 0 && guide.stops.slice(firstSupporting + 1).some(({ kind }) => kind === "core");
  return [
    ...(guide.stops.length > stops ? [`stops: more than ${stops}`] : []),
    ...(guide.stops.every(({ kind }) => kind === "supporting") ? ["stops: none of them is core"] : []),
    ...(coreAfterSupporting ? ["stops: a core stop comes after a supporting stop"] : []),
    ...(taught.length > concepts ? [`concepts: more than ${concepts}`] : []),
    ...taught.flatMap((each, index) =>
      each.points.length < fewestPoints || each.points.length > points
        ? [`concepts.${index}.points: not ${fewestPoints} to ${points}`]
        : [],
    ),
    ...(guide.context.length > context ? [`context: more than ${context}`] : []),
    ...fields
      .filter(({ text, limit }) => text.length > limit)
      .map(({ name, limit }) => `${name}: longer than ${limit} characters`),
  ];
}

function wordProblems(fields: readonly Field[]): string[] {
  return fields.flatMap(({ name, text, general }) =>
    (general ? generalWordingProblems(text) : wordingProblems(text)).map((message) => `${name}: ${message}`),
  );
}

function isOneName(line: string): boolean {
  const [name, ...others] = line.match(WORDS) ?? [];
  return name !== undefined && others.length === 0 && IDENTIFIER.test(name);
}

function copyProblems(fields: readonly Field[], source: GuideSource): string[] {
  const lines = source.hunks
    .flatMap((hunk) => hunk.lines)
    .map(({ text }) => text.slice(1).trim())
    .filter((line) => line.length >= COPIED_LINE_LENGTH && !isOneName(line));
  return fields
    .filter(({ text }) => lines.some((line) => text.includes(line)))
    .map(({ name }) => `${name}: copies a line of the diff`);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function uncitedProblems({ context, concepts = [] }: Guide, source: GuideSource): string[] {
  const ids = new Set(source.hunks.map((hunk) => hunk.id));
  const paths = [...source.hunks.map((hunk) => hunk.hunk.path), ...source.hits.map((hit) => hit.path)];
  const matchers = paths.flatMap((path) => {
    const name = path.slice(path.lastIndexOf("/") + 1);
    const found: RegExp[] = [];
    if (path.includes("/")) {
      found.push(new RegExp(`(?<![\\w-]|\\w\\.|\\w/)${escapeRegExp(path)}(?![\\w-]|\\.\\w)`));
    }
    if (name.includes(".") || (name.length >= 4 && !/^[a-z]+$/.test(name))) {
      found.push(new RegExp(`(?<![\\w-]|\\w\\.)${escapeRegExp(name)}(?![\\w-]|\\.\\w)`));
    }
    return found;
  });
  const namesChange = (text: string) =>
    (text.match(/\bh\d+\b/g) ?? []).some((id) => ids.has(id)) || matchers.some((pattern) => pattern.test(text));
  return [
    ...concepts.flatMap(({ explains }, index) =>
      namesChange(explains) ? [`concepts.${index}.explains: names a file or a hunk of this change`] : [],
    ),
    ...context.flatMap(({ text, cite }, index) =>
      cite === null && (text.includes("`") || namesChange(text))
        ? [`context.${index}: points at code and has no cite`]
        : [],
    ),
  ];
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
    summary: guide.summary,
    why: guide.why,
    stops: guide.stops.map(({ answer, ...stop }) => ({
      ...stop,
      cite: stored(stop.cite),
      ...(answer && { answer: stored(answer) }),
      hunks: stop.hunks.map(partOf),
    })),
    concepts: guide.concepts?.map((each) => ({ ...each, here: { ...each.here, cite: stored(each.here.cite) } })),
    context: guide.context.map(({ text, cite }) => ({ text, cite: cite && stored(cite) })),
    question: guide.question,
    ...(guide.answer && { answer: { text: guide.answer.text, cite: stored(guide.answer.cite) } }),
    raiseDepth: guide.raiseDepth ? { ...guide.raiseDepth, cite: stored(guide.raiseDepth.cite) } : null,
  };
}

export type CheckedGuide =
  | { readonly ok: true; readonly stored: StoredGuide }
  | { readonly ok: false; readonly problems: readonly string[] };

export function checkGuide(guide: Guide, source: GuideSource, limits: GuideLimits = GUIDE_LIMITS): CheckedGuide {
  const hunks = new Map(source.hunks.map((hunk) => [hunk.id, hunk]));
  const fields = fieldsOf(guide, limits);
  const identity = identityProblems(guide, source);
  const problems = [
    ...identity,
    ...(identity.length > 0
      ? []
      : [...placementProblems(guide, source), ...citeProblems(guide, hunks), ...depthProblems(guide, source)]),
    ...answerProblems(guide, hunks),
    ...whyProblems(guide, source),
    ...limitProblems(guide, fields, limits),
    ...wordProblems(fields),
    ...copyProblems(fields, source),
    ...uncitedProblems(guide, source),
  ];
  return problems.length > 0 ? { ok: false, problems } : { ok: true, stored: toStored(guide, source, hunks) };
}

function hasUnusableWhy({ why }: Guide, source: GuideSource): boolean {
  const field = { name: "why", text: why ?? "", limit: GUIDE_OUTER_LIMITS.why };
  return (
    source.descriptions.length === 0 ||
    field.text.length > field.limit ||
    wordProblems([field]).length > 0 ||
    copyProblems([field], source).length > 0
  );
}

export function checkWrittenGuide(written: Guide, source: GuideSource, limits: GuideLimits = GUIDE_LIMITS): CheckedGuide {
  const guide = written.why && hasUnusableWhy(written, source) ? { ...written, why: null } : written;
  const whole = checkGuide(guide, source, limits);
  if (whole.ok || !checkGuide({ ...guide, concepts: [] }, source, limits).ok) return whole;
  const sound = (guide.concepts ?? []).filter(
    (concept) => checkGuide({ ...guide, concepts: [concept] }, source, GUIDE_OUTER_LIMITS).ok,
  );
  return checkGuide({ ...guide, concepts: sound.slice(0, limits.concepts) }, source, limits);
}
