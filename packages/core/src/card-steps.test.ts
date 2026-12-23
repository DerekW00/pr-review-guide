import { describe, expect, it } from "vitest";
import { CardAction } from "./card-actions.js";
import type { Card } from "./card-file.js";
import type { AreaMatch, CardMatch } from "./card-match.js";
import { chosenCard, selectForUnit, type Teaching } from "./card-select.js";
import { demotedRules, foldCards, markResults, promptsOn, shippedNoAnswer, type HistoryEvent } from "./card-state.js";
import { cardsView, matchedEvents, offerEvents, stepEvents, type CardSituation, type EarlierHunk } from "./card-steps.js";
import * as fixtures from "./cards.fixtures.js";
import { RecordEvent, type EarlierRef } from "./record.js";
import type { Depth } from "./types.js";

const { areaMatch, CARD, cardMatch, localTime, RETRY, RULE } = fixtures;

const MATCHED_LINE = "} catch { // matched-line-text";
const EARLIER_TEXT = "-const earlier = 1;\n+earlier-hunk-text();";
const GUESS = "guess-words-of-the-owner";
const ANSWER = "answer-words-of-the-owner";

const settings: Teaching = { teaching: true, promptCap: 2, gapDays: [3, 7], guess: true, activeCards: [] };

function card(id: string, overrides: Partial<Card> = {}): Card {
  return {
    id,
    title: `title of ${id}`,
    glance: `glance of ${id}`,
    version: 3,
    status: "draft",
    wave: 1,
    license: "CC-BY-4.0",
    apply: `apply of ${id}`,
    points: [
      { id: "a", text: "point a text" },
      { id: "b", text: "point b text" },
    ],
    sources: [{ title: "source", url: "https://example.com/source" }],
    problem: [{ kind: "paragraph", content: [{ kind: "text", text: "problem text" }] }],
    notWhen: [{ kind: "paragraph", content: [{ kind: "text", text: "not when text" }] }],
    check: [{ kind: "paragraph", content: [{ kind: "text", text: "check text" }] }],
    ...overrides,
  };
}

const CARDS = new Map([card(CARD), card(RETRY, { status: "approved" })].map((each) => [each.id, each]));

const catchMatch = (pr: number, overrides: Partial<CardMatch> = {}) => {
  const match = cardMatch({ text: MATCHED_LINE, commit: `commit-${pr}`, ...overrides });
  return { ...match, part: { ...match.part, pr } };
};

const retryMatch = (pr: number, overrides: Partial<CardMatch> = {}) =>
  catchMatch(pr, { card: RETRY, rule: "retry-setting", order: 1, label: "Possible", ...overrides });

interface VisitOptions {
  pr: number;
  day: string;
  depth?: Depth;
  matches?: readonly CardMatch[];
  area?: AreaMatch | null;
  settings?: Partial<Teaching>;
  earlier?: "shown" | EarlierHunk;
}

function anchorOf(history: readonly HistoryEvent[]): EarlierRef {
  const anchor = foldCards(history, settings.gapDays).get(CARD)?.anchor;
  if (!anchor) throw new Error("no anchor");
  return anchor.earlier;
}

