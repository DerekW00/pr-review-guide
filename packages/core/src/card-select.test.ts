import { describe, expect, it } from "vitest";
import {
  causeText,
  chosenCard,
  selectForUnit,
  spentInStudy,
  type ChosenCard,
  type SelectionInput,
  type Teaching,
} from "./card-select.js";
import { foldCards, type CardState, type HistoryEvent } from "./card-state.js";
import * as fixtures from "./cards.fixtures.js";
import { withSession, type RecordEvent } from "./record.js";

const {
  answeredCard,
  areaMatch,
  AUTHZ,
  CARD,
  cardMatch,
  closedUnit,
  localTime,
  markedCard,
  matchedCard,
  offeredCard,
  RETRY,
  RULE,
  shownCard,
  WAVE_ONE,
} = fixtures;

const TODAY = "2026-12-22";
const FOLDER = "/records/widgets";
const UNIT = "octo/widgets#7";

const settings: Teaching = { teaching: true, promptCap: 2, gapDays: [3, 7], guess: true, activeCards: [] };

interface Overrides extends Partial<Omit<SelectionInput, "unit" | "settings" | "states">> {
  unit?: Partial<SelectionInput["unit"]>;
  settings?: Partial<Teaching>;
  states?: readonly CardState[];
}

function input({ unit, settings: changed, states = [], ...rest }: Overrides = {}): SelectionInput {
  return {
    now: localTime(TODAY),
    area: null,
    cards: WAVE_ONE,
    shippedNoAnswer: new Map(),
    promptsToday: 0,
    demoted: new Set(),
    ...rest,
    states: new Map(states.map((state) => [state.card, state])),
    settings: { ...settings, ...changed },
    unit: {
      id: UNIT,
      folder: FOLDER,
      depth: "Deep",
      matches: [cardMatch()],
      asked: null,
      chosen: null,
      chosenSpent: false,
      notApplicable: [],
      opened: [],
      ...unit,
    },
  };
}

function select(overrides: Overrides = {}) {
  return selectForUnit(input(overrides));
}

function cardState(overrides: Partial<CardState> = {}): CardState {
  return {
    card: CARD,
    stage: 1,
    anchor: {
      folder: FOLDER,
      on: "2026-12-14",
      earlier: {
        unit: "octo/widgets#3",
        pr: 3,
        path: "src/send.ts",
        contentHash: cardMatch().part.contentHash,
        occurrence: 0,
        commit: "commit-3",
        range: { start: 1, count: 2 },
      },
    },
    lastUnit: "octo/widgets#3",
    dueOn: "2026-12-17",
    skippedOn: null,
    skipsInRow: 0,
    snoozedUntil: null,
    ...overrides,
  };
}

const unmet = (overrides: Partial<CardState> = {}) =>
  cardState({ stage: 0, anchor: null, lastUnit: null, dueOn: null, ...overrides });

const EMPTY = { area: null, open: null, links: [] };
const WAITS = "Due. Waits for a unit with a free question.";
const USED = "No written question here: today's 2 are used.";

const retry = (overrides = {}) => cardMatch({ card: RETRY, rule: "retry-setting", order: 1, ...overrides });

const chosen = (overrides: Partial<ChosenCard> = {}): ChosenCard => ({
  card: CARD,
  rule: RULE,
  meeting: 1,
  why: "new",
  state: null,
  shipped: 0,
  ...overrides,
});

const notes = (overrides: Overrides = {}) => select(overrides).links.map(({ note }) => note);

describe("causeText", () => {
  it("names the line, or the file for a whole-file match", () => {
    expect(causeText(cardMatch())).toBe(`Matched line 12: A catch block was added (Likely, rule ${RULE}).`);
    expect(causeText(cardMatch({ side: "file", line: 0, label: "Confirmed" }))).toBe(
      `Matched file: A catch block was added (Confirmed, rule ${RULE}).`,
    );
  });
});

