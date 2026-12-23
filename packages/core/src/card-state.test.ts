import { describe, expect, it } from "vitest";
import {
  addDays,
  areasAsked,
  dayOf,
  demotedRules,
  foldCards,
  inTimeOrder,
  markResults,
  promptsOn,
  repoOf,
  shippedNoAnswer,
  type HistoryEvent,
} from "./card-state.js";
import * as fixtures from "./cards.fixtures.js";
import { part } from "./record.fixtures.js";

const {
  answeredArea,
  answeredCard,
  CARD,
  closedUnit,
  guessedCard,
  localTime,
  markedCard,
  matchedCard,
  notApplicableCard,
  offeredArea,
  offeredCard,
  RULE,
  shownCard,
  skippedArea,
  skippedCard,
} = fixtures;

const first = { at: localTime("2026-12-21"), unit: "Octo/Widgets#7" };
const second = { at: localTime("2026-12-24"), unit: "octo/widgets#8", pr: 8 };
const third = { at: localTime("2026-12-31"), unit: "octo/widgets#9", pr: 9 };
const fourth = { at: localTime("2027-01-05"), unit: "octo/widgets#10", pr: 10 };

const anchor = {
  folder: "/records/widgets",
  on: "2026-12-21",
  earlier: {
    unit: "Octo/Widgets#7",
    pr: 7,
    path: part.path,
    contentHash: part.contentHash,
    occurrence: 0,
    commit: "commit-7",
    range: part.range,
  },
};

const met = {
  card: CARD,
  stage: 1,
  anchor,
  lastUnit: "Octo/Widgets#7",
  dueOn: "2026-12-24",
  skippedOn: null,
  skipsInRow: 0,
  snoozedUntil: null,
};

type Where = fixtures.Where;

function meeting(where: Where, number = 2, points = { a: true, b: true }): HistoryEvent[] {
  return [offeredCard(where, number), answeredCard(where, number), markedCard(where, number, points)];
}

function state(...history: HistoryEvent[]) {
  return foldCards(history, [3, 7]).get(CARD);
}

const opened = shownCard(first);

describe("days and repositories", () => {
  it("reads the local date, adds days across a year and lowers the repository", () => {
    expect(dayOf("2026-12-29T23:50:00-08:00")).toBe("2026-12-29");
    expect(addDays("2026-12-29", 3)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -30)).toBe("2026-12-02");
    expect(repoOf("Octo/Widgets#7")).toBe("octo/widgets");
  });

  it("orders by the instant, not by the text, and keeps equal times as given", () => {
    const late = guessedCard({ at: "2026-12-21T09:00:00-08:00" });
    const early = guessedCard({ at: "2026-12-21T10:00:00+01:00" });
    const same = matchedCard({ at: "2026-12-21T09:00:00Z" });
    expect(inTimeOrder([late, early, same])).toEqual([early, same, late]);
  });
});

