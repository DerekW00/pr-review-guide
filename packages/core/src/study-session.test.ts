import { describe, expect, it } from "vitest";
import type { Card } from "./card-file.js";
import type { HistoryEvent } from "./card-state.js";
import * as fixtures from "./cards.fixtures.js";
import type { PublicCase } from "./public-case.js";
import { RecordEvent, type PartKey } from "./record.js";
import { StudyAction } from "./study-actions.js";
import { StudyEvent, type StudyItem, type StudyOwnItem } from "./study-record.js";
import {
  completedOn,
  isOver,
  isSettled,
  runningSession,
  studySessions,
  type StudySession,
} from "./study-session.js";
import { studyView, UNREAD_TEXTS } from "./study-views.js";

const { CARD, RULE, localTime, RETRY } = fixtures;

const SESSION = "2026-12-25-1";
const UNIT = "octo/widgets#7";
const DAY = "2026-12-25";

const part: PartKey = {
  pr: 7,
  path: "src/session.ts",
  contentHash: "0123456789abcdef" as PartKey["contentHash"],
  occurrence: 0,
};

function own(meeting: 1 | 2 | 3 = 2, overrides: Partial<StudyOwnItem> = {}): StudyOwnItem {
  return {
    kind: "own",
    card: CARD,
    meeting,
    rule: RULE,
    label: "Likely",
    unit: UNIT,
    commit: "commit-7",
    part,
    range: { start: 1, count: 3 },
    why: "due",
    reason: "why this one",
    ...overrides,
  };
}

const caseItem: StudyItem = { kind: "case", case: "note-lookup", card: RETRY, reason: "Extra practice." };

const at = (time: string, day = DAY) => localTime(day, time);

function study(type: string, time: string, extra: object = {}, session = SESSION, day = DAY): StudyEvent {
  return StudyEvent.parse({ type, at: at(time, day), session, ...extra });
}

const started = (items: readonly StudyItem[], time = "09:00:00", session = SESSION) =>
  study("study_started", time, { items }, session);

const caseFields = { item: 0, case: "note-lookup", card: RETRY, commit: "a".repeat(40) };
const caseAnswered = (time: string) => study("case_answered", time, { ...caseFields, words: "w" });
const caseMarked = (time: string) =>
  study("case_self_marked", time, { ...caseFields, cardVersion: 1, points: { a: true } });
const caseSkipped = (time: string) => study("case_skipped", time, caseFields);
const skipped = (time: string, cause: string, item = 0, day = DAY) =>
  study("study_item_skipped", time, { item, cause }, SESSION, day);
const ended = (time: string) => study("study_ended", time);

function cardEvent(
  type: string,
  time: string,
  extra: object = {},
  { session = SESSION as string | null, unit = UNIT, card = CARD, day = DAY } = {},
): HistoryEvent {
  const event = RecordEvent.parse({
    ...part,
    range: { start: 1, count: 3 },
    commit: "commit-7",
    type,
    at: at(time, day),
    unit,
    card,
    ...(session === null ? {} : { session }),
    ...extra,
  });
  return { folder: "/records/widgets", event };
}

type Where = Parameters<typeof cardEvent>[3];

const shownFull = (time: string, where?: Where) =>
  cardEvent("card_shown", time, { cardVersion: 1, rule: RULE, label: "Likely", meeting: 1, view: "full", why: "new" }, where);
const shownGlance = (time: string) =>
  cardEvent("card_shown", time, { cardVersion: 1, rule: RULE, label: "Likely", meeting: 1, view: "glance", why: "new" });
const answered = (time: string, where?: Where) =>
  cardEvent(
    "prompt_answered",
    time,
    { prompt: "card", meeting: 2, words: "w", earlier: null, earlierMissing: null },
    where,
  );
const promptSkipped = (time: string) => cardEvent("prompt_skipped", time, { prompt: "card", meeting: 2 });
const marked = (time: string, where?: Where) =>
  cardEvent("card_self_marked", time, { cardVersion: 1, meeting: 2, points: { a: true } }, where);