function visit(history: HistoryEvent[], options: VisitOptions) {
  const { pr, day, depth = "Deep", area = null, matches = [catchMatch(pr)] } = options;
  const unit = `octo/widgets#${pr}`;
  const teaching = { ...settings, ...options.settings };
  const at = localTime(day);

  const situation = (): CardSituation => {
    const own = history.map(({ event }) => event).filter((event) => event.unit === unit);
    const offered = own.find((event) => event.type === "prompt_offered");
    const states = foldCards(history, teaching.gapDays);
    const selection = selectForUnit({
      now: at,
      unit: {
        id: unit,
        folder: "/records/widgets",
        depth,
        matches,
        asked: offered ?? null,
        chosen: chosenCard(history, own, teaching.gapDays),
        chosenSpent: false,
        notApplicable: own.filter((event) => event.type === "card_not_applicable"),
        opened: own.flatMap((event) => (event.type === "card_shown" && event.view === "full" ? [event.card] : [])),
      },
      area,
      cards: [...CARDS.values()],
      states,
      shippedNoAnswer: shippedNoAnswer(history, day, unit),
      promptsToday: promptsOn(history, day),
      demoted: demotedRules(history, "octo/widgets"),
      settings: teaching,
    });
    const earlier: EarlierHunk | null =
      selection.open?.meeting !== 2
        ? null
        : options.earlier === undefined || options.earlier === "shown"
          ? { state: "shown", earlier: anchorOf(history), text: EARLIER_TEXT }
          : options.earlier;
    const marks = markResults(history, teaching.gapDays);
    return { unit, own, cards: CARDS, matches, selection, states, marks, earlier };
  };

  const record = (events: readonly RecordEvent[]) => {
    for (const event of events) history.push({ folder: "/records/widgets", event: RecordEvent.parse(event) });
    return events;
  };

  return {
    situation,
    view: () => cardsView(situation()),
    show: () => record(offerEvents(situation(), [...matches, ...(area ? [area] : [])].map(({ part }) => part), at)),
    send: (action: CardAction) => {
      const step = stepEvents(situation(), action, at);
      if (step.ok) record(step.events);
      return step;
    },
  };
}

const stageOf = (history: readonly HistoryEvent[]) => foldCards(history, settings.gapDays).get(CARD)?.stage;

const open = { action: "open_card", card: CARD } satisfies CardAction;
const guess = { action: "guess", card: CARD, words: GUESS } satisfies CardAction;
const answer = { action: "answer_card", card: CARD, words: ANSWER } satisfies CardAction;
const skip = { action: "skip_card", card: CARD } satisfies CardAction;
const markAll = { action: "self_mark", card: CARD, ticked: ["b", "a"] } satisfies CardAction;
const markOne = { action: "self_mark", card: CARD, ticked: ["a"] } satisfies CardAction;
const notHere = { action: "card_not_applicable", card: CARD } satisfies CardAction;
const answerArea = { action: "answer_area", area: "auth", words: ANSWER } satisfies CardAction;
const skipArea = { action: "skip_area", area: "auth" } satisfies CardAction;

const REFUSED = { ok: false };
const AGAIN = { ok: true, events: [] };

function met() {
  const history: HistoryEvent[] = [];
  const first = visit(history, { pr: 1, day: "2026-12-01" });
  first.show();
  first.send(open);
  return history;
}

function metTwice() {
  const history = met();
  const second = visit(history, { pr: 2, day: "2026-12-05" });
  second.show();
  second.send(answer);
  second.send(markAll);
  return history;
}

const PART = {
  path: "src/retry.ts",
  contentHash: "0123456789abcdef",
  occurrence: 0,
  range: { start: 10, count: 4 },
};

const on = (pr: number, day: string) => ({
  at: localTime(day),
  unit: `octo/widgets#${pr}`,
  commit: `commit-${pr}`,
  pr,
  ...PART,
});

const shownEvent = (pr: number, day: string, view: string, meeting: number, why: string) => ({
  ...on(pr, day),
  type: "card_shown",
  card: CARD,
  cardVersion: 3,
  rule: RULE,
  label: "Likely",
  meeting,
  view,
  why,
});

describe("CardAction", () => {
  it("takes each action and no other field", () => {
    const actions = [open, guess, answer, skip, markAll, notHere, answerArea, skipArea];
    for (const action of actions) {
      expect(CardAction.parse(action)).toEqual(action);
      expect(CardAction.safeParse({ ...action, extra: 1 }).success).toBe(false);
    }
  });

  it("refuses a guess of two lines and an empty answer", () => {
    expect(CardAction.safeParse({ ...guess, words: "a\nb" }).success).toBe(false);
    expect(CardAction.safeParse({ ...answer, words: " \n " }).success).toBe(false);
    expect(CardAction.safeParse({ ...answer, words: "a\nb" }).success).toBe(true);
    expect(CardAction.safeParse({ action: "close", card: CARD }).success).toBe(false);
  });
});

