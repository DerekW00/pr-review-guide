import { describe, expect, it } from "vitest";
import { inTimeOrder, type HistoryEvent } from "./card-state.js";
import * as fixtures from "./cards.fixtures.js";
import type { Where } from "./cards.fixtures.js";
import { part } from "./record.fixtures.js";
import { PartKey, RecordEvent } from "./record.js";
import { StudyEvent, type StudyItem } from "./study-record.js";
import { selectStudy, type StudyInput, type StudyPlan } from "./study-select.js";

const {
  answeredCard,
  AUTHZ,
  CARD,
  closedUnit,
  localTime,
  markedCard,
  matchedCard,
  notApplicableCard,
  offeredCard,
  RETRY,
  RULE,
  shownCard,
  skippedCard,
  TIMEOUT,
  WAVE_ONE,
  IDEMPOTENCY,
  MIGRATION,
} = fixtures;

const TODAY = "2026-12-25";
const NOTHING: StudyPlan = { items: [], due: 0, waiting: [] };

function key(pr: number) {
  const { range: _range, ...ids } = part;
  return PartKey.parse({ ...ids, pr });
}

function on(day: string, pr: number, time?: string): Where {
  return { at: localTime(day, time), unit: `octo/widgets#${pr}`, pr };
}

function shippedUnit(where: Where, parts: readonly PartKey[] = [key(where.pr ?? 7)]): HistoryEvent {
  const closed = closedUnit(where);
  return { folder: closed.folder, event: RecordEvent.parse({ ...closed.event, parts }) };
}

function met(pr = 7, day = "2026-12-21", card = CARD): HistoryEvent[] {
  return [matchedCard(on(day, pr), card), shownCard(on(day, pr), "full", RULE, card), shippedUnit(on(day, pr))];
}

function found(pr = 9, day = "2026-12-22", card = CARD): HistoryEvent[] {
  return [matchedCard(on(day, pr), card), shippedUnit(on(day, pr))];
}

const dueCard = [...met(), ...found()];

interface Overrides extends Partial<Omit<StudyInput, "history" | "teaching" | "study">> {
  history?: readonly HistoryEvent[];
  teaching?: Partial<StudyInput["teaching"]>;
  study?: Partial<StudyInput["study"]>;
  day?: string;
}

function input({ history = [], teaching, study, day = TODAY, ...rest }: Overrides = {}): StudyInput {
  return {
    now: localTime(day, "18:00:00"),
    history: inTimeOrder(history),
    log: [],
    cards: WAVE_ONE,
    cases: [],
    teaching: { teaching: true, promptCap: 2, gapDays: [3, 7], guess: true, activeCards: [], ...teaching },
    study: { items: 5, cases: true, ...study },
    ...rest,
  };
}

const plan = (overrides: Overrides) => selectStudy(input(overrides));

const units = (items: readonly StudyItem[]) => items.map((item) => (item.kind === "own" ? item.unit : item.case));

function logged(type: string, extra: object, session = "2026-12-24-1"): StudyEvent {
  return StudyEvent.parse({ type, at: localTime("2026-12-24"), session, ...extra });
}

function ownItem(pr: number): StudyItem {
  return {
    kind: "own",
    card: CARD,
    meeting: 2,
    rule: RULE,
    label: "Likely",
    unit: `OCTO/widgets#${pr}`,
    commit: `commit-${pr}`,
    part: key(pr),
    range: part.range,
    why: "due",
    reason: "Due.",
  };
}

function skippedItem(item: StudyItem, cause: string): StudyEvent[] {
  return [logged("study_started", { items: [item] }), logged("study_item_skipped", { item: 0, cause })];
}

function metCase(type: "case_skipped" | "case_answered" | "case_self_marked", id: string, card: string) {
  const extra = {
    case_skipped: {},
    case_answered: { words: "it loses the error" },
    case_self_marked: { cardVersion: 1, points: { a: true } },
  }[type];
  return logged(type, { item: 0, case: id, card, commit: "abc", ...extra });
}

