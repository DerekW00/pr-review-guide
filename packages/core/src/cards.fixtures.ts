import type { HistoryEvent } from "./card-state.js";
import { part } from "./record.fixtures.js";
import { RecordEvent } from "./record.js";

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

export function shownCard(where: Where, view = "full", rule = RULE, card = CARD): HistoryEvent {
  return recorded("card_shown", where, {
    card,
    cardVersion: 1,
    rule,
    label: "Likely",
    meeting: 1,
    view,
    why: "new",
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

export function markedCard(where: Where, meeting = 2, points = { a: true, b: true }, card = CARD): HistoryEvent {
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
