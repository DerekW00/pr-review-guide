import type { CardEvent, EarlierRef, RecordEvent } from "./record.js";

export interface HistoryEvent {
  readonly folder: string;
  readonly event: RecordEvent;
}

export type GapDays = readonly [number, number];

export interface CardAnchor {
  readonly folder: string;
  readonly earlier: EarlierRef;
  readonly on: string;
}

export interface CardState {
  readonly card: string;
  readonly stage: 0 | 1 | 2 | 3;
  readonly anchor: CardAnchor | null;
  readonly lastUnit: string | null;
  readonly dueOn: string | null;
  readonly skippedOn: string | null;
  readonly skipsInRow: number;
  readonly snoozedUntil: string | null;
}

const DAY_MS = 86_400_000;
const SKIPS_BEFORE_SNOOZE = 2;
const SNOOZE_DAYS = 14;
const SHOWINGS_READ = 5;
const DEMOTING_MARKS = 2;
const SHIPPED_DAYS = 30;

export function inTimeOrder(history: readonly HistoryEvent[]): HistoryEvent[] {
  return [...history].sort((a, b) => Date.parse(a.event.at) - Date.parse(b.event.at));
}

export function dayOf(at: string): string {
  return at.slice(0, 10);
}

export function addDays(day: string, days: number): string {
  return dayOf(new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString());
}

export function repoOf(unit: string): string {
  return unit.slice(0, unit.lastIndexOf("#")).toLowerCase();
}

function unitKey(unit: string): string {
  return unit.toLowerCase();
}

export type MarkResult = "counted" | "opened_before_answer" | "met_elsewhere" | "not_counted";

type SelfMark = Extract<CardEvent, { type: "card_self_marked" }>;

interface Folded {
  readonly states: ReadonlyMap<string, CardState>;
  readonly marks: ReadonlyMap<RecordEvent, MarkResult>;
}

interface Visit {
  opened: boolean;
  offered: boolean;
  openedBeforeAnswer: boolean | null;
}

function fresh(card: string): CardState {
  return {
    card,
    stage: 0,
    anchor: null,
    lastUnit: null,
    dueOn: null,
    skippedOn: null,
    skipsInRow: 0,
    snoozedUntil: null,
  };
}

function anchored(state: CardState, folder: string, event: CardEvent, gapDays: GapDays): CardState {
  const { at, unit, pr, path, contentHash, occurrence, commit, range } = event;
  const on = dayOf(at);
  const earlier = { unit, pr, path, contentHash, occurrence, commit, range };
  return {
    ...state,
    stage: 1,
    anchor: { folder, earlier, on },
    lastUnit: unit,
    dueOn: addDays(on, gapDays[0]),
  };
}

function openedTooSoon({ opened, offered, openedBeforeAnswer }: Visit): boolean {
  return offered && openedBeforeAnswer !== null ? openedBeforeAnswer : opened;
}

function whyNotCounted(
  { lastUnit }: CardState,
  visit: Visit,
  { card, unit, meeting }: SelfMark,
  counted: readonly SelfMark[],
): Exclude<MarkResult, "counted"> {
  if (openedTooSoon(visit)) return "opened_before_answer";
  if (lastUnit !== null && unitKey(unit) === unitKey(lastUnit)) return "not_counted";
  const metElsewhere = counted.some(
    (mark) => mark.card === card && mark.meeting === meeting && unitKey(mark.unit) !== unitKey(unit),
  );
  return metElsewhere ? "met_elsewhere" : "not_counted";
}

function counts(state: CardState, visit: Visit, event: SelfMark): boolean {
  return (
    event.meeting !== 1 &&
    event.meeting === state.stage + 1 &&
    state.dueOn !== null &&
    dayOf(event.at) >= state.dueOn &&
    state.lastUnit !== null &&
    unitKey(event.unit) !== unitKey(state.lastUnit) &&
    (visit.offered ? visit.openedBeforeAnswer === false : !visit.opened)
  );
}

function marked(state: CardState, event: SelfMark, gapDays: GapDays): CardState {
  const day = dayOf(event.at);
  const lastUnit = event.unit;
  if (!Object.values(event.points).every(Boolean)) {
    return { ...state, stage: 1, lastUnit, dueOn: addDays(day, gapDays[0]) };
  }
  const stage = event.meeting === 2 ? 2 : 3;
  return { ...state, stage, lastUnit, skipsInRow: 0, dueOn: stage === 3 ? null : addDays(day, gapDays[1]) };
}

function skipped(state: CardState, day: string): CardState {
  const skipsInRow = state.skipsInRow + 1;
  if (skipsInRow < SKIPS_BEFORE_SNOOZE) return { ...state, skippedOn: day, skipsInRow };
  return { ...state, skippedOn: day, skipsInRow: 0, snoozedUntil: addDays(day, SNOOZE_DAYS) };
}