const aCase = (id: string, card: string) => ({ id, card });

describe("selectStudy: a due card on your own change", () => {
  it("lists a meeting with the matched hunk and the reason", () => {
    expect(plan({ history: dueCard })).toEqual({
      items: [
        {
          kind: "own",
          card: CARD,
          meeting: 2,
          rule: RULE,
          label: "Likely",
          unit: "octo/widgets#9",
          commit: "commit-9",
          part: key(9),
          range: part.range,
          why: "due",
          reason: "Due: you read this card on 2026-12-21 at src/retry.ts (#7). Meeting 2 of 3.",
        },
      ],
      due: 1,
      waiting: [],
    });
  });

  it("is due on its day and not the day before", () => {
    expect(plan({ history: dueCard, day: "2026-12-24" }).due).toBe(1);
    expect(plan({ history: dueCard, day: "2026-12-23" })).toEqual(NOTHING);
  });

  it("gives meeting 3 at stage 2", () => {
    const second = on("2026-12-24", 8);
    const history = [
      ...met(),
      matchedCard(second),
      offeredCard(second),
      answeredCard(second),
      markedCard(second),
      shippedUnit(second),
      ...found(),
    ];
    const { items } = plan({ history, day: "2026-12-31" });
    expect(items).toEqual([expect.objectContaining({ unit: "octo/widgets#9", meeting: 3 })]);
  });

  it.each([
    [
      "retired",
      {
        history: [
          ...dueCard,
          offeredCard(on("2026-12-24", 8)),
          answeredCard(on("2026-12-24", 8)),
          markedCard(on("2026-12-24", 8)),
          offeredCard(on("2026-12-31", 10), 3),
          answeredCard(on("2026-12-31", 10), 3),
          markedCard(on("2026-12-31", 10), 3),
        ],
        day: "2027-01-15",
      },
    ],
    [
      "snoozed",
      { history: [...dueCard, skippedCard(on("2026-12-23", 8)), skippedCard(on("2026-12-24", 8))] },
    ],
    ["inactive", { history: dueCard, cards: [{ id: CARD, wave: 2 as const }] }],
    ["skipped today", { history: [...dueCard, skippedCard(on(TODAY, 8))] }],
  ])("gives nothing for a %s card", (_name, overrides: Overrides) => {
    expect(plan(overrides)).toEqual(NOTHING);
  });

  const marks = [11, 12].flatMap((pr) => [
    shownCard(on("2026-12-22", pr), "glance"),
    notApplicableCard(on("2026-12-22", pr)),
  ]);

  it.each<[string, Overrides]>([
    ["only the unit of the last meeting", { history: met() }],
    ["a unit with a full opening", { history: [...met(), ...found(), shownCard(on("2026-12-22", 9), "full")] }],
    ["a unit with an answer", { history: [...dueCard, answeredCard(on("2026-12-22", 9))] }],
    ["a unit with a self mark", { history: [...dueCard, markedCard(on("2026-12-22", 9))] }],
    ["a unit marked not applicable", { history: [...dueCard, notApplicableCard(on("2026-12-22", 9))] }],
    ["a unit that is not closed", { history: [...met(), matchedCard(on("2026-12-22", 9))] }],
    ["a demoted rule", { history: [...dueCard, ...marks] }],
    ["a hunk that was gone", { history: dueCard, log: skippedItem(ownItem(9), "gone") }],
  ])("waits, with the due day, when there is %s", (_name, overrides) => {
    expect(plan(overrides)).toEqual({ items: [], due: 0, waiting: [{ card: CARD, dueOn: "2026-12-24" }] });
  });

  it("drops the gone hunk of the session that skipped it, not the one at that place in another", () => {
    const history = [...dueCard, ...found(8, "2026-12-21")];
    const skip = logged("study_item_skipped", { item: 0, cause: "gone" }, "2026-12-24-2");
    const log = [
      logged("study_started", { items: [ownItem(8)] }),
      logged("study_started", { items: [ownItem(9)] }, "2026-12-24-2"),
      skip,
    ];
    expect(units(plan({ history, log }).items)).toEqual(["octo/widgets#8"]);
  });

  it("takes a hunk again after it could not be read", () => {
    expect(plan({ history: dueCard, log: skippedItem(ownItem(9), "unread") }).due).toBe(1);
  });

  it("is not stopped by an offer without an answer while there is a cap", () => {
    expect(plan({ history: [...dueCard, offeredCard(on("2026-12-22", 9))] }).due).toBe(1);
  });

  it("is stopped by that offer with a cap of 0, and takes another unit", () => {
    const offered = [...dueCard, offeredCard(on("2026-12-22", 9))];
    expect(plan({ history: offered, teaching: { promptCap: 0 } }).items).toEqual([]);
    const other = [...offered, ...found(8, "2026-12-21")];
    expect(units(plan({ history: other, teaching: { promptCap: 0 } }).items)).toEqual(["octo/widgets#8"]);
  });

  it("does not use a matched hunk that was replaced before the last close", () => {
    const history = [...met(), ...found(), shippedUnit(on("2026-12-23", 9), [])];
    expect(plan({ history })).toEqual({ items: [], due: 0, waiting: [{ card: CARD, dueOn: "2026-12-24" }] });
  });

  it("uses a matched hunk that is in the last close and not the first", () => {
    const history = [
      ...met(),
      matchedCard(on("2026-12-22", 9)),
      shippedUnit(on("2026-12-22", 9), []),
      shippedUnit(on("2026-12-23", 9)),
    ];
    expect(units(plan({ history }).items)).toEqual(["octo/widgets#9"]);
  });

  it("takes the unit closed last, then the stronger label, then the earlier event", () => {
    const confirmed = (where: Where, commit: string): HistoryEvent => {
      const match = matchedCard(where);
      return { folder: match.folder, event: RecordEvent.parse({ ...match.event, label: "Confirmed", commit }) };
    };
    expect(units(plan({ history: [...met(), ...found(8, "2026-12-23"), ...found(9, "2026-12-22")] }).items)).toEqual([
      "octo/widgets#8",
    ]);
    const history = [
      ...met(),
      matchedCard(on("2026-12-22", 9, "09:00:00")),
      confirmed(on("2026-12-22", 9, "09:10:00"), "first"),
      confirmed(on("2026-12-22", 9, "09:20:00"), "second"),
      shippedUnit(on("2026-12-22", 9)),
    ];
    expect(plan({ history }).items).toEqual([expect.objectContaining({ label: "Confirmed", commit: "first" })]);
  });
});

