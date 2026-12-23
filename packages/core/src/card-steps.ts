import type { CardAction } from "./card-actions.js";
import type { Card } from "./card-file.js";
import type { CardMatch, Placed } from "./card-match.js";
import { causeText, type OpenCard, type Selection } from "./card-select.js";
import { addDays, dayOf, type CardState, type MarkResult } from "./card-state.js";
import type {
  AreaQuestionView,
  CardMatchView,
  CardsView,
  CardText,
  EarlierView,
  OpenCardView,
} from "./card-views.js";
import {
  isCardEvent,
  type CardEvent,
  type CardMeeting,
  type CardShownView,
  type EarlierMissing,
  type EarlierRef,
  type PartKey,
  type RecordEvent,
} from "./record.js";
import { MATCH_LABELS } from "./types.js";

export type EarlierHunk =
  | { readonly state: "shown"; readonly earlier: EarlierRef; readonly text: string }
  | { readonly state: "missing"; readonly reason: EarlierMissing }
  | { readonly state: "unread" };

export interface CardSituation {
  readonly unit: string;
  readonly own: readonly RecordEvent[];
  readonly cards: ReadonlyMap<string, Card>;
  readonly matches: readonly CardMatch[];
  readonly selection: Selection;
  readonly states: ReadonlyMap<string, CardState>;
  readonly marks: ReadonlyMap<RecordEvent, MarkResult>;
  readonly earlier: EarlierHunk | null;
}

type Step = { ok: true; events: RecordEvent[] } | { ok: false };

type Action<Name extends CardAction["action"]> = Extract<CardAction, { action: Name }>;

type EventOfCard = Extract<CardEvent, { card: string }>;

const REFUSED = { ok: false } as const;

function taken(...events: RecordEvent[]): Step {
  return { ok: true, events };
}

function partText({ pr, path, contentHash, occurrence }: PartKey): string {
  return JSON.stringify([pr, path, contentHash, occurrence]);
}

function onPart({ unit }: CardSituation, { part, commit, range }: Placed, at: string) {
  return { at, unit, commit, ...part, range };
}

function eventsOfCard({ own }: CardSituation, card: string): EventOfCard[] {
  return own.filter(isCardEvent).filter((event): event is EventOfCard => "card" in event && event.card === card);
}

function eventsOfArea({ own }: CardSituation, area: string) {
  return own.filter(isCardEvent).filter((event) => "area" in event && event.area === area);
}

function has(events: readonly CardEvent[], type: CardEvent["type"]): boolean {
  return events.some((event) => event.type === type);
}

function openedFull(events: readonly CardEvent[]): boolean {
  return events.some((event) => event.type === "card_shown" && event.view === "full");
}

function openFor({ selection }: CardSituation, card: string): OpenCard | null {
  return selection.open?.match.card === card ? selection.open : null;
}

function shownMatch(situation: CardSituation, card: string): CardMatch | undefined {
  return (
    openFor(situation, card)?.match ?? situation.selection.links.find((link) => link.match.card === card)?.match
  );
}

export function nextMeeting(state: CardState | undefined): CardMeeting {
  if (!state || state.stage === 0) return 1;
  return state.stage === 1 ? 2 : 3;
}

function shownEvent(
  situation: CardSituation,
  card: Card,
  match: CardMatch,
  view: CardShownView,
  at: string,
): RecordEvent {
  const open = openFor(situation, card.id);
  return {
    ...onPart(situation, match, at),
    type: "card_shown",
    card: card.id,
    cardVersion: card.version,
    rule: match.rule,
    label: match.label,
    meeting: open?.meeting ?? nextMeeting(situation.states.get(card.id)),
    view,
    why: open?.why ?? "owner",
  };
}

function mayGuess(situation: CardSituation, open: OpenCard): boolean {
  const mine = eventsOfCard(situation, open.match.card);
  return open.guess && !has(mine, "card_guessed") && !openedFull(mine);
}

