import { describe, expect, it } from "vitest";
import type { CardAction } from "./card-actions.js";
import type { Card } from "./card-file.js";
import { matchCards, type CardMatch } from "./card-match.js";
import { foldCards, promptsOn, type HistoryEvent } from "./card-state.js";
import { cardsView, type EarlierHunk } from "./card-steps.js";
import * as fixtures from "./cards.fixtures.js";
import { hunkKey, parseFile } from "./diff.js";
import type { PublicCase } from "./public-case.js";
import { RecordEvent, type PartKey } from "./record.js";
import { parseRulePack } from "./rules.js";
import { caseView, ownShown, ownSituation, ownStep, stillOffered, studyMatch } from "./study-item.js";
import type { StudyOwnItem } from "./study-record.js";
import type { ChangedFile } from "./types.js";

const { CARD, localTime } = fixtures;

const RULE = "errors-empty-catch";
const NOT_MATCHED =
  "this rule matched when the change was recorded, but the code shown here alone does not match it";
const SESSION = "2026-12-25-1";
const FOLDER = "/records/widgets";
const NOW = localTime("2026-12-25");

const PACK = parseRulePack({
  rules: [
    {
      id: RULE,
      area: CARD,
      label: "Confirmed",
      reason: "A catch does nothing with the failure",
      exts: ["ts"],
      addedLine: "\\bcatch\\b\\s*(?:\\([^)]*\\))?\\s*\\{\\s*\\}|\\.catch\\(\\s*\\(\\)\\s*=>\\s*\\{\\s*\\}\\s*\\)",
    },
  ],
});

const LOGIN_PATCH = [
  "@@ -1,2 +1,7 @@",
  ' export const AUDIT_CHANNEL = "audit";',
  " ",
  "+export async function recordSignIn(userId: string): Promise<void> {",
  "+  try {",
  '+    await auditClient.write({ kind: "sign-in", userId });',
  "+  } catch {}",
  "+}",
].join("\n");

const LOGOUT_PATCH = [
  "@@ -1,2 +1,7 @@",
  ' export const AUDIT_CHANNEL = "audit";',
  " ",
  "+export async function forgetDevice(deviceId: string): Promise<string> {",
  "+  const key = `device:${deviceId}`;",
  "+  await deviceStore.remove(key).catch(() => {});",
  "+  return key;",
  "+}",
].join("\n");

const TWICE_PATCH = [
  "@@ -1,0 +2,1 @@",
  "+await a().catch(() => {});",
  "@@ -40,0 +42,1 @@",
  "+await a().catch(() => {});",
].join("\n");

function file(path: string, patch: string): ChangedFile {
  return { path, previousPath: null, status: "modified", patch, additions: 1, deletions: 0 };
}

function wholeFile(path: string, patch: string): CardMatch[] {
  const files = [file(path, patch)];
  const stops = [{ id: "stop-1", title: path, hunks: files.flatMap(parseFile).map(hunkKey) }];
  return matchCards([{ pr: 22, commit: "commit-22", files, hits: [], stops }], PACK);
}

function itemFor(pr: number, path: string, patch: string, meeting: 1 | 2 | 3 = 2, at = 0): StudyOwnItem {
  const hunk = parseFile(file(path, patch))[at];
  if (!hunk) throw new Error("no hunk");
  const { contentHash, occurrence, newRange } = hunk;
  return {
    kind: "own",
    card: CARD,
    meeting,
    rule: RULE,
    label: "Confirmed",
    unit: `octo/widgets#${pr}`,
    commit: `commit-${pr}`,
    part: { pr, path, contentHash, occurrence },
    range: newRange,
    why: meeting === 1 ? "new" : "due",
    reason: "why this one",
  };
}

const login = itemFor(21, "src/auth/login.ts", LOGIN_PATCH, 1);
const logout = itemFor(22, "src/auth/logout.ts", LOGOUT_PATCH);

const OTHER_CARD = "timeout-on-outbound-call";

const CARD_FILE: Card = {
  id: CARD,
  title: "title of the card",
  glance: "glance of the card",
  version: 1,
  status: "draft",
  wave: 1,
  license: "CC-BY-4.0",
  apply: "apply of the card",
  points: [
    { id: "a", text: "point a text" },
    { id: "b", text: "point b text" },
  ],
  sources: [{ title: "source", url: "https://example.com/source" }],
  problem: [{ kind: "paragraph", content: [{ kind: "text", text: "problem text" }] }],
  notWhen: [{ kind: "paragraph", content: [{ kind: "text", text: "not when text" }] }],
  check: [{ kind: "paragraph", content: [{ kind: "text", text: "check text" }] }],
};