describe("depth and teaching", () => {
  const full = { area: areaMatch(), unit: { chosen: chosen() } };

  it("shows nothing with teaching off or on a Skim unit", () => {
    expect(select({ ...full, settings: { teaching: false } })).toEqual(EMPTY);
    expect(select({ area: areaMatch(), unit: { depth: "Skim" } })).toEqual(EMPTY);
  });

  it("shows links only on a Standard unit, also when a card was chosen", () => {
    expect(select({ area: areaMatch(), unit: { depth: "Standard", chosen: chosen() } })).toEqual({
      area: null,
      open: null,
      links: [{ match: cardMatch(), note: null }],
    });
  });

  it("opens a card on a Critical unit", () => {
    expect(select({ unit: { depth: "Critical" } }).open?.match).toEqual(cardMatch());
  });
});

describe("the prompt slot", () => {
  const two = { states: [cardState()] };

  it("gives a free slot to the area, so a due card waits", () => {
    const selection = select({ ...two, area: areaMatch() });
    expect(selection.area).toEqual(areaMatch());
    expect(selection.open).toBeNull();
    expect(selection.links).toEqual([{ match: cardMatch(), note: WAITS }]);
  });

  it.each<[string, Overrides]>([
    ["the cap is used", { promptsToday: 2 }],
    ["this unit had a prompt", { unit: { asked: { prompt: "card", card: AUTHZ } } }],
    ["the cap is 0", { settings: { promptCap: 0 } }],
  ])("takes no area when %s", (_, overrides) => {
    expect(select({ area: areaMatch(), ...overrides }).area).toBeNull();
  });

  it("keeps the area this unit was asked about", () => {
    const asked = { prompt: "area" as const, area: "auth" };
    expect(select({ area: areaMatch(), promptsToday: 2, unit: { asked } }).area).toEqual(areaMatch());
  });

  it.each<[string, Overrides]>([
    ["the cap is used", { promptsToday: 2 }],
    ["this unit had a prompt", { unit: { asked: { prompt: "area", area: "auth" } } }],
  ])("drops a due card when %s", (_, overrides) => {
    const selection = select({ ...two, ...overrides });
    expect(selection.open).toBeNull();
    expect(selection.links.map(({ note }) => note)).toEqual([WAITS]);
  });

  it("asks a due card when the slot is free", () => {
    expect(select(two).open).toMatchObject({ meeting: 2, why: "due", asks: true, guess: false });
  });

  it("asks nothing with a cap of 0", () => {
    const selection = select({ ...two, settings: { promptCap: 0 } });
    expect(selection.open).toMatchObject({ meeting: 2, asks: false, noQuestion: null });
    expect(select({ settings: { promptCap: 0 } }).open).toMatchObject({ guess: false, noQuestion: null });
  });

  it("gives meeting 1 a guess field only when the slot is free and guess is on", () => {
    expect(select().open).toMatchObject({ guess: true, asks: false, noQuestion: null });
    expect(select({ settings: { guess: false }, promptsToday: 2 }).open).toMatchObject({
      guess: false,
      noQuestion: null,
    });
  });

  it("says why meeting 1 has no written question, and the area text wins", () => {
    expect(select({ promptsToday: 2 }).open).toMatchObject({ guess: false, noQuestion: USED });
    expect(select({ area: areaMatch() }).open?.noQuestion).toBe(
      `No written question here: this unit's question is about "auth".`,
    );
    const asked = { prompt: "area" as const, area: "money" };
    expect(select({ promptsToday: 2, unit: { asked } }).open?.noQuestion).toBe(
      `No written question here: this unit's question is about "money".`,
    );
  });
});