describe("selectStudy: the places of a session", () => {
  it("takes the five longest overdue of six and nothing else", () => {
    const due = [CARD, RETRY, IDEMPOTENCY, TIMEOUT, MIGRATION, AUTHZ];
    const history = due.flatMap((card, index) => [
      ...met(20 + index, `2026-12-${String(21 - index).padStart(2, "0")}`, card),
      ...found(40 + index, "2026-12-22", card),
    ]);
    const result = plan({
      history: [...history, ...found(60, "2026-12-22", "new-card")],
      cards: [...WAVE_ONE, { id: "new-card", wave: 1 }, { id: "other", wave: 1 }],
      cases: [aCase("a-case", "other")],
    });
    expect(result.due).toBe(6);
    expect(result.items.map((item) => item.card)).toEqual([AUTHZ, MIGRATION, TIMEOUT, IDEMPOTENCY, RETRY]);
  });

  it("orders cards due on one day by id, and stops at the number of items in the settings", () => {
    const history = [RETRY, AUTHZ].flatMap((card, index) => [
      ...met(20 + index, "2026-12-21", card),
      ...found(40 + index, "2026-12-22", card),
    ]);
    expect(plan({ history }).items.map((item) => item.card)).toEqual([AUTHZ, RETRY]);
    const one = plan({ history: [...history, ...found(60, "2026-12-22", CARD)], study: { items: 1 } });
    expect(one.items.map((item) => item.card)).toEqual([AUTHZ]);
    expect(one.due).toBe(2);
    const fresh = plan({ history: [...dueCard, ...found(12, "2026-12-23", RETRY)], study: { items: 1 } });
    expect(fresh.items.map((item) => item.card)).toEqual([CARD]);
  });

  it("adds one new card after the due ones, and no case", () => {
    const result = plan({
      history: [...dueCard, ...found(12, "2026-12-23", RETRY)],
      cases: [aCase("a-case", AUTHZ)],
    });
    expect(result.items).toEqual([
      expect.objectContaining({ card: CARD }),
      expect.objectContaining({
        card: RETRY,
        meeting: 1,
        why: "new",
        reason: "New to you: a change you closed on 2026-12-23 had this decision.",
      }),
    ]);
    expect(result.due).toBe(1);
  });

  it("adds one case when no new card is on a closed change", () => {
    const result = plan({ history: dueCard, cases: [aCase("a-case", AUTHZ)] });
    expect(result.items).toEqual([
      expect.objectContaining({ card: CARD }),
      {
        kind: "case",
        case: "a-case",
        card: AUTHZ,
        reason: "Extra practice: none of your recorded changes had this decision.",
      },
    ]);
  });

  it("adds no case with cases off", () => {
    const result = plan({ history: dueCard, cases: [aCase("a-case", AUTHZ)], study: { cases: false } });
    expect(units(result.items)).toEqual(["octo/widgets#9"]);
  });

  it("puts a new card with two unanswered closed units before a newer single one", () => {
    const history = [
      ...found(9, "2026-12-21", CARD),
      ...found(10, "2026-12-22", CARD),
      ...found(11, "2026-12-23", RETRY),
    ];
    expect(plan({ history }).items).toEqual([
      expect.objectContaining({
        card: CARD,
        why: "shipped",
        unit: "octo/widgets#10",
        reason: "New to you: 2 units you closed in the last 30 days had this decision and no answer.",
      }),
    ]);
  });

  it("puts three unanswered closed units before two newer ones", () => {
    const history = [
      ...[9, 10, 11].flatMap((pr) => found(pr, "2026-12-21", RETRY)),
      ...[12, 13].flatMap((pr) => found(pr, "2026-12-23", CARD)),
    ];
    expect(plan({ history }).items.map((item) => item.card)).toEqual([RETRY]);
  });

  it("orders single new cards by the last close, then label, then id", () => {
    const newer = [...found(9, "2026-12-21", CARD), ...found(11, "2026-12-23", RETRY)];
    expect(plan({ history: newer }).items.map((item) => item.card)).toEqual([RETRY]);
    const together = [matchedCard(on("2026-12-22", 9), RETRY), matchedCard(on("2026-12-22", 9), CARD)];
    expect(plan({ history: [...together, shippedUnit(on("2026-12-22", 9))] }).items.map((item) => item.card)).toEqual([
      CARD,
    ]);
    const labelled = together.map(({ folder, event }, index) => ({
      folder,
      event: RecordEvent.parse({ ...event, label: index === 0 ? "Confirmed" : "Likely" }),
    }));
    expect(plan({ history: [...labelled, shippedUnit(on("2026-12-22", 9))] }).items.map((item) => item.card)).toEqual([
      RETRY,
    ]);
  });
});