const CARDS = new Map([CARD, OTHER_CARD].map((id) => [id, { ...CARD_FILE, id }]));

function reviewEvent(item: StudyOwnItem, type: string, day: string, extra: object): HistoryEvent {
  const event = RecordEvent.parse({
    type,
    at: localTime(day),
    unit: item.unit,
    commit: item.commit,
    ...item.part,
    range: item.range,
    card: item.card,
    ...extra,
  });
  return { folder: FOLDER, event };
}

const fullOpening = (item: StudyOwnItem, day: string) =>
  reviewEvent(item, "card_shown", day, {
    cardVersion: 1,
    rule: RULE,
    label: "Confirmed",
    meeting: 1,
    view: "full",
    why: "new",
  });

const MET = [
  reviewEvent(login, "card_matched", "2026-12-21", { rule: RULE, label: "Confirmed" }),
  fullOpening(login, "2026-12-21"),
];

interface Options {
  promptCap?: number;
  guess?: boolean;
  earlier?: EarlierHunk;
  folder?: string;
  pack?: typeof PACK;
  history?: HistoryEvent[];
}

function study(item: StudyOwnItem, patch: string, before: readonly HistoryEvent[], options: Options = {}) {
  const { promptCap = 2, guess = true, folder = FOLDER } = options;
  const teaching = { teaching: true, promptCap, gapDays: [3, 7] as const, guess, activeCards: [] };
  const history = options.history ?? [...before];
  const match = studyMatch(item, patch, options.pack ?? PACK);

  const situation = () => {
    const states = foldCards(history, teaching.gapDays);
    const anchor = states.get(item.card)?.anchor;
    const earlier: EarlierHunk | null =
      options.earlier ??
      (item.meeting === 2 && anchor ? { state: "shown", earlier: anchor.earlier, text: LOGIN_PATCH } : null);
    return ownSituation({
      session: SESSION,
      item,
      match,
      folder,
      history,
      cards: CARDS,
      states,
      earlier,
      teaching,
    });
  };

  const record = (events: readonly RecordEvent[]) => {
    for (const event of events) history.push({ folder, event: RecordEvent.parse(event) });
    return events;
  };

  return {
    history,
    situation,
    view: () => cardsView(situation()),
    show: () => record(ownShown(situation(), SESSION, NOW)),
    send: (action: CardAction) => {
      const step = ownStep(situation(), SESSION, action, NOW);
      if (step.ok) record(step.events);
      return step;
    },
    state: () => foldCards(history, teaching.gapDays).get(item.card),
  };
}

const answer = { action: "answer_card", card: CARD, words: "both drop the error" } satisfies CardAction;
const open = { action: "open_card", card: CARD } satisfies CardAction;
const markAll = { action: "self_mark", card: CARD, ticked: ["a", "b"] } satisfies CardAction;
const markOne = { action: "self_mark", card: CARD, ticked: ["a"] } satisfies CardAction;

const types = (events: readonly RecordEvent[]) => events.map((event) => event.type);
const sessionsOf = (events: readonly RecordEvent[]) =>
  events.map((event) => ("session" in event ? event.session : undefined));