describe("foldCards", () => {
  it("starts at stage 1 with an anchor when the full card is opened", () => {
    expect(state(opened)).toEqual(met);
  });

  it.each([
    ["a glance", shownCard(first, "glance")],
    ["a comparison", shownCard(first, "compare")],
    ["a match", matchedCard(first)],
    ["a guess", guessedCard(first)],
    ["not applicable", notApplicableCard(first)],
    ["an area prompt", skippedArea(first)],
  ])("has no state after %s only", (_, event) => {
    expect(state(event)).toBeUndefined();
  });

  it("keeps the state when the card is opened again, or for a match or a guess", () => {
    const later = [shownCard(second), matchedCard(second), guessedCard(second), notApplicableCard(second)];
    expect(state(opened, ...later)).toEqual(met);
  });

  it("goes to stage 2 after a complete comparison, and to stage 3 with no due date", () => {
    const two = { ...met, stage: 2, lastUnit: second.unit, dueOn: "2026-12-31" };
    expect(state(opened, ...meeting(second))).toEqual(two);
    expect(state(opened, ...meeting(second), ...meeting(third, 3))).toEqual({
      ...two,
      stage: 3,
      lastUnit: third.unit,
      dueOn: null,
    });
  });

  it("goes back to stage 1 after a missing point and keeps the first anchor", () => {
    const gap = [opened, ...meeting(second), ...meeting(third, 3, { a: true, b: false }), shownCard(third)];
    expect(state(...gap)).toEqual({ ...met, lastUnit: third.unit, dueOn: "2027-01-03" });
    expect(state(...gap, ...meeting(fourth))).toEqual({
      ...met,
      stage: 2,
      lastUnit: fourth.unit,
      dueOn: "2027-01-12",
    });
  });

  const early = { ...second, at: localTime("2026-12-23") };

  it.each<[string, HistoryEvent[]]>([
    ["one day early", meeting(early)],
    ["with the wrong meeting", meeting(second, 3)],
    ["after the full card was opened before the answer", [offeredCard(second), shownCard(second), answeredCard(second), markedCard(second)]],
    ["after the full card was opened with no offer", [shownCard(second), markedCard(second)]],
    ["with an offer that was never answered", [offeredCard(second), markedCard(second)]],
    ["with an answer after the mark", [offeredCard(second), markedCard(second), answeredCard(second)]],
  ])("does not count a self mark %s", (_, events) => {
    expect(state(opened, ...events)).toEqual(met);
  });

  it("does not count a self mark in the unit of the last meeting, whatever its case", () => {
    const again = { ...third, unit: "OCTO/widgets#8", pr: 8 };
    expect(state(opened, ...meeting(second), ...meeting(again, 3))).toMatchObject({ stage: 2, lastUnit: second.unit });
  });

  it("counts a mark when the full card was opened after the answer", () => {
    const events = [offeredCard(second), answeredCard(second), shownCard(second), markedCard(second)];
    expect(state(opened, ...events)?.stage).toBe(2);
  });

  it("does not count a self mark at stage 3", () => {
    const retired = [opened, ...meeting(second), ...meeting(third, 3)];
    expect(state(...retired, ...meeting(fourth, 3, { a: false, b: false }))).toEqual(state(...retired));
  });

  it("raises the stage from a complete self mark when nothing was offered", () => {
    expect(state(opened, markedCard(second))?.stage).toBe(2);
  });

  it("snoozes for 14 days after two skips in a row", () => {
    expect(state(skippedCard(first, 1))).toEqual({
      card: CARD,
      stage: 0,
      anchor: null,
      lastUnit: null,
      dueOn: null,
      skippedOn: "2026-12-21",
      skipsInRow: 1,
      snoozedUntil: null,
    });
    expect(state(opened, skippedCard(second), skippedCard(third))).toEqual({
      ...met,
      skippedOn: "2026-12-31",
      snoozedUntil: "2027-01-14",
    });
  });

  it("does not snooze when an answer stands between two skips", () => {
    const events = [opened, skippedCard(second), answeredCard(third), skippedCard(fourth)];
    expect(state(...events)).toEqual({ ...met, skippedOn: "2027-01-05", skipsInRow: 1 });
  });

  it("does not snooze when a complete self mark without a prompt stands between two skips", () => {
    const later = { at: localTime("2027-01-08"), unit: "octo/widgets#11", pr: 11 };
    const complete = state(opened, skippedCard(second), markedCard(third), skippedCard(later, 3));
    expect(complete).toMatchObject({ stage: 2, skipsInRow: 1, snoozedUntil: null });
    const missing = state(opened, skippedCard(second), markedCard(third, 2, { a: true, b: false }), skippedCard(later));
    expect(missing).toMatchObject({ stage: 1, skipsInRow: 0, snoozedUntil: "2027-01-22" });
  });

  it("counts local calendar days", () => {
    const meetingOne = shownCard({ at: "2026-12-29T23:50:00-08:00" });
    expect(state(meetingOne)?.dueOn).toBe("2027-01-01");
    const mark = markedCard({ ...second, at: "2027-01-01T00:10:00+01:00" });
    expect(state(meetingOne, mark)?.stage).toBe(2);
  });

  it("folds two folders given out of order, and the anchor keeps its folder", () => {
    const events = [
      markedCard({ ...second, folder: "/records/gadgets", unit: "octo/gadgets#8" }),
      shownCard({ ...first, folder: "/records/widgets" }),
    ];
    const folded = foldCards(inTimeOrder(events), [3, 7]).get(CARD);
    expect(folded).toEqual(state(...[...events].reverse()));
    expect(folded).toMatchObject({ stage: 2, anchor: { folder: "/records/widgets" } });
  });

  it("keeps one state per card", () => {
    const states = foldCards([opened, skippedCard(second, 1, "authz-which-rows")], [3, 7]);
    expect([...states.keys()]).toEqual([CARD, "authz-which-rows"]);
  });
});