function isUnread(situation: CardSituation, open: OpenCard): boolean {
  return open.meeting === 2 && situation.earlier?.state === "unread";
}

export function matchedEvents(situation: CardSituation, at: string): RecordEvent[] {
  const partAndCard = (card: string, part: PartKey) => JSON.stringify([card, partText(part)]);
  const seen = new Set(
    situation.own.flatMap((event) => (event.type === "card_matched" ? [partAndCard(event.card, event)] : [])),
  );
  const ordered = [...situation.matches].sort(
    (a, b) => MATCH_LABELS.indexOf(a.label) - MATCH_LABELS.indexOf(b.label),
  );
  return ordered.flatMap((match): RecordEvent[] => {
    const { card, rule, label, part } = match;
    const key = partAndCard(card, part);
    if (label === "Possible" || !situation.cards.has(card) || seen.has(key)) return [];
    seen.add(key);
    return [{ ...onPart(situation, match, at), type: "card_matched", card, rule, label }];
  });
}

export function offerEvents(situation: CardSituation, shown: readonly PartKey[], at: string): RecordEvent[] {
  const { own, selection, earlier } = situation;
  const { area, open } = selection;
  const parts = new Set(shown.map(partText));
  const offers = own.filter((event) => event.type === "prompt_offered");
  const events: RecordEvent[] = [];

  if (area && parts.has(partText(area.part)) && !offers.some((event) => event.prompt === "area")) {
    events.push({ ...onPart(situation, area, at), type: "prompt_offered", prompt: "area", area: area.area });
  }
  if (!open || !parts.has(partText(open.match.part)) || isUnread(situation, open)) return events;
  const card = situation.cards.get(open.match.card);
  if (!card) return events;

  const shownBefore = eventsOfCard(situation, card.id).some(
    (event) => event.type === "card_shown" && event.why !== "owner",
  );
  if (!shownBefore) {
    const view = open.meeting === 2 && earlier?.state === "missing" ? "closed" : open.view;
    events.push(shownEvent(situation, card, open.match, view, at));
  }
  if (open.asks && offers.length === 0) {
    const asked = { prompt: "card", card: card.id, meeting: open.meeting } as const;
    events.push({ ...onPart(situation, open.match, at), type: "prompt_offered", ...asked });
  }
  return events;
}

function openStep(situation: CardSituation, { card: id }: Action<"open_card">, at: string): Step {
  if (openedFull(eventsOfCard(situation, id))) return taken();
  const card = situation.cards.get(id);
  const match = shownMatch(situation, id);
  return card && match ? taken(shownEvent(situation, card, match, "full", at)) : REFUSED;
}

function guessStep(situation: CardSituation, { card: id, words }: Action<"guess">, at: string): Step {
  const card = situation.cards.get(id);
  const open = openFor(situation, id);
  if (!card || !open || !mayGuess(situation, open)) return REFUSED;
  return taken(
    { ...onPart(situation, open.match, at), type: "card_guessed", card: id, words },
    shownEvent(situation, card, open.match, "full", at),
  );
}

function areaStep(situation: CardSituation, action: Action<"answer_area" | "skip_area">, at: string): Step {
  const { area } = situation.selection;
  if (area?.area !== action.area) return REFUSED;
  const mine = eventsOfArea(situation, action.area);
  if (!has(mine, "prompt_offered") || has(mine, "prompt_answered") || has(mine, "prompt_skipped")) return REFUSED;

  const base = { ...onPart(situation, area, at), prompt: "area", area: action.area } as const;
  if (action.action === "skip_area") return taken({ ...base, type: "prompt_skipped" });
  return taken({ ...base, type: "prompt_answered", words: action.words, earlier: null, earlierMissing: null });
}

function earlierFields({ earlier }: CardSituation, meeting: CardMeeting) {
  const compared = meeting === 2 ? earlier : null;
  return {
    earlier: compared?.state === "shown" ? compared.earlier : null,
    earlierMissing: compared?.state === "missing" ? compared.reason : null,
  };
}

