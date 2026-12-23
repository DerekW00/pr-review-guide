import type { AreaMatch, CardMatch } from "./card-match.js";
import type { HistoryEvent } from "./card-state.js";
import { part } from "./record.fixtures.js";
import { PartKey, RecordEvent } from "./record.js";
import type { Depth } from "./types.js";

export const CARD = "errors-swallowed-failure";
export const RULE = "errors-catch-added";

export interface Where {
  readonly at: string;
  readonly unit?: string;
  readonly folder?: string;
  readonly pr?: number;
}

export function localTime(day: string, time = "10:00:00"): string {
  return `${day}T${time}+01:00`;
}

function recorded(type: string, where: Where, extra: object): HistoryEvent {
  const { at, unit = "octo/widgets#7", folder = "/records/widgets", pr = 7 } = where;
  const event = RecordEvent.parse({ ...part, commit: `commit-${pr}`, type, at, unit, pr, ...extra });
  return { folder, event };
}

export function shownCard(
  where: Where,
  view = "full",
  rule = RULE,
  card = CARD,
  extra: { meeting?: number; why?: string } = {},
): HistoryEvent {
  return recorded("card_shown", where, {
    card,
    cardVersion: 1,
    rule,
    label: "Likely",
    meeting: 1,
    view,
    why: "new",
    ...extra,
  });
}

export function matchedCard(where: Where, card = CARD): HistoryEvent {
  return recorded("card_matched", where, { card, rule: RULE, label: "Likely" });
}

export function guessedCard(where: Where, card = CARD): HistoryEvent {
  return recorded("card_guessed", where, { card, words: "the error is lost" });
}

export function offeredCard(where: Where, meeting = 2, card = CARD): HistoryEvent {
  return recorded("prompt_offered", where, { prompt: "card", card, meeting });
}

export function answeredCard(where: Where, meeting = 2, card = CARD): HistoryEvent {
  return recorded("prompt_answered", where, {
    prompt: "card",
    card,
    meeting,
    words: "both drop the error",
    earlier: null,
    earlierMissing: null,
  });
}

export function skippedCard(where: Where, meeting = 2, card = CARD): HistoryEvent {
  return recorded("prompt_skipped", where, { prompt: "card", card, meeting });
}

export function offeredArea(where: Where, area = "auth"): HistoryEvent {
  return recorded("prompt_offered", where, { prompt: "area", area });
}

export function answeredArea(where: Where, area = "auth"): HistoryEvent {
  return recorded("prompt_answered", where, {
    prompt: "area",
    area,
    words: "it checks the caller",
    earlier: null,
    earlierMissing: null,
  });
}

export function skippedArea(where: Where, area = "auth"): HistoryEvent {
  return recorded("prompt_skipped", where, { prompt: "area", area });
}

export function markedCard(
  where: Where,
  meeting = 2,
  points: Readonly<Record<string, boolean>> = { a: true, b: true },
  card = CARD,
): HistoryEvent {
  return recorded("card_self_marked", where, { card, cardVersion: 1, meeting, points });
}

export function notApplicableCard(where: Where, rule = RULE, card = CARD): HistoryEvent {
  return recorded("card_not_applicable", where, { card, rule });
}

export function closedUnit(where: Where): HistoryEvent {
  const { at, unit = "octo/widgets#7", folder = "/records/widgets", pr = 7 } = where;
  const event = RecordEvent.parse({
    type: "unit_closed",
    at,
    unit,
    commit: `commit-${pr}`,
    endState: "not_read_closely",
    prs: [pr],
    parts: [],
  });
  return { folder, event };
}

const { range, ...ids } = part;

function placed(pr: number, order: number) {
  return { part: { ...PartKey.parse(ids), pr }, range, commit: `commit-${pr}`, stopId: `stop-${order}`, order };
}

export function cardMatch(overrides: Partial<CardMatch> = {}): CardMatch {
  return {
    ...placed(7, 0),
    card: CARD,
    rule: RULE,
    label: "Likely",
    reason: "A catch block was added",
    side: "new",
    line: 12,
    text: "} catch {",
    ...overrides,
  };
}

export function areaMatch(area = "auth", pr = 7): AreaMatch {
  return { ...placed(pr, 0), area };
}

export const RETRY = "retry-which-errors";
export const IDEMPOTENCY = "idempotency-repeat-is-safe";
export const TIMEOUT = "timeout-on-outbound-call";
export const MIGRATION = "migration-old-code-still-runs";
export const AUTHZ = "authz-which-rows";

const RULES: Readonly<Record<string, string>> = {
  [CARD]: RULE,
  [RETRY]: "retry-setting",
  [IDEMPOTENCY]: "idem-key",
  [TIMEOUT]: "timeout-setting",
  [MIGRATION]: "migration-breaking-sql",
  [AUTHZ]: "authz-query-in-handler",
};

