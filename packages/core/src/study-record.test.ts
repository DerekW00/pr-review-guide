import { describe, expect, it } from "vitest";
import { foldCards, promptsOn, type HistoryEvent } from "./card-state.js";
import { renderRecordPage } from "./record-page.js";
import * as fixtures from "./record.fixtures.js";
import { RecordEvent, reviewEvents, sessionEvents, withSession } from "./record.js";
import { StudyEvent, StudyItem } from "./study-record.js";

const { base, cardEvents, matched, part } = fixtures;
const session = "2026-12-22-1";
const stamped = cardEvents.filter((event) => event !== matched);

function parsed(events: object[]) {
  return events.map((event) => RecordEvent.parse(event));
}

function history(events: object[]): HistoryEvent[] {
  return parsed(events).map((event) => ({ folder: "/records", event }));
}

const at = '"at":"2026-12-22T10:00:00+01:00","unit":"octo/widgets#7","commit":"aaa111"';
const where =
  '"pr":7,"path":"src/retry.ts","contentHash":"0123456789abcdef","occurrence":0,"range":{"start":10,"count":4}';
const card = '"card":"errors-swallowed-failure"';

function line(type: string, rest: string): string {
  return `{"type":"${type}",${at},${where},${rest}}`;
}

describe("a card event of a study session", () => {
  it.each(stamped)("parses $type with and without a session", (event) => {
    expect(RecordEvent.parse(event)).not.toHaveProperty("session");
    expect(RecordEvent.parse({ ...event, session })).toMatchObject({ session });
    expect(RecordEvent.safeParse({ ...event, session: "" }).success).toBe(false);
  });

  it("is never a match", () => {
    expect(RecordEvent.safeParse(matched).success).toBe(true);
    expect(RecordEvent.safeParse({ ...matched, session }).success).toBe(false);
  });

  it.each([
    line("card_matched", `${card},"rule":"swallowed-failure","label":"Confirmed"`),
    line(
      "card_shown",
      `${card},"cardVersion":1,"rule":"swallowed-failure","label":"Possible","meeting":1,"view":"full","why":"new"`,
    ),
    line("card_guessed", `${card},"words":"the error is lost"`),
    line("prompt_offered", `"prompt":"card",${card},"meeting":2`),
    line("prompt_answered", `"prompt":"area","area":"retries","words":"it retries","earlier":null,"earlierMissing":null`),
    line("prompt_skipped", `"prompt":"card",${card},"meeting":3`),
    line("card_self_marked", `${card},"cardVersion":1,"meeting":2,"points":{"a":true,"b":false}`),
    line("card_not_applicable", `${card},"rule":"swallowed-failure"`),
  ])("leaves the line of an older record as it was: %s", (written) => {
    expect(JSON.stringify(RecordEvent.parse(JSON.parse(written)))).toBe(written);
  });
});

const own = {
  kind: "own",
  card: "errors-swallowed-failure",
  meeting: 2,
  rule: "swallowed-failure",
  label: "Confirmed",
  unit: "octo/widgets#7",
  commit: "aaa111",
  part: fixtures.keyOf(part),
  range: part.range,
  why: "due",
  reason: "Due: you read this card.",
};
const caseItem = { kind: "case", case: "note-lookup", card: "authz-which-rows", reason: "Extra practice." };

const time = { at: base.at, session };
const onCase = { ...time, item: 1, case: "note-lookup", card: "authz-which-rows", commit: "aaa111" };
const started = { ...time, type: "study_started", items: [own, caseItem] };
const answer = { ...onCase, type: "case_answered", words: "any user reads any note" };
const studyEvents = [
  started,
  { ...time, type: "study_item_skipped", item: 0, cause: "gone" },
  answer,
  { ...onCase, type: "case_skipped" },
  { ...onCase, type: "case_self_marked", cardVersion: 1, points: { a: true, b: false } },
  { ...time, type: "study_ended" },
];