describe("studyMatch", () => {
  it("gives the match of the whole file from the text of the hunk", () => {
    const [match] = wholeFile(logout.part.path, LOGOUT_PATCH);
    if (!match) throw new Error("no match");
    const found = studyMatch(logout, LOGOUT_PATCH, PACK);
    const { card, rule, label, reason, side, line, text } = match;
    expect(found).toMatchObject({ card, rule, label, reason, side, line, text });
    expect(found).toMatchObject({ part: logout.part, range: logout.range, commit: "commit-22" });
  });

  it("keeps the occurrence of the item", () => {
    const item = itemFor(22, "src/a.ts", TWICE_PATCH, 2, 1);
    const hunkText = TWICE_PATCH.slice(TWICE_PATCH.lastIndexOf("@@ -40"));
    expect(item.part.occurrence).toBe(1);
    expect(studyMatch(item, hunkText, PACK)).toMatchObject({ part: item.part, line: 42 });
  });

  it("does not say that the rule is gone when it matched the old path of a renamed file", () => {
    const byOldPath = parseRulePack({
      rules: [{ id: RULE, area: CARD, label: "Confirmed", reason: "The old path", paths: ["old/**"] }],
    });
    const renamed = { ...file(logout.part.path, LOGOUT_PATCH), previousPath: "old/logout.ts", status: "renamed" as const };
    const stops = [{ id: "stop-1", title: renamed.path, hunks: parseFile(renamed).map(hunkKey) }];
    const layer = { pr: 22, commit: "commit-22", files: [renamed], hits: [], stops };
    expect(matchCards([layer], byOldPath)).toMatchObject([{ card: CARD, rule: RULE }]);
    expect(studyMatch(logout, LOGOUT_PATCH, byOldPath).reason).toBe(NOT_MATCHED);
  });

  it("names the file only when the rules no longer match", () => {
    expect(studyMatch(logout, LOGOUT_PATCH, parseRulePack({ rules: [] }))).toMatchObject({
      card: CARD,
      rule: RULE,
      label: "Confirmed",
      side: "file",
      line: 0,
      text: "",
      reason: NOT_MATCHED,
      part: logout.part,
      range: logout.range,
      commit: "commit-22",
    });
  });
});

describe("a meeting in study", () => {
  it("goes through meeting 2 by the rules of review", () => {
    const item = study(logout, LOGOUT_PATCH, MET);
    expect(item.view().open).toMatchObject({ meeting: 2, view: "compare", asks: true, reason: "why this one" });
    expect(item.view()).toMatchObject({ area: null, links: [] });

    expect(types(item.show())).toEqual(["card_shown", "prompt_offered"]);
    expect(item.show()).toEqual([]);
    expect(item.send(answer).ok).toBe(true);
    expect(item.send(markAll).ok).toBe(true);

    const added = item.history.slice(MET.length).map(({ event }) => event);
    expect(types(added)).toEqual(["card_shown", "prompt_offered", "prompt_answered", "card_self_marked"]);
    expect(sessionsOf(added)).toEqual(added.map(() => SESSION));
    expect(item.state()?.stage).toBe(2);
    expect(promptsOn(item.history, "2026-12-25")).toBe(0);
    expect(item.view().open?.outcome).toBe("Meeting 2 of 3 recorded. Returns after 2026-12-31.");
  });

  it("asks and marks two cards of one unit in one session", () => {
    const met = [OTHER_CARD, CARD].map((card) => fullOpening({ ...login, card }, "2026-12-21"));
    const first = study(logout, LOGOUT_PATCH, met);
    const { history } = first;
    const second = study({ ...logout, card: OTHER_CARD }, LOGOUT_PATCH, [], { history });

    expect(types(first.show())).toEqual(["card_shown", "prompt_offered"]);
    expect(types(second.show())).toEqual(["card_shown", "prompt_offered"]);
    for (const [item, card] of [[first, CARD], [second, OTHER_CARD]] as const) {
      expect(item.send({ ...answer, card }).ok).toBe(true);
      expect(item.send({ ...markAll, card }).ok).toBe(true);
      expect(item.state()?.stage).toBe(2);
    }
  });

  it("opens the full card when a point is missing", () => {
    const item = study(logout, LOGOUT_PATCH, MET);
    item.show();
    item.send(answer);
    const step = item.send(markOne);
    expect(step.ok && types(step.events)).toEqual(["card_self_marked", "card_shown"]);
    expect(step.ok && sessionsOf(step.events)).toEqual([SESSION, SESSION]);
    expect(item.state()?.stage).toBe(1);
  });

  it("does not move the card when the full card was opened first", () => {
    const item = study(logout, LOGOUT_PATCH, MET);
    item.show();
    expect(item.send(open).ok).toBe(true);
    item.send(answer);
    item.send(markAll);
    expect(item.state()?.stage).toBe(1);
  });

  it("compares only with an earlier change in the same record folder", () => {
    const item = study(logout, LOGOUT_PATCH, MET, {
      folder: "/records/other",
    });
    expect(item.situation().earlier?.state).toBe("shown");
    expect(item.view().open?.view).toBe("closed");
    expect(item.show()[0]).toMatchObject({ type: "card_shown", view: "closed" });
  });

  it("shows no glance at meeting 3", () => {
    const item = study({ ...logout, meeting: 3 }, LOGOUT_PATCH, MET);
    expect(item.view().open).toMatchObject({ view: "closed", glance: "", asks: true });
  });

  it("asks nothing with a prompt cap of 0 and still takes a self mark", () => {
    const item = study(logout, LOGOUT_PATCH, MET, { promptCap: 0 });
    expect(item.view().open?.asks).toBe(false);
    expect(types(item.show())).toEqual(["card_shown"]);
    expect(item.send(markAll).ok).toBe(true);
    expect(item.state()?.stage).toBe(2);
  });

  it("anchors a first meeting on this hunk after a guess", () => {
    const item = study({ ...login, meeting: 1 }, LOGIN_PATCH, []);
    expect(item.view().open).toMatchObject({ view: "glance", guess: true, asks: false });
    expect(types(item.show())).toEqual(["card_shown"]);
    const step = item.send({ action: "guess", card: CARD, words: "the error is lost" });
    expect(step.ok && sessionsOf(step.events)).toEqual([SESSION, SESSION]);
    expect(item.state()).toMatchObject({ stage: 1, anchor: { earlier: { unit: login.unit, ...login.part } } });
  });

  it.each([
    ["an area answer", { action: "answer_area", area: "auth", words: "w" }],
    ["a step for another card", { action: "skip_card", card: "retry-which-errors" }],
    ["a second answer", answer],
  ] satisfies [string, CardAction][])("refuses %s", (_, action) => {
    const item = study(logout, LOGOUT_PATCH, MET);
    item.show();
    item.send(answer);
    expect(item.send(action)).toEqual({ ok: false });
  });
});