describe("matchedEvents", () => {
  const event = (match: CardMatch) => ({
    ...on(1, "2026-12-01"),
    type: "card_matched",
    card: match.card,
    rule: match.rule,
    label: match.label,
  });

  const situationWith = (matches: readonly CardMatch[]) =>
    visit([], { pr: 1, day: "2026-12-01", depth: "Skim", matches }).situation();

  it("records one match per card and part, Confirmed first, for loaded cards", () => {
    const likely = catchMatch(1);
    const confirmed = catchMatch(1, { rule: "errors-empty-catch", label: "Confirmed" });
    const unloaded = catchMatch(1, { card: "not-loaded" });
    const events = matchedEvents(situationWith([likely, confirmed, retryMatch(1), unloaded]), localTime("2026-12-01"));
    expect(events).toEqual([event(confirmed)]);
  });

  it("does not record a match twice", () => {
    const history: HistoryEvent[] = [];
    const unit = visit(history, { pr: 1, day: "2026-12-01", depth: "Skim" });
    const [first] = matchedEvents(unit.situation(), localTime("2026-12-01"));
    history.push({ folder: "/records/widgets", event: RecordEvent.parse(first) });
    expect(matchedEvents(unit.situation(), localTime("2026-12-01"))).toEqual([]);
  });
});

describe("offerEvents", () => {
  it("offers the area question and the card at the shown parts, once", () => {
    const unit = visit([], { pr: 1, day: "2026-12-01", area: areaMatch("auth", 1) });
    expect(unit.show()).toEqual([
      { ...on(1, "2026-12-01"), type: "prompt_offered", prompt: "area", area: "auth" },
      shownEvent(1, "2026-12-01", "glance", 1, "new"),
    ]);
    expect(unit.show()).toEqual([]);
  });

  it("offers nothing for a part that was not shown", () => {
    const unit = visit([], { pr: 1, day: "2026-12-01", area: areaMatch("auth", 1) });
    expect(offerEvents(unit.situation(), [], localTime("2026-12-01"))).toEqual([]);
  });

  it("gives a due card its view and the prompt, once", () => {
    const unit = visit(met(), { pr: 2, day: "2026-12-05" });
    expect(unit.show()).toEqual([
      shownEvent(2, "2026-12-05", "compare", 2, "due"),
      { ...on(2, "2026-12-05"), type: "prompt_offered", prompt: "card", card: CARD, meeting: 2 },
    ]);
    expect(unit.show()).toEqual([]);
  });

  it("records a missing earlier change as the closed view", () => {
    const unit = visit(met(), { pr: 2, day: "2026-12-05", earlier: { state: "missing", reason: "commit_gone" } });
    expect(unit.show()[0]).toEqual(shownEvent(2, "2026-12-05", "closed", 2, "due"));
  });

  it("offers nothing for the card while the earlier change is unread", () => {
    const unit = visit(met(), { pr: 2, day: "2026-12-05", earlier: { state: "unread" } });
    expect(unit.show()).toEqual([]);
  });

  it("adds no glance after the full card", () => {
    const unit = visit([], { pr: 1, day: "2026-12-01" });
    unit.send(open);
    expect(unit.show()).toEqual([]);
  });
});

