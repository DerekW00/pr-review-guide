import type { Card } from "./card-file.js";
import { isActive, reasonText, standingOf, type Teaching } from "./card-select.js";
import {
  dayOf,
  demotedRules,
  foldCards,
  repoOf,
  shippedNoAnswer,
  type CardState,
  type HistoryEvent,
} from "./card-state.js";
import type { PublicCase } from "./public-case.js";
import type { PartKey, RecordEvent } from "./record.js";
import type { StudyEvent, StudyItem, StudyOwnItem } from "./study-record.js";
import { MATCH_LABELS } from "./types.js";

export interface StudySettings {
  readonly items: number;
  readonly cases: boolean;
}

export interface StudyInput {
  readonly now: string;
  readonly history: readonly HistoryEvent[];
  readonly log: readonly StudyEvent[];
  readonly cards: readonly Pick<Card, "id" | "wave">[];
  readonly cases: readonly Pick<PublicCase, "id" | "card">[];
  readonly teaching: Teaching;
  readonly study: StudySettings;
}

export interface StudyPlan {
  readonly items: readonly StudyItem[];
  readonly due: number;
  readonly waiting: readonly { readonly card: string; readonly dueOn: string }[];
}

type MatchedEvent = Extract<RecordEvent, { type: "card_matched" }>;

interface Hunk {
  readonly event: MatchedEvent;
  readonly closedAt: number;
  readonly closedOn: string;
  readonly position: number;
}

interface Due {
  readonly card: string;
  readonly dueOn: string;
  readonly meeting: StudyOwnItem["meeting"];
  readonly state: CardState | null;
}

interface Fresh {
  readonly hunk: Hunk;
  readonly shipped: number;
  readonly state: CardState | null;
}

const SHIPPED_UNITS = 2;

function partId({ pr, path, contentHash, occurrence }: PartKey): string {
  return JSON.stringify([pr, path, contentHash, occurrence]);
}

function unitCard(unit: string, card: string): string {
  return JSON.stringify([unit.toLowerCase(), card]);
}

function hunkId(unit: string, commit: string, part: PartKey): string {
  return JSON.stringify([unit.toLowerCase(), commit, partId(part)]);
}

function goneItems(log: readonly StudyEvent[]): StudyItem[] {
  return log.flatMap((event) => {
    if (event.type !== "study_item_skipped" || event.cause !== "gone") return [];
    const started = log.find((each) => each.type === "study_started" && each.session === event.session);
    const item = started?.type === "study_started" ? started.items[event.item] : undefined;
    return item ? [item] : [];
  });
}

function lastCloses(history: readonly HistoryEvent[]) {
  const closes = new Map<string, { parts: ReadonlySet<string>; at: number; on: string }>();
  history.forEach(({ event }, at) => {
    if (event.type !== "unit_closed") return;
    closes.set(event.unit.toLowerCase(), { parts: new Set(event.parts.map(partId)), at, on: dayOf(event.at) });
  });
  return closes;
}

function settledIn(history: readonly HistoryEvent[], promptCap: number): ReadonlySet<string> {
  return new Set(
    history.flatMap(({ event }) => {
      const settles =
        (event.type === "card_shown" && event.view === "full") ||
        (event.type === "prompt_answered" && event.prompt === "card") ||
        event.type === "card_self_marked" ||
        (promptCap === 0 && event.type === "prompt_offered" && event.prompt === "card");
      return settles && "card" in event ? [unitCard(event.unit, event.card)] : [];
    }),
  );
}

function ruleIn(unit: string, card: string, rule: string): string {
  return JSON.stringify([unitCard(unit, card), rule]);
}

function markedIn(history: readonly HistoryEvent[]): ReadonlySet<string> {
  return new Set(
    history.flatMap(({ event }) =>
      event.type === "card_not_applicable" ? [ruleIn(event.unit, event.card, event.rule)] : [],
    ),
  );
}

export function isUsedUp(
  { unit, card, rule }: StudyOwnItem,
  history: readonly HistoryEvent[],
  promptCap: number,
): boolean {
  return settledIn(history, promptCap).has(unitCard(unit, card)) || markedIn(history).has(ruleIn(unit, card, rule));
}

function usableHunks(input: StudyInput, states: ReadonlyMap<string, CardState>): ReadonlyMap<string, Hunk> {
  const { history, log, teaching } = input;
  const closes = lastCloses(history);
  const settled = settledIn(history, teaching.promptCap);
  const marked = markedIn(history);
  const gone = new Set(
    goneItems(log).flatMap((item) => (item.kind === "own" ? [hunkId(item.unit, item.commit, item.part)] : [])),
  );

  const demoted = new Map<string, ReadonlySet<string>>();
  const demotedIn = (repo: string) => {
    const rules = demoted.get(repo) ?? demotedRules(history, repo);
    demoted.set(repo, rules);
    return rules;
  };

  const usable = history.flatMap(({ event }, position): Hunk[] => {
    if (event.type !== "card_matched") return [];
    const close = closes.get(event.unit.toLowerCase());
    if (!close?.parts.has(partId(event))) return [];
    if (settled.has(unitCard(event.unit, event.card))) return [];
    if (marked.has(ruleIn(event.unit, event.card, event.rule))) return [];
    if (states.get(event.card)?.lastUnit?.toLowerCase() === event.unit.toLowerCase()) return [];
    if (gone.has(hunkId(event.unit, event.commit, event))) return [];
    if (demotedIn(repoOf(event.unit)).has(event.rule)) return [];
    return [{ event, closedAt: close.at, closedOn: close.on, position }];
  });

  const best = new Map<string, Hunk>();
  for (const hunk of usable.sort(byNewestClose)) {
    if (!best.has(hunk.event.card)) best.set(hunk.event.card, hunk);
  }
  return best;
}