describe("candidates", () => {
  const out: [string, Overrides, string | null][] = [
    ["a Possible match", { unit: { matches: [cardMatch({ label: "Possible" })] } }, "Possible match only."],
    [
      "a wave 2 card that is not turned on",
      { cards: [{ id: CARD, wave: 2 }] },
      'Not turned on. Add it to "activeCards" in the settings.',
    ],
    ["a retired card", { states: [cardState({ stage: 3, dueOn: null })] }, "Three meetings recorded."],
    [
      "a demoted rule",
      { demoted: new Set([RULE]) },
      `Rule ${RULE} was marked not applicable in 2 of its last 5 showings in this repository, so it is a link here.`,
    ],
    [
      "a snoozed card",
      { states: [unmet({ snoozedUntil: "2027-01-05", skippedOn: TODAY })] },
      "Skipped twice in a row. Not offered until 2027-01-05.",
    ],
    ["a card skipped today", { states: [unmet({ skippedOn: TODAY })] }, "Skipped today."],
    ["a card in its gap", { states: [cardState({ dueOn: "2026-12-24" })] }, "Returns after 2026-12-23."],
    ["a due card of the unit of its last meeting", { states: [cardState({ lastUnit: "Octo/Widgets#7" })] }, WAITS],
    ["a due card already opened here", { states: [cardState()], unit: { opened: [CARD] } }, WAITS],
  ];

  it.each(out)("leaves %s as a link", (_, overrides, note) => {
    const selection = select(overrides);
    expect(selection.open).toBeNull();
    expect(selection.links.map((link) => link.note)).toEqual([note]);
  });

  it("takes a wave 2 card that is turned on", () => {
    expect(select({ cards: [{ id: CARD, wave: 2 }], settings: { activeCards: [CARD] } }).open).not.toBeNull();
  });

  it("offers a card again on the day its snooze ends, and the day after a skip", () => {
    expect(select({ states: [unmet({ snoozedUntil: TODAY })] }).open).not.toBeNull();
    expect(select({ states: [unmet({ skippedOn: "2026-12-21" })] }).open).not.toBeNull();
  });

  it("leaves out a match that was marked not applicable", () => {
    expect(select({ unit: { notApplicable: [{ card: CARD, rule: RULE }] } })).toEqual(EMPTY);
  });

  it("has nothing for a card that is not loaded", () => {
    expect(select({ cards: [] })).toEqual(EMPTY);
  });

  it("takes the Confirmed match of a card first, then the earliest", () => {
    const later = cardMatch({ rule: "errors-empty-catch", label: "Confirmed", order: 2 });
    expect(select({ unit: { matches: [cardMatch(), later] } }).open?.match).toEqual(later);
    const second = cardMatch({ order: 1 });
    expect(select({ unit: { matches: [second, cardMatch()] } }).open?.match).toEqual(cardMatch());
  });
});

describe("tiers and tie-breaks", () => {
  const opened = (overrides: Overrides, matches = [cardMatch(), retry()]) =>
    select({ ...overrides, unit: { matches } }).open?.match.card;

  it("puts a due card before a shipped one, and a shipped one before a new one", () => {
    const shipped = new Map([[CARD, 5]]);
    expect(opened({ states: [cardState({ card: RETRY })], shippedNoAnswer: shipped })).toBe(RETRY);
    expect(opened({ shippedNoAnswer: new Map([[RETRY, 2]]) })).toBe(RETRY);
  });

  it("takes the earlier due date", () => {
    const states = [cardState({ dueOn: "2026-12-20" }), cardState({ card: RETRY, dueOn: "2026-12-18" })];
    expect(opened({ states })).toBe(RETRY);
  });

  it("takes the higher count", () => {
    const counts = new Map([
      [CARD, 2],
      [RETRY, 3],
    ]);
    expect(opened({ shippedNoAnswer: counts })).toBe(RETRY);
  });

  it("takes Confirmed before Likely", () => {
    expect(opened({}, [cardMatch(), retry({ label: "Confirmed" })])).toBe(RETRY);
  });

  it("takes the earlier hunk in reading order", () => {
    expect(opened({}, [cardMatch({ order: 2 }), retry()])).toBe(RETRY);
  });

  it("takes the card id last", () => {
    expect(opened({}, [retry({ order: 0 }), cardMatch()])).toBe(CARD);
  });

  it("calls a card shipped from 2 units with no answer", () => {
    expect(select({ shippedNoAnswer: new Map([[CARD, 1]]) }).open?.why).toBe("new");
    expect(select({ shippedNoAnswer: new Map([[CARD, 2]]) }).open?.why).toBe("shipped");
  });
});