describe("open_card", () => {
  it("opens the open card with its meeting and reason, once", () => {
    const unit = visit([], { pr: 1, day: "2026-12-01" });
    unit.show();
    expect(unit.send(open)).toEqual({ ok: true, events: [shownEvent(1, "2026-12-01", "full", 1, "new")] });
    expect(unit.send(open)).toEqual(AGAIN);
  });

  it("opens a link, also a Possible match, as asked by the owner", () => {
    const unit = visit([], { pr: 1, day: "2026-12-01", matches: [catchMatch(1), retryMatch(1)] });
    expect(unit.send({ action: "open_card", card: RETRY })).toEqual({
      ok: true,
      events: [
        {
          ...shownEvent(1, "2026-12-01", "full", 1, "owner"),
          card: RETRY,
          rule: "retry-setting",
          label: "Possible",
        },
      ],
    });
  });

  it("gives a link the next meeting of its card", () => {
    const unit = visit(metTwice(), { pr: 3, day: "2026-12-06", depth: "Standard" });
    expect(unit.send(open)).toEqual({ ok: true, events: [shownEvent(3, "2026-12-06", "full", 3, "owner")] });
  });

  it("refuses a card without a match, an unloaded card and a Skim unit", () => {
    expect(visit([], { pr: 1, day: "2026-12-01" }).send({ action: "open_card", card: RETRY })).toEqual(REFUSED);
    const unloaded = [catchMatch(1, { card: "not-loaded" })];
    const unit = visit([], { pr: 1, day: "2026-12-01", matches: unloaded });
    expect(unit.send({ action: "open_card", card: "not-loaded" })).toEqual(REFUSED);
    expect(visit([], { pr: 1, day: "2026-12-01", depth: "Skim" }).send(open)).toEqual(REFUSED);
  });
});

describe("guess", () => {
  it("records the guess and opens the card in one step", () => {
    const unit = visit([], { pr: 1, day: "2026-12-01" });
    unit.show();
    expect(unit.view().open?.guess).toBe(true);
    expect(unit.send(guess)).toEqual({
      ok: true,
      events: [
        { ...on(1, "2026-12-01"), type: "card_guessed", card: CARD, words: GUESS },
        shownEvent(1, "2026-12-01", "full", 1, "new"),
      ],
    });
    expect(unit.view().open?.guess).toBe(false);
    expect(unit.send(guess)).toEqual(REFUSED);
  });

  it("is refused after the card was opened, without a guess field and for another card", () => {
    const opened = visit([], { pr: 1, day: "2026-12-01" });
    opened.send(open);
    expect(opened.view().open?.guess).toBe(false);
    expect(opened.send(guess)).toEqual(REFUSED);

    const off = visit([], { pr: 1, day: "2026-12-01", settings: { guess: false } });
    expect(off.send(guess)).toEqual(REFUSED);

    const unit = visit([], { pr: 1, day: "2026-12-01" });
    expect(unit.send({ ...guess, card: RETRY })).toEqual(REFUSED);
  });
});

describe("the area question", () => {
  const asked = () => {
    const unit = visit([], { pr: 1, day: "2026-12-01", area: areaMatch("auth", 1) });
    unit.show();
    return unit;
  };
  const base = { ...on(1, "2026-12-01"), prompt: "area", area: "auth" };

  it("takes one answer", () => {
    const unit = asked();
    expect(unit.view().area).toEqual({ area: "auth", part: areaMatch("auth", 1).part, state: "open", words: null });
    expect(unit.send(answerArea)).toEqual({
      ok: true,
      events: [{ ...base, type: "prompt_answered", words: ANSWER, earlier: null, earlierMissing: null }],
    });
    expect(unit.view().area).toMatchObject({ state: "answered", words: ANSWER });
    expect(unit.send(answerArea)).toEqual(REFUSED);
    expect(unit.send(skipArea)).toEqual(REFUSED);
  });

  it("takes one skip", () => {
    const unit = asked();
    expect(unit.send(skipArea)).toEqual({ ok: true, events: [{ ...base, type: "prompt_skipped" }] });
    expect(unit.view().area).toMatchObject({ state: "skipped", words: null });
    expect(unit.send(answerArea)).toEqual(REFUSED);
    expect(unit.send(skipArea)).toEqual(REFUSED);
  });

  it("is refused before the offer and for another area", () => {
    const unit = visit([], { pr: 1, day: "2026-12-01", area: areaMatch("auth", 1) });
    expect(unit.send(answerArea)).toEqual(REFUSED);
    expect(unit.send(skipArea)).toEqual(REFUSED);
    unit.show();
    expect(unit.send({ ...answerArea, area: "money" })).toEqual(REFUSED);
    expect(unit.send({ ...skipArea, area: "money" })).toEqual(REFUSED);
  });
});