describe("markResults", () => {
  const complete = { a: true, b: true };
  const missing = { a: true, b: false };

  function results(...history: HistoryEvent[]) {
    const marks = markResults(history, [3, 7]);
    return history.flatMap(({ event }) => (event.type === "card_self_marked" ? [marks.get(event)] : []));
  }

  it("counts every meeting that moved the card, also one with a missing point and the ones before it", () => {
    const gap = [opened, ...meeting(second), ...meeting(third, 3, missing)];
    expect(results(...gap)).toEqual(["counted", "counted"]);
    expect(results(...gap, ...meeting(fourth))).toEqual(["counted", "counted", "counted"]);
  });

  it.each([
    ["complete", complete],
    ["incomplete", missing],
  ])("names another unit that had the meeting first with a %s mark", (_, points) => {
    const other = { ...second, unit: "octo/widgets#9", pr: 9 };
    const history = [opened, offeredCard(second), answeredCard(second), ...meeting(other, 2, points), markedCard(second)];
    expect(results(...history)).toEqual(["counted", "met_elsewhere"]);
  });

  it("names no other unit when only the gap keeps the mark from counting", () => {
    const early = { at: localTime("2026-12-23"), unit: "octo/widgets#8", pr: 8 };
    const history = [opened, ...meeting(early)];
    const mark = history.map(({ event }) => event).find((event) => event.type === "card_self_marked");
    if (!mark) throw new Error("a self mark is expected");
    expect(markResults(history, [2, 7]).get(mark)).toBe("counted");
    expect(markResults(history, [3, 7]).get(mark)).toBe("not_counted");
  });

  it("names no other unit when the mark there did not count, or was for another meeting", () => {
    const early = { at: localTime("2026-12-23"), unit: "octo/widgets#8", pr: 8 };
    const next = { ...early, unit: "octo/widgets#9", pr: 9 };
    expect(results(opened, ...meeting(early), ...meeting(next))).toEqual(["not_counted", "not_counted"]);
    const soon = { ...third, at: localTime("2026-12-26") };
    expect(results(opened, ...meeting(second), ...meeting(soon, 3))).toEqual(["counted", "not_counted"]);
  });

  it("names no other unit when the mark there was for another card", () => {
    const early = { at: localTime("2026-12-23"), unit: "octo/widgets#8", pr: 8 };
    const other = { ...second, unit: "octo/widgets#9", pr: 9 };
    const authz = "authz-which-rows";
    const history = [
      shownCard({ ...first, at: localTime("2026-12-20") }, "full", RULE, authz),
      opened,
      markedCard({ ...other, at: early.at }, 2, complete, authz),
      ...meeting(early),
    ];
    expect(results(...history)).toEqual(["counted", "not_counted"]);
  });

  it("names no other unit when this unit had the meeting, whatever its case", () => {
    const again = markedCard({ ...second, unit: "OCTO/widgets#8" });
    expect(results(opened, ...meeting(second), again)).toEqual(["counted", "not_counted"]);
  });

  it("names a card that was opened before the answer", () => {
    const history = [offeredCard(second), shownCard(second), answeredCard(second), markedCard(second)];
    expect(results(opened, ...history)).toEqual(["opened_before_answer"]);
  });
});

function showing(number: number, notApplicable: boolean, repo = "octo/widgets"): HistoryEvent[] {
  const where = { at: localTime(addDays("2026-12-01", number)), unit: `${repo}#${number}`, pr: number };
  return [shownCard(where, "glance"), ...(notApplicable ? [notApplicableCard(where)] : [])];
}