describe("stillOffered", () => {
  const offered = (item: StudyOwnItem, history: readonly HistoryEvent[]) =>
    stillOffered(item, foldCards(history, [3, 7]), NOW);

  it("holds while the meeting is due", () => {
    expect(offered(logout, MET)).toBe(true);
    expect(offered({ ...logout, meeting: 3 }, MET)).toBe(false);
    expect(offered(login, MET)).toBe(false);
  });

  it.each([
    [
      "the meeting was done in a review",
      [
        reviewEvent(logout, "card_self_marked", "2026-12-24", {
          cardVersion: 1,
          meeting: 2,
          points: { a: true, b: true },
        }),
      ],
    ],
    [
      "a gap was marked in a review",
      [
        reviewEvent(logout, "card_self_marked", "2026-12-24", {
          cardVersion: 1,
          meeting: 2,
          points: { a: true, b: false },
        }),
      ],
    ],
  ])("ends after %s", (_, after) => {
    expect(offered(logout, [...MET, ...after])).toBe(false);
  });

  it("ends when this unit becomes the unit of the last meeting", () => {
    expect(offered(logout, [MET[0]!, fullOpening(logout, "2026-12-21")])).toBe(false);
  });

  it("holds for a new card until its first opening", () => {
    expect(offered(login, [])).toBe(true);
    expect(offered(login, [fullOpening(logout, "2026-12-24")])).toBe(false);
  });
});

describe("caseView", () => {
  const each: PublicCase = {
    id: "note-lookup",
    card: CARD,
    repo: "octo/notes",
    pr: 31,
    headSha: "a".repeat(40),
    path: "src/notes.ts",
    line: 7,
    side: "new",
    decision: "secret decision",
    look: "secret look",
    limits: "secret limits",
    license: "MIT",
  };
  const view = (state: "open" | "answered" | "skipped" | "done") =>
    caseView({ each, card: CARD_FILE, text: "+code", changed: true, state, words: state === "open" ? null : "my words" });
  const hidden = ["secret decision", "secret look", "secret limits", "point a text", "point b text"];

  it("holds the question and the code, and no note, while open", () => {
    expect(view("open")).toEqual({
      title: "title of the card",
      draft: true,
      question: "apply of the card",
      repo: "octo/notes",
      pr: 31,
      url: "https://github.com/octo/notes/pull/31",
      license: "MIT",
      path: "src/notes.ts",
      commit: "a".repeat(40),
      code: "+code",
      changed: true,
      words: null,
      reveal: null,
    });
    for (const text of hidden) expect(JSON.stringify(view("open"))).not.toContain(text);
  });

  it.each(["answered", "skipped", "done"] as const)("holds every note and the saved words once %s", (state) => {
    expect(view(state).words).toBe("my words");
    for (const text of hidden) expect(JSON.stringify(view(state))).toContain(text);
  });
});