function cardPromptStep(situation: CardSituation, action: Action<"answer_card" | "skip_card">, at: string): Step {
  const open = openFor(situation, action.card);
  if (!open) return REFUSED;
  const mine = eventsOfCard(situation, action.card);
  if (has(mine, "prompt_answered") || has(mine, "prompt_skipped") || has(mine, "card_self_marked")) return REFUSED;

  const { meeting } = open;
  const offered = has(mine, "prompt_offered");
  const base = { ...onPart(situation, open.match, at), prompt: "card", card: action.card, meeting } as const;

  if (action.action === "skip_card") {
    const unasked = meeting !== 1 && !open.asks && has(mine, "card_shown");
    return offered || unasked ? taken({ ...base, type: "prompt_skipped" }) : REFUSED;
  }
  if (!offered || isUnread(situation, open)) return REFUSED;
  return taken({ ...base, type: "prompt_answered", words: action.words, ...earlierFields(situation, meeting) });
}

function markStep(situation: CardSituation, { card: id, ticked }: Action<"self_mark">, at: string): Step {
  const card = situation.cards.get(id);
  const open = openFor(situation, id);
  if (!card || !open || open.meeting === 1 || isUnread(situation, open)) return REFUSED;
  const mine = eventsOfCard(situation, id);
  if (has(mine, "card_self_marked") || has(mine, "prompt_skipped")) return REFUSED;
  if (!has(mine, open.asks ? "prompt_answered" : "card_shown")) return REFUSED;
  if (!ticked.every((each) => card.points.some((point) => point.id === each))) return REFUSED;

  const points = Object.fromEntries(card.points.map((point) => [point.id, ticked.includes(point.id)]));
  const marked: RecordEvent = {
    ...onPart(situation, open.match, at),
    type: "card_self_marked",
    card: id,
    cardVersion: card.version,
    meeting: open.meeting,
    points,
  };
  if (Object.values(points).every(Boolean) || openedFull(mine)) return taken(marked);
  return taken(marked, shownEvent(situation, card, open.match, "full", at));
}

function notApplicableStep(situation: CardSituation, { card }: Action<"card_not_applicable">, at: string): Step {
  const match = shownMatch(situation, card);
  if (!match || !situation.cards.has(card)) return REFUSED;
  return taken({ ...onPart(situation, match, at), type: "card_not_applicable", card, rule: match.rule });
}

export function stepEvents(situation: CardSituation, action: CardAction, at: string): Step {
  switch (action.action) {
    case "open_card":
      return openStep(situation, action, at);
    case "guess":
      return guessStep(situation, action, at);
    case "answer_area":
    case "skip_area":
      return areaStep(situation, action, at);
    case "answer_card":
    case "skip_card":
      return cardPromptStep(situation, action, at);
    case "self_mark":
      return markStep(situation, action, at);
    case "card_not_applicable":
      return notApplicableStep(situation, action, at);
  }
}

function matchView(card: Card, match: CardMatch): CardMatchView {
  const { part, side, line, text } = match;
  const { id, title, glance, status } = card;
  return {
    card: id,
    title,
    glance,
    draft: status === "draft",
    cause: causeText(match),
    path: part.path,
    side,
    line,
    text,
  };
}

function fullText(card: Card, mine: readonly CardEvent[]): CardText | null {
  if (!openedFull(mine)) return null;
  const { problem, notWhen, check, apply, points, sources } = card;
  return { problem, notWhen, check, apply, points, sources };
}

function answeredWords(events: readonly CardEvent[]): string | null {
  return events.find((event) => event.type === "prompt_answered")?.words ?? null;
}

function savedWords(mine: readonly CardEvent[], meeting: CardMeeting): string | null {
  if (meeting !== 1) return answeredWords(mine);
  return mine.find((event) => event.type === "card_guessed")?.words ?? null;
}