describe("selectStudy: public cases", () => {
  it("passes over the case of a card already in the list", () => {
    const result = plan({ history: dueCard, cases: [aCase("same-card", CARD), aCase("other-card", AUTHZ)] });
    expect(units(result.items)).toEqual(["octo/widgets#9", "other-card"]);
  });

  it("passes over a case whose card is not in the cards", () => {
    expect(plan({ cases: [aCase("unknown", "no-such-card")] })).toEqual(NOTHING);
  });

  it("uses a wave 2 card that is not turned on", () => {
    const result = plan({ cards: [{ id: AUTHZ, wave: 2 }], cases: [aCase("a-case", AUTHZ)] });
    expect(units(result.items)).toEqual(["a-case"]);
  });

  it("puts a case with an unmatched card before an earlier one with a matched card", () => {
    const history = [matchedCard(on("2026-12-22", 9), RETRY)];
    const cases = [aCase("matched", RETRY), aCase("unmatched", AUTHZ)];
    expect(units(plan({ history, cases }).items)).toEqual(["unmatched"]);
    expect(plan({ history, cases: cases.slice(0, 1) }).items).toEqual([
      expect.objectContaining({ reason: "Extra practice: no new card is left on your own closed changes." }),
    ]);
  });

  it("puts a card with fewer cases already met first", () => {
    const cases = [aCase("retry-1", RETRY), aCase("retry-2", RETRY), aCase("authz-1", AUTHZ)];
    const log = [metCase("case_answered", "retry-1", RETRY), metCase("case_self_marked", "retry-1", RETRY)];
    expect(units(plan({ cases, log }).items)).toEqual(["authz-1"]);
  });

  it.each(["case_answered", "case_skipped", "case_self_marked"] as const)("does not offer a case with %s", (type) => {
    expect(plan({ cases: [aCase("a-case", AUTHZ)], log: [metCase(type, "a-case", AUTHZ)] })).toEqual(NOTHING);
  });

  it("does not offer a gone case, and offers one that could not be read", () => {
    const item: StudyItem = { kind: "case", case: "a-case", card: AUTHZ, reason: "Extra practice." };
    const cases = [aCase("a-case", AUTHZ)];
    expect(plan({ cases, log: skippedItem(item, "gone") })).toEqual(NOTHING);
    expect(units(plan({ cases, log: skippedItem(item, "unread") }).items)).toEqual(["a-case"]);
  });
});