function fold(history: readonly HistoryEvent[], gapDays: GapDays): Folded {
  const states = new Map<string, CardState>();
  const marks = new Map<RecordEvent, MarkResult>();
  const visits = new Map<string, Visit>();
  const counted: SelfMark[] = [];
  const visitOf = (unit: string, card: string): Visit => {
    const key = JSON.stringify([unitKey(unit), card]);
    const visit = visits.get(key) ?? { opened: false, offered: false, openedBeforeAnswer: null };
    visits.set(key, visit);
    return visit;
  };
  const stateOf = (card: string) => states.get(card) ?? fresh(card);

  for (const { folder, event } of history) {
    switch (event.type) {
      case "card_shown": {
        if (event.view !== "full") break;
        visitOf(event.unit, event.card).opened = true;
        const state = stateOf(event.card);
        if (state.stage === 0) states.set(event.card, anchored(state, folder, event, gapDays));
        break;
      }
      case "prompt_offered":
        if (event.prompt === "card") visitOf(event.unit, event.card).offered = true;
        break;
      case "prompt_answered": {
        if (event.prompt !== "card") break;
        const visit = visitOf(event.unit, event.card);
        visit.openedBeforeAnswer ??= visit.opened;
        const state = states.get(event.card);
        if (state) states.set(event.card, { ...state, skipsInRow: 0 });
        break;
      }
      case "prompt_skipped":
        if (event.prompt === "card") states.set(event.card, skipped(stateOf(event.card), dayOf(event.at)));
        break;
      case "card_self_marked": {
        const state = stateOf(event.card);
        const visit = visitOf(event.unit, event.card);
        if (counts(state, visit, event)) {
          states.set(event.card, marked(state, event, gapDays));
          marks.set(event, "counted");
          counted.push(event);
        } else {
          marks.set(event, whyNotCounted(state, visit, event, counted));
        }
        break;
      }
    }
  }
  return { states, marks };
}

export function foldCards(history: readonly HistoryEvent[], gapDays: GapDays): ReadonlyMap<string, CardState> {
  return fold(history, gapDays).states;
}

export function markResults(
  history: readonly HistoryEvent[],
  gapDays: GapDays,
): ReadonlyMap<RecordEvent, MarkResult> {
  return fold(history, gapDays).marks;
}

export function demotedRules(history: readonly HistoryEvent[], repo: string): ReadonlySet<string> {
  const showings = new Map<string, { rule: string; notApplicable: boolean }>();
  const marks = new Set<string>();
  for (const { event } of history) {
    if (event.type !== "card_shown" && event.type !== "card_not_applicable") continue;
    if (repoOf(event.unit) !== repo.toLowerCase()) continue;
    const key = JSON.stringify([unitKey(event.unit), event.rule]);
    if (event.type === "card_not_applicable") marks.add(key);
    else if (!showings.has(key)) showings.set(key, { rule: event.rule, notApplicable: false });
  }
  for (const [key, showing] of showings) showing.notApplicable = marks.has(key);

  const byRule = new Map<string, boolean[]>();
  for (const { rule, notApplicable } of showings.values()) {
    byRule.set(rule, [...(byRule.get(rule) ?? []), notApplicable]);
  }
  return new Set(
    [...byRule]
      .filter(([, all]) => all.slice(-SHOWINGS_READ).filter(Boolean).length >= DEMOTING_MARKS)
      .map(([rule]) => rule),
  );
}

export function shippedNoAnswer(
  history: readonly HistoryEvent[],
  today: string,
  unit: string,
): ReadonlyMap<string, number> {
  const since = addDays(today, -SHIPPED_DAYS);
  const closed = new Set<string>();
  const answered = new Set<string>();
  const matched = new Map<string, { card: string; unit: string }>();
  for (const { event } of history) {
    const key = unitKey(event.unit);
    if (event.type === "unit_closed" && dayOf(event.at) >= since) closed.add(key);
    if (event.type === "card_matched") matched.set(JSON.stringify([key, event.card]), { card: event.card, unit: key });
    if (event.type === "prompt_answered" && event.prompt === "card") {
      answered.add(JSON.stringify([key, event.card]));
    }
  }

  const found = new Map<string, number>();
  for (const [key, match] of matched) {
    if (match.unit === unitKey(unit) || !closed.has(match.unit) || answered.has(key)) continue;
    found.set(match.card, (found.get(match.card) ?? 0) + 1);
  }
  return found;
}

export function promptsOn(history: readonly HistoryEvent[], today: string): number {
  const units = history.flatMap(({ event }) =>
    event.type === "prompt_offered" && event.session === undefined && dayOf(event.at) === today
      ? [unitKey(event.unit)]
      : [],
  );
  return new Set(units).size;
}

export function areasAsked(history: readonly HistoryEvent[], repo: string): ReadonlySet<string> {
  return new Set(
    history.flatMap(({ event }) =>
      event.type === "prompt_offered" && event.prompt === "area" && repoOf(event.unit) === repo.toLowerCase()
        ? [event.area]
        : [],
    ),
  );
}