describe("answer_card and skip_card", () => {
  const due = (options: Partial<VisitOptions> = {}) => {
    const history = met();
    const unit = visit(history, { pr: 2, day: "2026-12-05", ...options });
    unit.show();
    return { history, unit };
  };
  const base = { ...on(2, "2026-12-05"), prompt: "card", card: CARD, meeting: 2 };

  it("carries the earlier change when it was shown", () => {
    const { history, unit } = due();
    const earlier = anchorOf(history);
    expect(unit.send(answer)).toEqual({
      ok: true,
      events: [{ ...base, type: "prompt_answered", words: ANSWER, earlier, earlierMissing: null }],
    });
    expect(unit.send(answer)).toEqual(REFUSED);
    expect(unit.send(skip)).toEqual(REFUSED);
  });

  it("carries why the earlier change is missing", () => {
    const { unit } = due({ earlier: { state: "missing", reason: "other_folder" } });
    expect(unit.send(answer)).toEqual({
      ok: true,
      events: [{ ...base, type: "prompt_answered", words: ANSWER, earlier: null, earlierMissing: "other_folder" }],
    });
  });

  it("takes one skip", () => {
    const { unit } = due();
    expect(unit.send(skip)).toEqual({ ok: true, events: [{ ...base, type: "prompt_skipped" }] });
    expect(unit.send(skip)).toEqual(REFUSED);
    expect(unit.send(answer)).toEqual(REFUSED);
    expect(unit.send(markAll)).toEqual(REFUSED);
  });

  it("is refused before the offer and in meeting 1", () => {
    const early = visit(met(), { pr: 2, day: "2026-12-05" });
    expect(early.send(answer)).toEqual(REFUSED);
    expect(early.send(skip)).toEqual(REFUSED);
    const first = visit([], { pr: 1, day: "2026-12-01" });
    first.show();
    expect(first.send(answer)).toEqual(REFUSED);
    expect(first.send(skip)).toEqual(REFUSED);
  });

  it("refuses an answer while the earlier change is unread", () => {
    const history = met();
    visit(history, { pr: 2, day: "2026-12-05" }).show();
    const later = visit(history, { pr: 2, day: "2026-12-05", earlier: { state: "unread" } });
    expect(later.send(answer)).toEqual(REFUSED);
  });

  it("takes a skip without an offer when no question is written", () => {
    const { unit } = due({ settings: { promptCap: 0 } });
    expect(unit.send(answer)).toEqual(REFUSED);
    expect(unit.send(skip)).toEqual({ ok: true, events: [{ ...base, type: "prompt_skipped" }] });
  });
});

describe("self_mark", () => {
  const answered = () => {
    const unit = visit(met(), { pr: 2, day: "2026-12-05" });
    unit.show();
    unit.send(answer);
    return unit;
  };
  const marked = (points: Record<string, boolean>) => ({
    ...on(2, "2026-12-05"),
    type: "card_self_marked",
    card: CARD,
    cardVersion: 3,
    meeting: 2,
    points,
  });

  it("records every point, once", () => {
    const unit = answered();
    expect(unit.send(markAll)).toEqual({ ok: true, events: [marked({ a: true, b: true })] });
    expect(unit.send(markAll)).toEqual(REFUSED);
  });

  it("also opens the card when a point is missing", () => {
    expect(answered().send(markOne)).toEqual({
      ok: true,
      events: [marked({ a: true, b: false }), shownEvent(2, "2026-12-05", "full", 2, "due")],
    });
  });

  it("does not open the card twice", () => {
    const unit = answered();
    unit.send(open);
    expect(unit.send(markOne)).toEqual({ ok: true, events: [marked({ a: true, b: false })] });
  });

  it("refuses an unknown point, a mark before the answer and meeting 1", () => {
    expect(answered().send({ ...markAll, ticked: ["a", "z"] })).toEqual(REFUSED);
    const unanswered = visit(met(), { pr: 2, day: "2026-12-05" });
    unanswered.show();
    expect(unanswered.send(markAll)).toEqual(REFUSED);
    const first = visit([], { pr: 1, day: "2026-12-01" });
    first.show();
    expect(first.send(markAll)).toEqual(REFUSED);
  });

  it("needs only the shown card when no question is written", () => {
    const unit = visit(met(), { pr: 2, day: "2026-12-05", settings: { promptCap: 0 } });
    expect(unit.send(markAll)).toEqual(REFUSED);
    unit.show();
    expect(unit.send(markAll)).toEqual({ ok: true, events: [marked({ a: true, b: true })] });
  });
});