const notApplicable = (time: string, where?: Where) =>
  cardEvent("card_not_applicable", time, { rule: RULE }, where);

function only(log: readonly StudyEvent[], history: readonly HistoryEvent[] = []): StudySession {
  const [session, ...rest] = studySessions(log, history);
  if (!session || rest.length > 0) throw new Error("expected one session");
  return session;
}

const first = (log: readonly StudyEvent[], history: readonly HistoryEvent[] = []) => only(log, history).items[0];

describe("studySessions", () => {
  it("starts every item open", () => {
    const session = only([started([own(), caseItem])]);
    expect(session).toMatchObject({ id: SESSION, startedAt: at("09:00:00"), endedAt: null });
    expect(session.items.map(({ state, at, cause }) => [state, at, cause])).toEqual([
      ["open", null, null],
      ["open", null, null],
    ]);
  });

  it("keeps a skip in one session out of the other sessions", () => {
    const other = "2026-12-25-2";
    const items = [own(), caseItem];
    const log = [started(items), started(items, "10:00:00", other), skipped("10:05:00", "owner")];
    const states = studySessions(log, []).map((session) => session.items.map((item) => item.state));
    expect(states).toEqual([
      ["skipped", "open"],
      ["open", "open"],
    ]);
  });

  it.each([
    ["a self mark", own(), [marked("09:05:00")], "done", at("09:05:00"), null],
    ["a full opening of meeting 1", own(1), [shownFull("09:05:00")], "done", at("09:05:00"), null],
    ["a glance of meeting 1", own(1), [shownGlance("09:05:00")], "open", null, null],
    ["a full opening of meeting 2", own(2), [shownFull("09:05:00")], "open", null, null],
    ["an answer", own(), [answered("09:05:00")], "answered", null, null],
    ["a skipped question", own(), [promptSkipped("09:05:00")], "skipped", at("09:05:00"), "owner"],
    ["a mark that it does not apply", own(), [notApplicable("09:05:00")], "not_applicable", at("09:05:00"), null],
    [
      "done before not applicable",
      own(1),
      [shownFull("09:05:00"), notApplicable("09:06:00")],
      "done",
      at("09:05:00"),
      null,
    ],
    [
      "not applicable before skipped",
      own(),
      [promptSkipped("09:05:00"), notApplicable("09:06:00")],
      "not_applicable",
      at("09:06:00"),
      null,
    ],
  ])("reads an own item from %s", (_, item, history, state, when, cause) => {
    expect(first([started([item])], history)).toEqual({ item, state, at: when, cause });
  });

  it("reads a skip of the study log, before an answer", () => {
    const log = [started([own()]), skipped("09:06:00", "unread")];
    expect(first(log, [answered("09:05:00")])).toMatchObject({
      state: "skipped",
      at: at("09:06:00"),
      cause: "unread",
    });
  });

  it("matches the unit without case", () => {
    expect(first([started([own()])], [marked("09:05:00", { unit: "Octo/Widgets#7" })])?.state).toBe("done");
  });

  it.each([
    ["a review", marked("09:05:00", { session: null })],
    ["another session", marked("09:05:00", { session: "2026-12-25-2" })],
    ["another unit", marked("09:05:00", { unit: "octo/widgets#8" })],
    ["another card", marked("09:05:00", { card: RETRY })],
  ])("takes nothing from an event of %s", (_, event) => {
    expect(first([started([own()])], [event])?.state).toBe("open");
  });

  it.each([
    ["an answer", [caseAnswered("09:05:00")], "answered", null],
    ["a self mark", [caseAnswered("09:05:00"), caseMarked("09:06:00")], "done", null],
    ["a skip", [caseSkipped("09:05:00")], "skipped", "owner"],
    ["a skip after an answer", [caseAnswered("09:05:00"), skipped("09:06:00", "owner")], "skipped", "owner"],
    ["a case that is gone", [skipped("09:05:00", "gone")], "skipped", "gone"],
  ])("reads a case from %s", (_, events, state, cause) => {
    expect(first([started([caseItem]), ...events])).toMatchObject({ state, cause });
  });

  it("keeps sessions apart and in start order", () => {
    const sessions = studySessions(
      [started([own()], "12:00:00", "2026-12-25-2"), started([caseItem]), ended("09:30:00")],
      [],
    );
    expect(sessions.map(({ id, endedAt }) => [id, endedAt])).toEqual([
      [SESSION, at("09:30:00")],
      ["2026-12-25-2", null],
    ]);
  });
});

