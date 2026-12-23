import type { Card } from "./card-file.js";
import type { AreaMatch, CardMatch } from "./card-match.js";
import {
  addDays,
  dayOf,
  foldCards,
  shippedNoAnswer,
  type CardState,
  type GapDays,
  type HistoryEvent,
} from "./card-state.js";
import { isCardEvent, reviewEvents, type CardMeeting, type CardWhy, type RecordEvent } from "./record.js";
import { MATCH_LABELS, type Depth } from "./types.js";

export interface Teaching {
  readonly teaching: boolean;
  readonly promptCap: number;
  readonly gapDays: GapDays;
  readonly guess: boolean;
  readonly activeCards: readonly string[];
}

export type AskedPrompt =
  | { readonly prompt: "area"; readonly area: string }
  | { readonly prompt: "card"; readonly card: string };

type ChosenWhy = Exclude<CardWhy, "owner">;

export interface ChosenCard {
  readonly card: string;
  readonly rule: string;
  readonly meeting: CardMeeting;
  readonly why: ChosenWhy;
  readonly state: CardState | null;
  readonly shipped: number;
}

export interface SelectionInput {
  readonly now: string;
  readonly unit: {
    readonly id: string;
    readonly folder: string;
    readonly depth: Depth;
    readonly matches: readonly CardMatch[];
    readonly asked: AskedPrompt | null;
    readonly chosen: ChosenCard | null;
    readonly chosenSpent: boolean;
    readonly notApplicable: readonly { readonly card: string; readonly rule: string }[];
    readonly opened: readonly string[];
  };
  readonly area: AreaMatch | null;
  readonly cards: readonly Pick<Card, "id" | "wave">[];
  readonly states: ReadonlyMap<string, CardState>;
  readonly shippedNoAnswer: ReadonlyMap<string, number>;
  readonly promptsToday: number;
  readonly demoted: ReadonlySet<string>;
  readonly settings: Teaching;
}

export interface OpenCard {
  readonly match: CardMatch;
  readonly meeting: CardMeeting;
  readonly why: ChosenWhy;
  readonly view: "glance" | "compare" | "closed";
  readonly reason: string;
  readonly noQuestion: string | null;
  readonly guess: boolean;
  readonly asks: boolean;
}

export interface CardLink {
  readonly match: CardMatch;
  readonly note: string | null;
}

export interface Selection {
  readonly area: AreaMatch | null;
  readonly open: OpenCard | null;
  readonly links: readonly CardLink[];
}

type Standing =
  | { readonly kind: "new" | "retired" | "skipped" }
  | { readonly kind: "snoozed"; readonly until: string }
  | { readonly kind: "gap"; readonly lastDay: string }
  | { readonly kind: "due"; readonly dueOn: string; readonly lastUnit: string | null; readonly meeting: CardMeeting };

interface Picked {
  readonly match: CardMatch;
  readonly meeting: CardMeeting;
  readonly why: ChosenWhy;
  readonly state: CardState | null;
  readonly shipped: number;
}

interface Candidate extends Picked {
  readonly tier: 1 | 2 | 3;
  readonly dueOn: string;
}

const SHIPPED_UNITS = 2;

export function causeText({ side, line, reason, label, rule }: CardMatch): string {
  const where = side === "file" ? "file" : `line ${line}`;
  return `Matched ${where}: ${reason} (${label}, rule ${rule}).`;
}

export function chosenCard(
  history: readonly HistoryEvent[],
  own: readonly RecordEvent[],
  gapDays: GapDays,
): ChosenCard | null {
  for (const event of own) {
    if (event.type !== "card_shown" || event.why === "owner") continue;
    const { card, rule, meeting, why, unit, at } = event;
    const before = history.slice(
      0,
      history.findIndex((each) => each.event === event),
    );
    return {
      card,
      rule,
      meeting,
      why,
      state: foldCards(before, gapDays).get(card) ?? null,
      shipped: shippedNoAnswer(before, dayOf(at), unit).get(card) ?? 0,
    };
  }
  return null;
}