describe("the open card", () => {
  it("says it is new", () => {
    expect(select().open?.reason).toBe("New to you: first match in reading order.");
    expect(select({ shippedNoAnswer: new Map([[CARD, 3]]) }).open?.reason).toBe(
      "New to you: 3 units you closed in the last 30 days had this decision and no answer.",
    );
  });

  it("says when and where a due card was read", () => {
    expect(select({ states: [cardState()] }).open?.reason).toBe(
      "Due: you read this card on 2026-12-14 at src/send.ts (#3). Meeting 2 of 3.",
    );
    expect(select({ states: [cardState({ stage: 2 })] }).open?.reason).toBe(
      "Due: you read this card on 2026-12-14 at src/send.ts (#3). Meeting 3 of 3.",
    );
  });

  it("compares in meeting 2 from the same folder only, and stays closed in meeting 3", () => {
    expect(select().open?.view).toBe("glance");
    expect(select({ states: [cardState()] }).open?.view).toBe("compare");
    expect(select({ states: [cardState()], unit: { folder: "/records/gadgets" } }).open?.view).toBe("closed");
    expect(select({ states: [cardState({ stage: 2 })] }).open?.view).toBe("closed");
  });
});

describe("links", () => {
  it("has one link per other card, at its best match, in reading order", () => {
    const worse = retry({ rule: "retry-other", label: "Possible", order: 1 });
    const better = retry({ order: 2 });
    const authz = cardMatch({ card: AUTHZ, rule: "authz-query-in-handler", order: 3 });
    const matches = [cardMatch(), worse, better, authz];
    expect(select({ unit: { matches } }).links).toEqual([
      { match: better, note: null },
      { match: authz, note: null },
    ]);
  });

  it("prefers a match of a rule that is not demoted", () => {
    const demoted = retry({ rule: "retry-other", label: "Confirmed" });
    const kept = retry({ order: 2 });
    const selection = select({ unit: { matches: [demoted, kept] }, demoted: new Set(["retry-other"]) });
    expect(selection.open?.match).toEqual(kept);
    expect(notes({ unit: { depth: "Standard", matches: [demoted, kept] }, demoted: new Set(["retry-other"]) })).toEqual([
      null,
    ]);
  });
});

describe("keeps the chosen card", () => {
  const first = { at: localTime(TODAY), unit: UNIT };
  const glance = shownCard(first, "glance", RULE, CARD, { why: "shipped" });
  const before = [101, 102].flatMap((pr): HistoryEvent[] => {
    const where = { at: localTime("2026-12-07"), unit: `octo/widgets#${pr}`, pr };
    return [matchedCard(where), closedUnit(where)];
  });

  const events = (history: HistoryEvent[]) => history.map(({ event }) => event);

  it("takes the state and count from before the first showing that was not a link", () => {
    const link = shownCard(first, "full", "retry-setting", RETRY, { why: "owner" });
    const full = shownCard(first, "full", RULE, CARD, { why: "shipped" });
    const history = [...before, link, glance, full];
    const own = events([link, glance, full]);
    expect(chosenCard(history, own, [3, 7])).toEqual({
      card: CARD,
      rule: RULE,
      meeting: 1,
      why: "shipped",
      state: null,
      shipped: 2,
    });
    expect(chosenCard(history, events([link]), [3, 7])).toBeNull();
  });

  it("has the same card, meeting and reason after the full card was opened", () => {
    const full = shownCard(first, "full", RULE, CARD, { why: "shipped" });
    const history = [...before, glance, full];
    const states = [...foldCards(history, [3, 7]).values()];
    expect(states[0]).toMatchObject({ stage: 1, dueOn: "2026-12-25" });
    const open = select({
      states,
      unit: {
        chosen: chosenCard(history, events([glance, full]), [3, 7]),
        opened: [CARD],
        matches: [retry({ order: 0, label: "Confirmed" }), cardMatch()],
      },
    }).open;
    expect(open).toMatchObject({
      match: cardMatch(),
      meeting: 1,
      why: "shipped",
      reason: "New to you: 2 units you closed in the last 30 days had this decision and no answer.",
    });
  });

  it("keeps the state of the first showing for a due card", () => {
    const offered = offeredCard(first);
    const shown = shownCard(first, "compare", RULE, CARD, { meeting: 2, why: "due" });
    const earlier = shownCard({ at: localTime("2026-12-14"), unit: "octo/widgets#3", pr: 3 });
    const open = select({
      states: [cardState({ skippedOn: TODAY, skipsInRow: 1 })],
      promptsToday: 2,
      unit: {
        asked: { prompt: "card", card: CARD },
        chosen: chosenCard([earlier, offered, shown], events([offered, shown]), [3, 7]),
      },
    }).open;
    expect(open).toMatchObject({
      meeting: 2,
      view: "compare",
      asks: true,
      reason: "Due: you read this card on 2026-12-14 at src/retry.ts (#3). Meeting 2 of 3.",
    });
  });

  it("asks only when this unit's question was for this card", () => {
    const met = { meeting: 2 as const, why: "due" as const, state: cardState() };
    expect(select({ unit: { chosen: chosen(met) } }).open?.asks).toBe(false);
  });

  it("shows the same rule first", () => {
    const other = cardMatch({ rule: "errors-empty-catch", label: "Confirmed" });
    const same = cardMatch({ order: 2 });
    expect(select({ unit: { chosen: chosen(), matches: [other, same] } }).open?.match).toEqual(same);
    expect(select({ unit: { chosen: chosen(), matches: [other] } }).open?.match).toEqual(other);
  });

  it("opens no other card after a skip", () => {
    const selection = select({
      states: [unmet({ skippedOn: TODAY })],
      unit: { chosen: chosen(), matches: [cardMatch(), retry()] },
    });
    expect(selection.open?.match.card).toBe(CARD);
    expect(selection.links.map(({ match }) => match.card)).toEqual([RETRY]);
  });

  it("opens no other card after not applicable", () => {
    const selection = select({
      unit: {
        chosen: chosen(),
        notApplicable: [{ card: CARD, rule: RULE }],
        matches: [cardMatch(), retry()],
      },
    });
    expect(selection.open).toBeNull();
    expect(selection.links.map(({ match }) => match.card)).toEqual([RETRY]);
  });

  it("opens nothing when the match that stood in for the chosen rule is not applicable", () => {
    const other = cardMatch({ rule: "errors-empty-catch" });
    const unit = { chosen: chosen(), notApplicable: [{ card: CARD, rule: "errors-empty-catch" }], matches: [other] };
    expect(select({ unit })).toEqual(EMPTY);
  });

  it("opens nothing when the match is gone after a push", () => {
    const selection = select({ unit: { chosen: chosen(), matches: [retry()] } });
    expect(selection.open).toBeNull();
    expect(selection.links.map(({ match }) => match.card)).toEqual([RETRY]);
  });
});