describe("card_not_applicable", () => {
  it("records the rule of the shown match, once", () => {
    const unit = visit([], { pr: 1, day: "2026-12-01" });
    unit.show();
    expect(unit.send(notHere)).toEqual({
      ok: true,
      events: [{ ...on(1, "2026-12-01"), type: "card_not_applicable", card: CARD, rule: RULE }],
    });
    expect(unit.view().open).toBeNull();
    expect(unit.send(notHere)).toEqual(REFUSED);
  });

  it("takes a link", () => {
    const unit = visit([], { pr: 1, day: "2026-12-01", matches: [catchMatch(1), retryMatch(1)] });
    expect(unit.send({ ...notHere, card: RETRY })).toMatchObject({
      ok: true,
      events: [{ card: RETRY, rule: "retry-setting" }],
    });
    expect(unit.view().links).toEqual([]);
  });

  it("refuses a card without a match", () => {
    expect(visit([], { pr: 1, day: "2026-12-01" }).send({ ...notHere, card: RETRY })).toEqual(REFUSED);
  });
});

describe("cardsView", () => {
  it("is empty with teaching off and on a Skim unit", () => {
    const empty = { area: null, open: null, links: [] };
    const area = areaMatch("auth", 1);
    expect(visit([], { pr: 1, day: "2026-12-01", area, settings: { teaching: false } }).view()).toEqual(empty);
    expect(visit([], { pr: 1, day: "2026-12-01", area, depth: "Skim" }).view()).toEqual(empty);
  });

  it("shows meeting 1 with the glance, the cause and the title as question", () => {
    const unit = visit([], { pr: 1, day: "2026-12-01", matches: [catchMatch(1), retryMatch(1)] });
    unit.show();
    expect(unit.view()).toEqual({
      area: null,
      open: {
        card: CARD,
        title: `title of ${CARD}`,
        glance: `glance of ${CARD}`,
        draft: true,
        cause: `Matched line 12: A catch block was added (Likely, rule ${RULE}).`,
        path: "src/retry.ts",
        side: "new",
        line: 12,
        text: MATCHED_LINE,
        part: catchMatch(1).part,
        meeting: 1,
        reason: "New to you: first match in reading order.",
        noQuestion: null,
        guess: true,
        view: "glance",
        question: `title of ${CARD}`,
        asks: false,
        state: "open",
        words: null,
        points: null,
        earlier: null,
        full: null,
        outcome: null,
      },
      links: [
        {
          card: RETRY,
          title: `title of ${RETRY}`,
          glance: `glance of ${RETRY}`,
          draft: false,
          cause: "Matched line 12: A catch block was added (Possible, rule retry-setting).",
          path: "src/retry.ts",
          side: "new",
          line: 12,
          text: MATCHED_LINE,
          note: "Possible match only.",
          full: null,
        },
      ],
    });
  });

  it("gives the full card once it is opened, on the open card and on a link", () => {
    const unit = visit([], { pr: 1, day: "2026-12-01", matches: [catchMatch(1), retryMatch(1)] });
    unit.send(open);
    unit.send({ action: "open_card", card: RETRY });
    const source = CARDS.get(CARD);
    const full = {
      problem: source?.problem,
      notWhen: source?.notWhen,
      check: source?.check,
      apply: source?.apply,
      points: source?.points,
      sources: source?.sources,
    };
    expect(unit.view().open?.full).toEqual(full);
    expect(unit.view().links[0]?.full).toEqual({ ...full, apply: `apply of ${RETRY}` });
  });

  it("keeps the points closed until the answer in meeting 2", () => {
    const unit = visit(met(), { pr: 2, day: "2026-12-05" });
    unit.show();
    const before = unit.view();
    expect(before.open).toMatchObject({
      view: "compare",
      question: "What do these two changes share?",
      asks: true,
      points: null,
      earlier: { state: "shown", path: "src/retry.ts", pr: 1, commit: "commit-1", text: EARLIER_TEXT },
    });
    expect(JSON.stringify(before)).not.toMatch(/point [ab] text|problem text/);
    unit.send(answer);
    expect(unit.view().open).toMatchObject({ state: "answered", points: CARDS.get(CARD)?.points, full: null });
  });

  it("keeps the card closed until the answer in meeting 3", () => {
    const unit = visit(metTwice(), { pr: 3, day: "2026-12-13" });
    unit.show();
    const before = unit.view();
    expect(before.open).toMatchObject({
      meeting: 3,
      view: "closed",
      glance: "",
      question: `apply of ${CARD}`,
      points: null,
      earlier: null,
      full: null,
    });
    expect(JSON.stringify(before)).not.toMatch(/point [ab] text|problem text|glance of/);
  });

  it("asks the apply question when the earlier change is missing", () => {
    const unit = visit(met(), { pr: 2, day: "2026-12-05", earlier: { state: "missing", reason: "commit_gone" } });
    unit.show();
    expect(unit.view().open).toMatchObject({
      view: "closed",
      question: `apply of ${CARD}`,
      earlier: { state: "missing", reason: "commit_gone" },
    });
  });

  it("shows no points while the earlier change is unread", () => {
    const unit = visit(met(), {
      pr: 2,
      day: "2026-12-05",
      settings: { promptCap: 0 },
      earlier: { state: "unread" },
    });
    expect(unit.view().open).toMatchObject({ earlier: { state: "unread" }, points: null });
  });

  it("gives the points at once when no question is written", () => {
    const unit = visit(met(), { pr: 2, day: "2026-12-05", settings: { promptCap: 0 } });
    unit.show();
    expect(unit.view().open).toMatchObject({ asks: false, points: CARDS.get(CARD)?.points });
  });

  it("holds the saved guess at meeting 1, and no words when the card was opened without one", () => {
    const guessed = visit([], { pr: 1, day: "2026-12-01" });
    guessed.show();
    expect(guessed.view().open?.words).toBeNull();
    guessed.send(guess);
    expect(guessed.view().open).toMatchObject({ meeting: 1, words: GUESS, full: { points: CARDS.get(CARD)?.points } });

    const opened = visit([], { pr: 1, day: "2026-12-01" });
    opened.send(open);
    expect(opened.view().open?.words).toBeNull();
  });

  it.each([
    [2, met, 2, "2026-12-05"],
    [3, metTwice, 3, "2026-12-13"],
  ] as const)("holds the saved answer at meeting %i, before and after the points", (meeting, before, pr, day) => {
    const unit = visit(before(), { pr, day });
    unit.show();
    expect(unit.view().open?.words).toBeNull();
    unit.send(answer);
    expect(unit.view().open).toMatchObject({ meeting, state: "answered", words: ANSWER });
    unit.send(markAll);
    expect(unit.view().open).toMatchObject({ meeting, state: "marked", words: ANSWER });
  });

  it("holds no words of another unit", () => {
    const next = visit(metTwice(), { pr: 3, day: "2026-12-13" });
    next.show();
    expect(JSON.stringify(next.view())).not.toMatch(/words-of-the-owner/);
  });
});