export function spentInStudy(own: readonly RecordEvent[], chosen: ChosenCard | null): boolean {
  if (!chosen || chosen.meeting === 1) return false;
  const mine = own.filter((event) => isCardEvent(event) && "card" in event && event.card === chosen.card);
  const opens = (event: RecordEvent) => event.type === "card_shown" && event.view === "full";
  const takenUp = reviewEvents(mine).some(
    (event) =>
      opens(event) ||
      event.type === "prompt_answered" ||
      event.type === "prompt_skipped" ||
      event.type === "card_self_marked",
  );
  if (takenUp) return false;
  const answer = mine.findIndex((event) => event.type === "prompt_answered");
  return (
    mine.some((event) => event.type === "card_self_marked") ||
    (answer < 0 ? mine : mine.slice(0, answer)).some(opens)
  );
}

export function standingOf(state: CardState | undefined, today: string): Standing {
  if (!state) return { kind: "new" };
  const { stage, snoozedUntil, skippedOn, dueOn, lastUnit } = state;
  if (stage === 3) return { kind: "retired" };
  if (snoozedUntil !== null && today < snoozedUntil) return { kind: "snoozed", until: snoozedUntil };
  if (skippedOn === today) return { kind: "skipped" };
  if (dueOn === null) return { kind: "new" };
  if (today < dueOn) return { kind: "gap", lastDay: addDays(dueOn, -1) };
  return { kind: "due", dueOn, lastUnit, meeting: stage === 1 ? 2 : 3 };
}

export function isActive(input: Pick<SelectionInput, "cards" | "settings">, card: string): boolean {
  return input.cards.some((each) => each.id === card && (each.wave === 1 || input.settings.activeCards.includes(card)));
}

function isMarked(input: SelectionInput, { card, rule }: Pick<CardMatch, "card" | "rule">): boolean {
  return input.unit.notApplicable.some((each) => each.card === card && each.rule === rule);
}

function labelRank({ label }: CardMatch): number {
  return MATCH_LABELS.indexOf(label);
}

function byLabelThenOrder(a: CardMatch, b: CardMatch): number {
  return labelRank(a) - labelRank(b) || a.order - b.order;
}

function bestPerCard(
  matches: readonly CardMatch[],
  compare: (a: CardMatch, b: CardMatch) => number,
): CardMatch[] {
  const best = new Map<string, CardMatch>();
  for (const match of matches) {
    const held = best.get(match.card);
    if (!held || compare(match, held) < 0) best.set(match.card, match);
  }
  return [...best.values()];
}

function candidateOf(input: SelectionInput, match: CardMatch, dueCanOpen: boolean): Candidate[] {
  const { id, opened } = input.unit;
  const state = input.states.get(match.card);
  const standing = standingOf(state, dayOf(input.now));
  const shipped = input.shippedNoAnswer.get(match.card) ?? 0;
  const base = { match, state: state ?? null, shipped };
  if (standing.kind === "due") {
    const metHere = standing.lastUnit?.toLowerCase() === id.toLowerCase() || opened.includes(match.card);
    if (metHere || !dueCanOpen) return [];
    return [{ ...base, meeting: standing.meeting, why: "due", tier: 1, dueOn: standing.dueOn }];
  }
  if (standing.kind !== "new") return [];
  const often = shipped >= SHIPPED_UNITS;
  return [{ ...base, meeting: 1, why: often ? "shipped" : "new", tier: often ? 2 : 3, dueOn: "" }];
}

function byPriority(a: Candidate, b: Candidate): number {
  return (
    a.tier - b.tier ||
    a.dueOn.localeCompare(b.dueOn) ||
    (a.tier === 2 ? b.shipped - a.shipped : 0) ||
    byLabelThenOrder(a.match, b.match) ||
    a.match.card.localeCompare(b.match.card)
  );
}

function firstCandidate(input: SelectionInput, dueCanOpen: boolean): Candidate | undefined {
  const allowed = input.unit.matches.filter(
    (match) =>
      match.label !== "Possible" &&
      isActive(input, match.card) &&
      !input.demoted.has(match.rule) &&
      !isMarked(input, match),
  );
  return bestPerCard(allowed, byLabelThenOrder)
    .flatMap((match) => candidateOf(input, match, dueCanOpen))
    .sort(byPriority)[0];
}

function chosenMatch(input: SelectionInput, chosen: ChosenCard): CardMatch | undefined {
  if (isMarked(input, chosen) || !input.cards.some((each) => each.id === chosen.card)) return undefined;
  const otherRule = (match: CardMatch) => (match.rule === chosen.rule ? 0 : 1);
  const [match] = bestPerCard(
    input.unit.matches.filter((each) => each.card === chosen.card),
    (a, b) => otherRule(a) - otherRule(b) || byLabelThenOrder(a, b),
  );
  return match && !isMarked(input, match) ? match : undefined;
}