describe("settled, over and completed", () => {
  const two = started([own(), caseItem]);
  const skipSecond = skipped("09:10:00", "gone", 1);

  it("settles an item that is neither open nor answered", () => {
    const items = only([two, skipSecond], [answered("09:05:00")]).items;
    expect(items.map(isSettled)).toEqual([false, true]);
  });

  it.each([
    [
      "all done",
      [two, study("case_self_marked", "09:10:00", { ...caseFields, item: 1, cardVersion: 1, points: {} })],
      [marked("09:05:00")],
      true,
      DAY,
    ],
    ["one done and the rest skipped", [two, skipSecond], [marked("09:05:00")], true, DAY],
    ["all skipped", [two, skipped("09:05:00", "owner"), skipSecond], [], true, null],
    ["one open and ended", [two, ended("09:20:00")], [marked("09:05:00")], true, null],
    ["one open", [two], [marked("09:05:00")], false, null],
  ])("says when a session with %s is over and completed", (_, log, history, over, day) => {
    const session = only(log, history);
    expect(isOver(session)).toBe(over);
    expect(completedOn(session)).toBe(day);
  });

  it("takes the day of the last settling event", () => {
    const log = [two, skipped("23:55:00", "owner", 1)];
    expect(completedOn(only(log, [marked("00:10:00", { day: "2026-12-26" })]))).toBe("2026-12-26");
  });
});

describe("runningSession", () => {
  const sessions = (...more: StudyEvent[]) => studySessions([started([caseItem]), ...more], []);

  it("gives the last session that is not over, for 12 hours", () => {
    expect(runningSession(sessions(), at("20:59:00"))?.id).toBe(SESSION);
    expect(runningSession(sessions(), at("21:00:00"))).toBeNull();
  });

  it("gives none after the end or when every item is settled", () => {
    expect(runningSession(sessions(ended("09:05:00")), at("09:06:00"))).toBeNull();
    expect(runningSession(sessions(caseSkipped("09:05:00")), at("09:06:00"))).toBeNull();
    expect(runningSession([], at("09:06:00"))).toBeNull();
  });
});

describe("StudyAction", () => {
  const where = { session: SESSION, item: 0 };
  const actions = [
    { action: "start" },
    { action: "show", ...where },
    { action: "skip_item", ...where },
    { action: "step", ...where, step: { action: "open_card", card: CARD } },
    { action: "answer_case", ...where, words: "a\nb" },
    { action: "mark_case", ...where, ticked: ["a"] },
    { action: "end", session: SESSION },
  ];

  it("takes each action and no other field", () => {
    for (const action of actions) {
      expect(StudyAction.parse(action)).toEqual(action);
      expect(StudyAction.safeParse({ ...action, extra: 1 }).success).toBe(false);
    }
  });

  it.each([
    { action: "answer_case", ...where, words: "  " },
    { action: "show", session: SESSION, item: -1 },
    { action: "show", session: "", item: 0 },
    { action: "close", session: SESSION },
    { action: "step", ...where, step: { action: "open_card" } },
  ])("refuses %o", (action) => {
    expect(StudyAction.safeParse(action).success).toBe(false);
  });
});

const card = (id: string, title: string): Card => ({
  id,
  title,
  glance: "glance",
  version: 1,
  status: "draft",
  wave: 1,
  license: "CC-BY-4.0",
  apply: "apply",
  points: [],
  sources: [],
  problem: [],
  notWhen: [],
  check: [],
});

const CARDS = new Map([
  [CARD, card(CARD, "Who finds out?")],
  [RETRY, card(RETRY, "Which errors?")],
]);