describe("outcome", () => {
  const second = (options: Partial<VisitOptions> = {}, history = met()) => {
    const unit = visit(history, { pr: 2, day: "2026-12-05", ...options });
    unit.show();
    return unit;
  };
  const outcome = (unit: ReturnType<typeof visit>) => unit.view().open?.outcome;

  it("names the meeting and the last day of the gap", () => {
    const unit = second();
    unit.send(answer);
    expect(outcome(unit)).toBeNull();
    unit.send(markAll);
    expect(unit.view().open?.state).toBe("marked");
    expect(outcome(unit)).toBe("Meeting 2 of 3 recorded. Returns after 2026-12-11.");
  });

  it("says three meetings after the third", () => {
    const unit = visit(metTwice(), { pr: 3, day: "2026-12-13" });
    unit.show();
    unit.send(answer);
    unit.send(markAll);
    expect(outcome(unit)).toBe("Three meetings recorded.");
  });

  it("says that the card is open when a point is missing", () => {
    const unit = second();
    unit.send(answer);
    unit.send(markOne);
    expect(outcome(unit)).toBe("A point is missing, so the card is open. Returns after 2026-12-07.");
  });

  it("says that nothing changes when the card was opened before the answer", () => {
    const text = "Recorded. The card was opened before the answer, so its next meeting stays the same.";
    const unit = second();
    unit.send(open);
    unit.send(answer);
    unit.send(markAll);
    expect(outcome(unit)).toBe(text);

    const silent = second({ settings: { promptCap: 0 } });
    silent.send(open);
    silent.send(markOne);
    expect(outcome(silent)).toBe(text);
  });

  it.each([
    ["complete", markAll],
    ["incomplete", markOne],
  ])("says that a %s mark did not count when another unit already had the meeting", (_, mark) => {
    const history = met();
    const late = second({}, history);
    late.send(answer);
    const other = visit(history, { pr: 3, day: "2026-12-05" });
    other.show();
    other.send(answer);
    other.send(markAll);
    late.send(mark);
    expect(outcome(other)).toBe("Meeting 2 of 3 recorded. Returns after 2026-12-11.");
    expect(outcome(late)).toBe("This mark did not count: the card already had this meeting in another unit.");
  });

  it("still names a meeting that counted after a later unit had the next one", () => {
    const history = metTwice();
    const third = visit(history, { pr: 3, day: "2026-12-13" });
    third.show();
    third.send(answer);
    third.send(markOne);
    const back = visit(history, { pr: 2, day: "2026-12-13" });
    expect(outcome(back)).toBe("Meeting 2 of 3 recorded. Returns after 2026-12-15.");
  });

  it("names the pause after two skips in a row", () => {
    const history = met();
    const once = second({}, history);
    once.send(skip);
    expect(outcome(once)).toBe("Skip recorded.");
    expect(once.view().open?.state).toBe("skipped");
    const twice = visit(history, { pr: 3, day: "2026-12-06" });
    twice.show();
    twice.send(skip);
    expect(outcome(twice)).toBe(
      "Skip recorded. Skipped twice in a row, so it is not offered until 2026-12-20.",
    );
  });
});