describe("StudyEvent", () => {
  it("parses every event type", () => {
    const types = studyEvents.map((event) => StudyEvent.parse(event).type);
    expect(new Set(types).size).toBe(StudyEvent.options.length);
    expect(StudyItem.parse(own)).toEqual(own);
  });

  it.each([
    ["a start with no item", { ...started, items: [] }],
    ["a start with 11 items", { ...started, items: Array.from({ length: 11 }, () => caseItem) }],
    ["a Possible match", { ...started, items: [{ ...own, label: "Possible" }] }],
    ["a meeting 4", { ...started, items: [{ ...own, meeting: 4 }] }],
    ["an item without a reason", { ...started, items: [{ ...own, reason: "" }] }],
    ["an unknown cause", { ...time, type: "study_item_skipped", item: 0, cause: "failed" }],
    ["a blank answer", { ...answer, words: "  \n " }],
    ...studyEvents.flatMap((event) =>
      ["code", "text", "patch"].map((field): [string, object] => [
        `${event.type} with ${field}`,
        { ...event, [field]: "const a = 1;" },
      ]),
    ),
    ["an item with code", { ...started, items: [{ ...own, text: "const a = 1;" }] }],
  ])("rejects %s", (_, event) => {
    expect(StudyEvent.safeParse(event).success).toBe(false);
  });
});

describe("review and session events", () => {
  const review = parsed([...stamped, matched, fixtures.closed]);
  const study = parsed(stamped.map((event) => ({ ...event, session })));
  const other = parsed([{ ...fixtures.cardOffered, session: "2026-12-22-2" }]);
  const mixed = [...study, ...review, ...other];

  it("splits a mixed list and keeps the objects", () => {
    const reviewed = reviewEvents(mixed);
    const inSession = sessionEvents(mixed, session);
    expect(reviewed).toHaveLength(review.length);
    reviewed.forEach((event, index) => expect(event).toBe(review[index]));
    expect(inSession).toHaveLength(study.length);
    inSession.forEach((event, index) => expect(event).toBe(study[index]));
  });

  it("stamps card events only, on copies", () => {
    const given = parsed([fixtures.cardShown, matched, fixtures.closed]);
    const before = JSON.stringify(given);
    const [shown, match, closed] = withSession(given, session);
    expect(shown).toMatchObject({ session });
    expect(match).toBe(given[1]);
    expect(closed).toBe(given[2]);
    expect(JSON.stringify(given)).toBe(before);
  });
});

describe("a study session beside review", () => {
  const offered = (unit: string) => ({ ...fixtures.cardOffered, unit });

  it("does not count its offers toward today's prompts", () => {
    const events = [
      offered("octo/widgets#7"),
      { ...offered("octo/widgets#8"), session },
      { ...offered("octo/widgets#9"), session },
    ];
    expect(promptsOn(history(events), "2026-12-22")).toBe(1);
  });

  it("moves cards by the same rules as review", () => {
    const first = { ...fixtures.cardShown, label: "Confirmed", at: "2026-12-01T10:00:00Z" };
    const later = { unit: "octo/widgets#9" };
    const events = [
      first,
      { ...fixtures.cardOffered, ...later },
      { ...fixtures.cardAnswered, ...later },
      { ...fixtures.cardSelfMarked, ...later, points: { a: true } },
    ];
    const plain = foldCards(history(events), [3, 7]);
    expect(plain.get("errors-swallowed-failure")?.stage).toBe(2);
    expect(foldCards(history(events.map((event) => ({ ...event, session }))), [3, 7])).toEqual(plain);
  });

  it("is named on the record page, and a review answer is not", () => {
    const page = renderRecordPage(parsed([fixtures.cardAnswered, { ...fixtures.areaAnswered, session }]));
    const answers = page.split("\n").filter((each) => each.startsWith("- Answer"));
    expect(answers).toEqual([
      expect.stringContaining("meeting 2, on 2026-12-22 at commit aaa111: both drop the error"),
      expect.stringContaining("on 2026-12-22 at commit aaa111, in a study session: it retries a failed call"),
    ]);
  });
});