function areaView(situation: CardSituation): AreaQuestionView | null {
  const { area } = situation.selection;
  if (!area) return null;
  const mine = eventsOfArea(situation, area.area);
  const state = has(mine, "prompt_skipped") ? "skipped" : has(mine, "prompt_answered") ? "answered" : "open";
  return { area: area.area, part: area.part, state, words: answeredWords(mine) };
}

function earlierView({ earlier }: CardSituation, meeting: CardMeeting): EarlierView | null {
  if (meeting !== 2 || !earlier) return null;
  if (earlier.state !== "shown") return earlier;
  const { path, pr, commit } = earlier.earlier;
  return { state: "shown", path, pr, commit, text: earlier.text };
}

function cardStateIn(mine: readonly CardEvent[]): OpenCardView["state"] {
  if (has(mine, "card_self_marked")) return "marked";
  if (has(mine, "prompt_skipped")) return "skipped";
  return has(mine, "prompt_answered") ? "answered" : "open";
}

function outcomeText(
  mine: readonly CardEvent[],
  state: CardState | undefined,
  marks: CardSituation["marks"],
): string | null {
  const skip = mine.find((event) => event.type === "prompt_skipped");
  const until = state?.snoozedUntil ?? null;
  if (skip) {
    return until !== null && state?.skipsInRow === 0 && dayOf(skip.at) < until
      ? `Skip recorded. Skipped twice in a row, so it is not offered until ${until}.`
      : "Skip recorded.";
  }
  const mark = mine.find((event) => event.type === "card_self_marked");
  if (!mark) return null;
  const result = marks.get(mark);
  if (result === "opened_before_answer") {
    return "Recorded. The card was opened before the answer, so its next meeting stays the same.";
  }
  if (result === "met_elsewhere") {
    return "This mark did not count: the card already had this meeting in another unit.";
  }
  if (result !== "counted") {
    return "Recorded. This meeting did not count, so the card's next meeting stays the same.";
  }
  const dueOn = state?.dueOn ?? null;
  if (dueOn === null) return "Three meetings recorded.";
  const lastDay = addDays(dueOn, -1);
  return Object.values(mark.points).every(Boolean)
    ? `Meeting ${mark.meeting} of 3 recorded. Returns after ${lastDay}.`
    : `A point is missing, so the card is open. Returns after ${lastDay}.`;
}

function openView(situation: CardSituation): OpenCardView | null {
  const { open } = situation.selection;
  const card = open && situation.cards.get(open.match.card);
  if (!open || !card) return null;
  const { match, meeting, reason, noQuestion, asks } = open;
  const mine = eventsOfCard(situation, card.id);
  const earlier = earlierView(situation, meeting);
  const comparing = earlier?.state === "shown";
  const pointsOpen = meeting !== 1 && !isUnread(situation, open) && (!asks || has(mine, "prompt_answered"));

  return {
    ...matchView(card, match),
    glance: meeting === 3 ? "" : card.glance,
    part: match.part,
    meeting,
    reason,
    noQuestion,
    guess: mayGuess(situation, open),
    view: meeting === 2 && earlier?.state === "missing" ? "closed" : open.view,
    question: meeting === 1 ? card.title : comparing ? "What do these two changes share?" : card.apply,
    asks,
    state: cardStateIn(mine),
    words: savedWords(mine, meeting),
    points: pointsOpen ? card.points : null,
    earlier,
    full: fullText(card, mine),
    outcome: outcomeText(mine, situation.states.get(card.id), situation.marks),
  };
}

export function cardsView(situation: CardSituation): CardsView {
  const links = situation.selection.links.flatMap(({ match, note }) => {
    const card = situation.cards.get(match.card);
    if (!card) return [];
    return [{ ...matchView(card, match), note, full: fullText(card, eventsOfCard(situation, card.id)) }];
  });
  return { area: areaView(situation), open: openView(situation), links };
}