describe("selectStudy: settings and inputs", () => {
  it("is empty with teaching off", () => {
    expect(plan({ history: dueCard, cases: [aCase("a-case", AUTHZ)], teaching: { teaching: false } })).toEqual(NOTHING);
  });

  it("does not depend on the prompt cap or the prompts of today", () => {
    const prompts = [30, 31, 32].map((pr) => offeredCard(on(TODAY, pr), 2, RETRY));
    const usual = plan({ history: dueCard });
    expect(plan({ history: [...dueCard, ...prompts] })).toEqual(usual);
    expect(plan({ history: [...dueCard, ...prompts], teaching: { promptCap: 0 } })).toEqual(usual);
  });

  it("brings no item due for a gap marked on a hunk, before or after it is taken back", () => {
    const where = { ...part, ...on("2026-12-22", 9), commit: "commit-9" };
    const gap = { folder: "/records/widgets", event: RecordEvent.parse({ ...where, type: "self_marked", result: "gap" }) };
    const undo = { ...gap, event: RecordEvent.parse({ ...where, type: "mark_withdrawn" }) };
    const usual = plan({ history: found(), day: "2027-01-22" });
    expect(usual).toMatchObject({ due: 0, waiting: [] });
    expect(plan({ history: [...found(), gap], day: "2027-01-22" })).toEqual(usual);
    expect(plan({ history: [...found(), gap, undo], day: "2027-01-22" })).toEqual(usual);
  });

  it("gives equal plans for one input and does not change it", () => {
    const freeze = <T>(value: T): T => {
      if (typeof value === "object" && value !== null) {
        Object.values(value).forEach(freeze);
        Object.freeze(value);
      }
      return value;
    };
    const frozen = freeze(
      input({
        history: [...dueCard, ...found(12, "2026-12-23", RETRY)],
        log: skippedItem(ownItem(12), "gone"),
        cases: [aCase("a-case", AUTHZ)],
      }),
    );
    expect(selectStudy(frozen)).toEqual(selectStudy(frozen));
  });
});