const CASE: PublicCase = {
  id: "note-lookup",
  card: RETRY,
  repo: "octo/notes",
  pr: 31,
  headSha: "a".repeat(40),
  path: "src/notes.ts",
  line: 7,
  side: "new",
  decision: "decision",
  look: "look",
  limits: null,
  license: "MIT",
};

const emptyPlan = { items: [], due: 0, waiting: [] };

function viewOf(session: StudySession | null, history: readonly HistoryEvent[] = []) {
  return studyView({ plan: emptyPlan, off: false, session, history, cards: CARDS, cases: [CASE] });
}

describe("studyView", () => {
  it("lists the plan and what waits", () => {
    const plan = { items: [own(), caseItem], due: 1, waiting: [{ card: CARD, dueOn: "2026-12-24" }] };
    expect(studyView({ plan, off: false, session: null, history: [], cards: CARDS, cases: [CASE] })).toEqual({
      off: false,
      due: 1,
      waiting: ["Who finds out? Due since 2026-12-24. It waits for another closed change of yours with this decision."],
      next: [
        { kind: "own", title: "Who finds out?", place: "src/session.ts (octo/widgets#7)", reason: "why this one" },
        { kind: "case", title: "Which errors?", place: "octo/notes#31", reason: "Extra practice." },
      ],
      session: null,
    });
    expect(studyView({ plan: emptyPlan, off: true, session: null, history: [], cards: CARDS, cases: [] }).off).toBe(
      true,
    );
  });

  const extra = " Extra practice: no card moved forward.";

  it.each([
    ["a first meeting", own(1), [], [shownFull("09:05:00")], "Card opened."],
    ["an answered meeting", own(), [], [answered("09:05:00"), marked("09:06:00")], "Answer and points recorded."],
    ["a meeting with no question", own(), [], [marked("09:06:00")], "Points recorded."],
    ["an answer without points", own(), [], [answered("09:05:00")], "Answer recorded, points not saved."],
    ["a skip", own(), [], [promptSkipped("09:05:00")], "Skipped."],
    ["code that was not read", own(), [skipped("09:05:00", "unread")], [], "Not shown: the code could not be read."],
    ["code that is gone", own(), [skipped("09:05:00", "gone")], [], "Not shown: the code is no longer available."],
    [
      "a meeting held in review",
      own(),
      [skipped("09:05:00", "changed")],
      [],
      "Not shown: this card changed after the session started, so it is not asked here.",
    ],
    ["a mark that it does not apply", own(), [], [notApplicable("09:05:00")], "Marked not applicable."],
    ["nothing", own(), [], [], "Not reached."],
    [
      "a marked case",
      caseItem,
      [caseAnswered("09:05:00"), caseMarked("09:06:00")],
      [],
      `Answer and points recorded.${extra}`,
    ],
    ["an answered case", caseItem, [caseAnswered("09:05:00")], [], `Answer recorded, points not saved.${extra}`],
    ["a skipped case", caseItem, [caseSkipped("09:05:00")], [], "Skipped."],
  ])("states the fact after %s", (_, item, log, history, fact) => {
    const session = only([started([item]), ...log], history);
    const line = viewOf(session, history).session?.items[0];
    expect(line?.fact).toBe(fact);
    expect(line?.fact).not.toMatch(/\d+ of \d+|score|learned|fail/i);
  });

  it("does not take an answer of a review for this session", () => {
    const history = [answered("09:05:00", { session: null }), marked("09:06:00")];
    expect(viewOf(only([started([own()])], history), history).session?.items[0]?.fact).toBe("Points recorded.");
  });

  it("says whether the session is over", () => {
    expect(viewOf(only([started([own()])])).session).toMatchObject({ id: SESSION, over: false });
    expect(viewOf(only([started([own()]), ended("09:05:00")])).session?.over).toBe(true);
  });

  it("has one sentence for each cause that is not the owner's", () => {
    expect(Object.keys(UNREAD_TEXTS).sort()).toEqual(["changed", "gone", "unread"]);
    for (const text of Object.values(UNREAD_TEXTS)) expect(text).toMatch(/^[^.]+\.$/);
  });
});