describe("a card opened as a link in this unit during its gap, now due", () => {
  const states = [cardState()];

  it("is not open, takes no slot and keeps its link", () => {
    expect(select({ states, unit: { opened: [CARD] } })).toEqual({
      area: null,
      open: null,
      links: [{ match: cardMatch(), note: WAITS }],
    });
  });

  it("leaves the unit to the next candidate", () => {
    const selection = select({ states, unit: { opened: [CARD], matches: [cardMatch(), retry()] } });
    expect(selection.open?.match.card).toBe(RETRY);
    expect(selection.links.map(({ note }) => note)).toEqual([WAITS]);
  });
});

describe("spentInStudy", () => {
  const where = { at: localTime(TODAY) };
  const review = (...events: HistoryEvent[]): RecordEvent[] => events.map(({ event }) => event);
  const study = (...events: HistoryEvent[]) => withSession(review(...events), "2026-12-22-1");
  const full = shownCard(where);
  const offered = review(offeredCard(where));
  const answered = answeredCard(where);
  const due = chosen({ meeting: 2, why: "due" });

  it.each<[string, boolean, RecordEvent[], ChosenCard | null]>([
    ["opened the card", true, [...offered, ...study(full)], due],
    ["marked the points", true, [...offered, ...study(answered, markedCard(where))], due],
    ["opened it before an answer", true, [...offered, ...study(full, answered)], due],
    ["opened it after an answer", false, [...offered, ...study(answered, full)], due],
    ["opened another card", false, [...offered, ...study(shownCard(where, "full", RULE, RETRY))], due],
    ["opened it after review did", false, [...offered, ...review(full), ...study(full)], due],
    ["opened it after a review answer", false, [...offered, ...review(answered), ...study(full)], due],
    ["opened a first meeting", false, study(full), chosen()],
    ["opened a card that review did not choose", false, study(full), null],
  ])("when study %s: %s", (_, spent, own, card) => {
    expect(spentInStudy(own, card)).toBe(spent);
  });
});