function demoted(marks: readonly boolean[], repo = "Octo/Widgets"): string[] {
  const history = marks.flatMap((mark, index) => showing(index + 1, mark));
  return [...demotedRules(history, repo)];
}

describe("demotedRules", () => {
  it("demotes a rule marked not applicable in 2 of its last 5 showings", () => {
    expect(demoted([true, false, false, false, true])).toEqual([RULE]);
    expect(demoted([true, true])).toEqual([RULE]);
    expect(demoted([true, false, false, false, false])).toEqual([]);
  });

  it("looks at the last 5 showings only", () => {
    expect(demoted([true, false, false, false, false, true])).toEqual([]);
  });

  it("counts a glance and a full view in one unit as one showing", () => {
    const where = { at: localTime("2026-12-21") };
    const twice = [shownCard(where, "glance"), shownCard(where), notApplicableCard(where)];
    expect([...demotedRules(twice, "octo/widgets")]).toEqual([]);
  });

  it("does not affect another repository", () => {
    expect(demoted([true, true], "octo/gadgets")).toEqual([]);
  });
});

describe("shippedNoAnswer", () => {
  const where = { at: localTime("2026-12-21") };
  const asked = { at: localTime("2026-12-22"), unit: "octo/widgets#99", pr: 99 };
  const count = (history: HistoryEvent[], unit = asked.unit) =>
    shippedNoAnswer(history, "2026-12-22", unit).get(CARD);

  it("counts closed units that had the card and no answer", () => {
    const history = [1, 2].flatMap((number) => {
      const unit = { ...where, unit: `octo/widgets#${number}`, pr: number };
      return [matchedCard(unit), matchedCard(unit), closedUnit(unit)];
    });
    expect(count(history)).toBe(2);
  });

  it.each<[string, HistoryEvent[]]>([
    ["a unit that was not closed", [matchedCard(where)]],
    ["a unit without the card", [matchedCard(where, "authz-which-rows"), closedUnit(where)]],
    ["a unit closed 31 days ago", [matchedCard(where), closedUnit({ at: localTime("2026-11-21") })]],
    ["a unit with an answer", [matchedCard(where), answeredCard(where), closedUnit(where)]],
  ])("leaves out %s", (_, history) => {
    expect(count(history)).toBeUndefined();
  });

  it("counts a unit closed 30 days ago, and one with only an area answer", () => {
    const history = [matchedCard(where), answeredArea(where), closedUnit({ at: localTime("2026-11-22") })];
    expect(count(history)).toBe(1);
  });

  it("leaves out the unit that is asked about, in any case of letters", () => {
    expect(count([matchedCard(where), closedUnit(where)], "Octo/Widgets#7")).toBeUndefined();
  });
});

describe("promptsOn", () => {
  const today = { at: localTime("2026-12-22") };

  it("counts distinct units with an offer on that day", () => {
    const other = { ...today, unit: "octo/widgets#8" };
    const history = [offeredArea(today), offeredCard({ ...today, unit: "Octo/Widgets#7" }), offeredCard(other)];
    expect(promptsOn(history, "2026-12-22")).toBe(2);
  });

  it.each<[string, HistoryEvent]>([
    ["an offer on another day", offeredArea({ at: localTime("2026-12-21") })],
    ["an answer", answeredCard(today)],
    ["a skip", skippedCard(today)],
  ])("does not count %s", (_, event) => {
    expect(promptsOn([event], "2026-12-22")).toBe(0);
  });
});

describe("areasAsked", () => {
  const where = { at: localTime("2026-12-22") };

  it("has each area offered in the repository, also when it was skipped", () => {
    const history = [offeredArea(where), skippedArea(where), offeredArea({ ...where, unit: "octo/widgets#8" }, "money")];
    expect([...areasAsked(history, "Octo/Widgets")]).toEqual(["auth", "money"]);
  });

  it.each<[string, HistoryEvent]>([
    ["another repository", offeredArea({ ...where, unit: "octo/gadgets#7" })],
    ["a card prompt", offeredCard(where)],
    ["an answer without an offer", answeredArea(where)],
  ])("leaves out %s", (_, event) => {
    expect([...areasAsked([event], "octo/widgets")]).toEqual([]);
  });
});