export const WAVE_ONE = Object.keys(RULES).map((id) => ({ id, wave: 1 as const }));

export interface DayUnit {
  readonly id: string;
  readonly folder: string;
  readonly at: string;
  readonly depth: Depth;
  readonly matches: readonly CardMatch[];
  readonly area: AreaMatch | null;
  readonly events: readonly HistoryEvent[];
}

function dayUnit(
  pr: number,
  at: string,
  depth: Depth,
  cards: readonly string[],
  area: string | null,
  events: (where: Where) => readonly HistoryEvent[],
): DayUnit {
  const where = { at, unit: `octo/widgets#${pr}`, pr };
  const matches = cards.map((card, order) =>
    cardMatch({ ...placed(pr, order), card, rule: RULES[card] ?? "" }),
  );
  return {
    id: where.unit,
    folder: "/records/widgets",
    at,
    depth,
    matches,
    area: area === null ? null : areaMatch(area, pr),
    events: [...cards.map((card) => matchedCard(where, card)), ...events(where), closedUnit(where)],
  };
}

function shown(where: Where, card: string, view: string, meeting = 1, why = "new"): HistoryEvent {
  return shownCard(where, view, RULES[card], card, { meeting, why });
}

function compared(where: Where, card: string, meeting: number, view: string, ticked: boolean): HistoryEvent[] {
  return [
    offeredCard(where, meeting, card),
    shown(where, card, view, meeting, "due"),
    answeredCard(where, meeting, card),
    markedCard(where, meeting, { a: true, b: true, c: ticked }, card),
  ];
}

export const BEFORE_MONDAY: readonly HistoryEvent[] = [101, 102, 103].flatMap((pr) => {
  const where = { at: localTime("2026-12-07"), unit: `octo/widgets#${pr}`, pr };
  const asked = pr === 101 ? [offeredArea(where, "stored-data")] : [];
  return [matchedCard(where), ...asked, closedUnit(where)];
});

export const MONDAY: readonly DayUnit[] = [
  dayUnit(1, localTime("2026-12-21", "09:00:00"), "Critical", [CARD, AUTHZ], "auth", (where) => [
    offeredArea(where),
    shown(where, CARD, "glance", 1, "shipped"),
    answeredArea(where),
    shown(where, CARD, "full", 1, "shipped"),
  ]),
  dayUnit(2, localTime("2026-12-21", "11:00:00"), "Deep", [MIGRATION], "stored-data", (where) => [
    shown(where, MIGRATION, "glance"),
    guessedCard(where, MIGRATION),
    shown(where, MIGRATION, "full"),
  ]),
  dayUnit(3, localTime("2026-12-21", "13:00:00"), "Standard", [RETRY], null, () => []),
  dayUnit(4, localTime("2026-12-21", "15:00:00"), "Skim", [TIMEOUT], null, () => []),
];

export const TUESDAY: readonly DayUnit[] = [
  dayUnit(5, localTime("2026-12-22", "09:00:00"), "Critical", [IDEMPOTENCY], "money", (where) => [
    offeredArea(where, "money"),
    shown(where, IDEMPOTENCY, "glance"),
    answeredArea(where, "money"),
    shown(where, IDEMPOTENCY, "full"),
  ]),
  dayUnit(6, localTime("2026-12-22", "11:00:00"), "Deep", [CARD, TIMEOUT], null, (where) => [
    shown(where, TIMEOUT, "glance"),
    guessedCard(where, TIMEOUT),
    shown(where, TIMEOUT, "full"),
  ]),
];

export const THURSDAY: readonly DayUnit[] = [
  dayUnit(7, localTime("2026-12-24", "09:00:00"), "Deep", [CARD], null, (where) => [
    ...compared(where, CARD, 2, "compare", false),
    shown(where, CARD, "full", 2, "due"),
  ]),
  dayUnit(8, localTime("2026-12-24", "11:00:00"), "Deep", [MIGRATION], null, (where) =>
    compared(where, MIGRATION, 2, "compare", true),
  ),
  dayUnit(9, localTime("2026-12-24", "13:00:00"), "Critical", [AUTHZ], "auth", (where) => [
    shown(where, AUTHZ, "glance"),
    notApplicableCard(where, RULES[AUTHZ], AUTHZ),
  ]),
];

export const FRIDAY: readonly DayUnit[] = [
  dayUnit(10, localTime("2027-01-01", "09:00:00"), "Deep", [MIGRATION], null, (where) =>
    compared(where, MIGRATION, 3, "closed", true),
  ),
  dayUnit(11, localTime("2027-01-01", "11:00:00"), "Deep", [IDEMPOTENCY, CARD], null, (where) => [
    offeredCard(where, 2, IDEMPOTENCY),
    shown(where, IDEMPOTENCY, "compare", 2, "due"),
    skippedCard(where, 2, IDEMPOTENCY),
  ]),
];