export function reasonText({
  meeting,
  why,
  state,
  shipped,
}: Pick<Picked, "meeting" | "why" | "state" | "shipped">): string {
  if (why === "shipped") {
    return `New to you: ${shipped} units you closed in the last 30 days had this decision and no answer.`;
  }
  const anchor = state?.anchor;
  if (why === "new" || !anchor) return "New to you: first match in reading order.";
  const { path, pr } = anchor.earlier;
  return `Due: you read this card on ${anchor.on} at ${path} (#${pr}). Meeting ${meeting} of 3.`;
}

function viewOf({ meeting, state }: Picked, folder: string): OpenCard["view"] {
  if (meeting === 1) return "glance";
  return meeting === 2 && state?.anchor?.folder === folder ? "compare" : "closed";
}

function noQuestionText(promptCap: number, area: string | null): string {
  return area === null
    ? `No written question here: today's ${promptCap} are used.`
    : `No written question here: this unit's question is about "${area}".`;
}

function openCard(
  input: SelectionInput,
  picked: Picked,
  slot: { readonly free: boolean; readonly area: string | null; readonly asks: boolean },
): OpenCard {
  const { match, meeting, why } = picked;
  const { guess, promptCap } = input.settings;
  const mayGuess = meeting === 1 && guess;
  return {
    match,
    meeting,
    why,
    view: viewOf(picked, input.unit.folder),
    reason: reasonText(picked),
    noQuestion: mayGuess && !slot.free && promptCap > 0 ? noQuestionText(promptCap, slot.area) : null,
    guess: mayGuess && slot.free,
    asks: slot.asks,
  };
}

function linkNote(input: SelectionInput, { card, rule, label }: CardMatch): string | null {
  if (label === "Possible") return "Possible match only.";
  if (!isActive(input, card)) return 'Not turned on. Add it to "activeCards" in the settings.';
  const standing = standingOf(input.states.get(card), dayOf(input.now));
  if (standing.kind === "retired") return "Three meetings recorded.";
  if (input.demoted.has(rule)) {
    return `Rule ${rule} was marked not applicable in 2 of its last 5 showings in this repository, so it is a link here.`;
  }
  switch (standing.kind) {
    case "snoozed":
      return `Skipped twice in a row. Not offered until ${standing.until}.`;
    case "skipped":
      return "Skipped today.";
    case "gap":
      return `Returns after ${standing.lastDay}.`;
    case "due":
      return "Due. Waits for a unit with a free question.";
    case "new":
      return null;
  }
}

function cardLinks(input: SelectionInput, open: OpenCard | null): CardLink[] {
  const demotedRank = (match: CardMatch) => (input.demoted.has(match.rule) ? 1 : 0);
  const others = input.unit.matches.filter(
    (match) =>
      match.card !== open?.match.card &&
      input.cards.some((each) => each.id === match.card) &&
      !isMarked(input, match),
  );
  const best = new Set(
    bestPerCard(others, (a, b) => demotedRank(a) - demotedRank(b) || byLabelThenOrder(a, b)),
  );
  return others.filter((match) => best.has(match)).map((match) => ({ match, note: linkNote(input, match) }));
}

export function selectForUnit(input: SelectionInput): Selection {
  const { depth, asked, chosen, chosenSpent } = input.unit;
  const { teaching, promptCap } = input.settings;
  if (!teaching || depth === "Skim") return { area: null, open: null, links: [] };
  if (depth === "Standard") return { area: null, open: null, links: cardLinks(input, null) };

  const slotOpen = promptCap > 0 && input.promptsToday < promptCap && asked === null;
  const askedArea = asked?.prompt === "area" ? asked.area : null;
  const area = input.area && (slotOpen || input.area.area === askedArea) ? input.area : null;
  const free = slotOpen && area === null;
  const slot = { free, area: area?.area ?? askedArea };

  let open: OpenCard | null = null;
  if (chosen) {
    const match = chosenSpent ? undefined : chosenMatch(input, chosen);
    const asks = asked?.prompt === "card" && asked.card === chosen.card;
    if (match) open = openCard(input, { ...chosen, match }, { ...slot, asks });
  } else {
    const picked = firstCandidate(input, free || promptCap === 0);
    if (picked) open = openCard(input, picked, { ...slot, asks: picked.meeting !== 1 && free });
  }
  return { area, open, links: cardLinks(input, open) };
}