describe("three meetings", () => {
  it("goes from stage 1 to stage 3", () => {
    const history: HistoryEvent[] = [];
    const first = visit(history, { pr: 1, day: "2026-12-01" });
    first.show();
    first.send(guess);
    expect(stageOf(history)).toBe(1);

    const second = visit(history, { pr: 2, day: "2026-12-05" });
    second.show();
    second.send(answer);
    second.send(markAll);
    expect(stageOf(history)).toBe(2);

    const third = visit(history, { pr: 3, day: "2026-12-13" });
    third.show();
    third.send(answer);
    third.send(markAll);
    expect(stageOf(history)).toBe(3);
  });

  it("ends at stage 1 with the full card after a missing point", () => {
    const history = metTwice();
    const third = visit(history, { pr: 3, day: "2026-12-13" });
    third.show();
    third.send(answer);
    third.send(markOne);
    expect(stageOf(history)).toBe(1);
    expect(third.view().open?.full?.problem).toEqual(CARDS.get(CARD)?.problem);
  });

  it("writes no code into any event", () => {
    const history = metTwice();
    const unit = visit(history, { pr: 3, day: "2026-12-13", area: areaMatch("auth", 3) });
    unit.show();
    unit.send(answerArea);
    unit.send(open);
    unit.send(notHere);
    const written = JSON.stringify([
      ...history.map(({ event }) => event),
      ...matchedEvents(unit.situation(), localTime("2026-12-13")),
    ]);
    expect(written).not.toMatch(/matched-line-text|earlier-hunk-text|const earlier/);
    expect(history.length).toBeGreaterThan(8);
  });
});