function labelRank({ event }: Hunk): number {
  return MATCH_LABELS.indexOf(event.label);
}

function byNewestClose(a: Hunk, b: Hunk): number {
  return b.closedAt - a.closedAt || labelRank(a) - labelRank(b) || a.position - b.position;
}

function ownItem(
  { event }: Hunk,
  { meeting, why, reason }: Pick<StudyOwnItem, "meeting" | "why" | "reason">,
): StudyOwnItem {
  const { card, rule, label, unit, commit, pr, path, contentHash, occurrence, range } = event;
  const part = { pr, path, contentHash, occurrence };
  return { kind: "own", card, meeting, rule, label, unit, commit, part, range, why, reason };
}

function dueCards(input: StudyInput, states: ReadonlyMap<string, CardState>): Due[] {
  const today = dayOf(input.now);
  return input.cards
    .flatMap(({ id }): Due[] => {
      const state = states.get(id);
      const standing = standingOf(state, today);
      if (standing.kind !== "due" || !isActive({ cards: input.cards, settings: input.teaching }, id)) return [];
      return [{ card: id, dueOn: standing.dueOn, meeting: standing.meeting, state: state ?? null }];
    })
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.card.localeCompare(b.card));
}

function dueItem({ meeting, state }: Due, hunk: Hunk): StudyItem {
  const reason = reasonText({ meeting, why: "due", state, shipped: 0 });
  return ownItem(hunk, { meeting, why: "due", reason });
}

function byNeed(a: Fresh, b: Fresh): number {
  return (
    b.shipped - a.shipped ||
    b.hunk.closedAt - a.hunk.closedAt ||
    labelRank(a.hunk) - labelRank(b.hunk) ||
    a.hunk.event.card.localeCompare(b.hunk.event.card)
  );
}

function newItem(
  input: StudyInput,
  states: ReadonlyMap<string, CardState>,
  hunks: ReadonlyMap<string, Hunk>,
): StudyItem | undefined {
  const today = dayOf(input.now);
  const shipped = shippedNoAnswer(input.history, today, "");
  const [first] = [...hunks]
    .filter(
      ([card]) =>
        isActive({ cards: input.cards, settings: input.teaching }, card) &&
        standingOf(states.get(card), today).kind === "new",
    )
    .map(([card, hunk]): Fresh => ({ hunk, shipped: shipped.get(card) ?? 0, state: states.get(card) ?? null }))
    .sort(byNeed);
  if (!first) return undefined;
  const why = first.shipped >= SHIPPED_UNITS ? "shipped" : "new";
  const reason =
    why === "shipped"
      ? reasonText({ meeting: 1, why, state: first.state, shipped: first.shipped })
      : `New to you: a change you closed on ${first.hunk.closedOn} had this decision.`;
  return ownItem(first.hunk, { meeting: 1, why, reason });
}

function caseItem(input: StudyInput, listed: readonly StudyItem[]): StudyItem | undefined {
  const metCases = new Map(
    input.log.flatMap((event) => ("case" in event ? [[event.case, event.card] as const] : [])),
  );
  const metPerCard = new Map<string, number>();
  for (const card of metCases.values()) metPerCard.set(card, (metPerCard.get(card) ?? 0) + 1);
  const gone = new Set(goneItems(input.log).flatMap((item) => (item.kind === "case" ? [item.case] : [])));
  const matched = new Set(
    input.history.flatMap(({ event }) => (event.type === "card_matched" ? [event.card] : [])),
  );
  const rank = (card: string) => Number(matched.has(card));

  const [first] = input.cases
    .filter(
      ({ id, card }) =>
        !metCases.has(id) &&
        !gone.has(id) &&
        input.cards.some((each) => each.id === card) &&
        !listed.some((item) => item.card === card),
    )
    .sort((a, b) => rank(a.card) - rank(b.card) || (metPerCard.get(a.card) ?? 0) - (metPerCard.get(b.card) ?? 0));
  if (!first) return undefined;
  const reason = matched.has(first.card)
    ? "Extra practice: no new card is left on your own closed changes."
    : "Extra practice: none of your recorded changes had this decision.";
  return { kind: "case", case: first.id, card: first.card, reason };
}

export function selectStudy(input: StudyInput): StudyPlan {
  if (!input.teaching.teaching) return { items: [], due: 0, waiting: [] };
  const states = foldCards(input.history, input.teaching.gapDays);
  const hunks = usableHunks(input, states);
  const due = dueCards(input, states);
  const ready = due.flatMap((each) => {
    const hunk = hunks.get(each.card);
    return hunk ? [dueItem(each, hunk)] : [];
  });
  const waiting = due.filter(({ card }) => !hunks.has(card)).map(({ card, dueOn }) => ({ card, dueOn }));

  const items = ready.slice(0, input.study.items);
  if (items.length < input.study.items) {
    const extra = newItem(input, states, hunks) ?? (input.study.cases ? caseItem(input, items) : undefined);
    if (extra) items.push(extra);
  }
  return { items, due: ready.length, waiting };
}
