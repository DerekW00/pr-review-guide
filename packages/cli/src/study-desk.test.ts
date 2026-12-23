import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  foldCards,
  inTimeOrder,
  parseSections,
  RecordEvent,
  type CardAction,
  type PrRef,
  type StudyAction,
  type UnitView,
} from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { servePrs, type FixturePr } from "./fixtures-runner.js";
import type { Runner } from "./gh.js";
import { createStudyDesk, type StudyDesk } from "./study-desk.js";
import { readStudyLog, studyLogPath } from "./study-log.js";
import { SECOND_CARD, withSecondCard } from "./two-cards.fixtures.js";
import { createWorkbench, type Workbench } from "./workbench.js";

const fixtures = new URL("../../../fixtures/", import.meta.url);
const CARDS = fileURLToPath(new URL("cards", fixtures));
const CASES = fileURLToPath(new URL("meetings/cases.json", fixtures));
const CARD = "errors-swallowed-failure";
const REFUSED = "This item cannot take that step now. Reload the page.";
const FIRST: PrRef = { owner: "octo", repo: "widgets", number: 21 };
const SECOND: PrRef = { owner: "octo", repo: "widgets", number: 22 };
const CHANGED = "This card changed after the session started, so it is not asked here.";
const OPENED_FIRST = "Recorded. The card was opened before the answer, so its next meeting stays the same.";
const NOT_COUNTED = "Recorded. This meeting did not count, so the card's next meeting stays the same.";
const WORDS = "both hide the failure from the caller";

function fixture(path: string): FixturePr {
  const url = new URL(`meetings/${path}.json`, fixtures);
  return { ...(JSON.parse(readFileSync(url, "utf8")) as FixturePr), comments: [] };
}

const own = [fixture("prs/first-catch"), fixture("prs/second-catch")];
const cited = [fixture("case-prs/note-lookup"), fixture("case-prs/rate-fetch")];

let calls: string[];
let compareFails: number | null;
let failsOnceAt: string | null;
let ownPrs: FixturePr[];
let casePrs: FixturePr[];
let configDir: string;
let records: string;
let casesFile: string;
let clock: Date;

beforeEach(() => {
  calls = [];
  compareFails = null;
  failsOnceAt = null;
  ownPrs = own;
  casePrs = cited;
  configDir = mkdtempSync(join(tmpdir(), "prg-desk-"));
  records = join(configDir, "records");
  casesFile = join(configDir, "cases.json");
  cpSync(CASES, casesFile);
  day(21);
  settings();
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

const run: Runner = async (args) => {
  const path = args[3] ?? "";
  calls.push(path);
  if (path.includes("/compare/")) {
    if (failsOnceAt !== null && path.includes(failsOnceAt)) {
      failsOnceAt = null;
      return { code: 1, stdout: "", stderr: "gh: failed (HTTP 500)" };
    }
    if (compareFails !== null) return { code: 1, stdout: "", stderr: `gh: failed (HTTP ${compareFails})` };
    return servePrs(ownPrs, cited)(args);
  }
  return servePrs(ownPrs, casePrs)(args);
};

function day(date: number): void {
  clock = new Date(2026, 11, date, 10);
}

function settings(values: object = {}): void {
  const recordDirs = { "octo/widgets": records };
  writeFileSync(join(configDir, "settings.json"), JSON.stringify({ recordDirs, ...values }));
}

function bench(): Workbench {
  return createWorkbench({ run, configDir, cardsDir: CARDS, now: () => clock });
}

function desk(): StudyDesk {
  return createStudyDesk({ run, configDir, cardsDir: CARDS, casesFile, now: () => clock });
}

async function openUnit(workbench: Workbench, ref: PrRef): Promise<UnitView> {
  const view = await workbench.unit(ref);
  await workbench.act(ref, { action: "opened" });
  const stopId = view.layers[0]?.stops[0]?.id;
  if (!stopId) throw new Error("the fixture has no stop");
  return workbench.act(ref, { action: "shown", pr: ref.number, stopId });
}

async function close(workbench: Workbench, ref: PrRef): Promise<void> {
  await workbench.act(ref, { action: "close", endState: "not_read_closely" });
}

async function metAndShipped(cards: readonly string[] = [CARD]): Promise<void> {
  const workbench = bench();
  await openUnit(workbench, FIRST);
  for (const card of cards) await workbench.cardAct(FIRST, { action: "open_card", card });
  await close(workbench, FIRST);
  await openUnit(workbench, SECOND);
  await close(workbench, SECOND);
  day(25);
  calls = [];
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((name) => join(dir, name))
    .filter((path) => statSync(path).isFile());
}

function events(): RecordEvent[] {
  return filesUnder(records)
    .filter((name) => name.endsWith(".jsonl"))
    .sort()
    .flatMap((name) => readFileSync(name, "utf8").split("\n"))
    .filter((line) => line !== "")
    .map((line) => RecordEvent.parse(JSON.parse(line)));
}

function studied(): RecordEvent[] {
  return events().filter((event) => "session" in event && event.session !== undefined);
}

function cardStates() {
  return foldCards(inTimeOrder(events().map((event) => ({ folder: records, event }))), [3, 7]);
}

async function logTypes(): Promise<string[]> {
  return (await readStudyLog(configDir)).map((event) => event.type);
}

function compares(): string[] {
  return calls.filter((path) => path.includes("/compare/"));
}

async function begin(study: StudyDesk): Promise<string> {
  const { view } = await study.act({ action: "start" });
  if (!view.session) throw new Error("no session");
  return view.session.id;
}

function step(session: string, item: number, taken: CardAction): StudyAction {
  return { action: "step", session, item, step: taken };
}

async function refused(study: StudyDesk, action: StudyAction): Promise<void> {
  const before = [events(), await readStudyLog(configDir)];
  await expect(study.act(action)).rejects.toMatchObject({ name: "UserError", message: REFUSED });
  expect([events(), await readStudyLog(configDir)]).toEqual(before);
}

async function meet(study: StudyDesk, session: string, item = 0, card = CARD) {
  await study.act({ action: "show", session, item });
  await study.act(step(session, item, { action: "answer_card", card, words: WORDS }));
  return study.act(step(session, item, { action: "self_mark", card, ticked: ["a", "b", "c"] }));
}

describe("view and start", () => {
  it("lists the due card and a case from files only, then fixes the list", async () => {
    await metAndShipped();
    const study = desk();
    const view = await study.view();
    expect(view).toMatchObject({ off: false, due: 1, session: null, waiting: [] });
    expect(view.next.map((line) => [line.kind, line.place])).toEqual([
      ["own", "src/auth/logout.ts (octo/widgets#22)"],
      ["case", "octo/notes#31"],
    ]);
    expect(calls).toEqual([]);

    const recorded = events();
    const started = await study.act({ action: "start" });
    expect(started.item).toBeNull();
    expect(started.view.session).toMatchObject({ id: "2026-12-25-1", over: false });
    expect(await logTypes()).toEqual(["study_started"]);
    expect(events()).toEqual(recorded);

    settings({ study: { items: 1, cases: "off" } });
    await close(bench(), FIRST);
    writeFileSync(casesFile, JSON.stringify({ license: "CC-BY-4.0", covers: "Nothing.", cases: [] }));
    const later = await study.view();
    expect(later.session?.items.map((line) => [line.kind, line.place])).toEqual([
      ["own", "src/auth/logout.ts (octo/widgets#22)"],
      ["case", "note-lookup"],
    ]);
    const removed = await study.act({ action: "show", session: "2026-12-25-1", item: 1 });
    expect(removed.item).toMatchObject({ kind: "unread", text: "The code is no longer available." });
  });

  it("gives one session for two starts, and a second desk resumes it", async () => {
    await metAndShipped();
    const study = desk();
    const [one, two] = await Promise.all([begin(study), begin(study)]);
    expect(two).toBe(one);
    expect(await begin(desk())).toBe(one);
    expect((await desk().view()).session?.id).toBe(one);
    expect(await logTypes()).toEqual(["study_started"]);
  });

  it("says when teaching is off, and starts nothing", async () => {
    await metAndShipped();
    settings({ teaching: "off" });
    await expect(desk().view()).resolves.toMatchObject({ off: true, next: [], session: null });
    await expect(desk().act({ action: "start" })).rejects.toMatchObject({ name: "UserError" });
    await expect(readStudyLog(configDir)).resolves.toEqual([]);
  });

  it("shows and takes nothing once teaching is turned off in a session", async () => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    settings({ teaching: "off" });
    const recorded = events();
    for (const action of ["show", "skip_item"] as const) {
      await expect(study.act({ action, session, item: 0 })).rejects.toMatchObject({
        name: "UserError",
        message: "Teaching is off in the settings, so there is nothing to study.",
      });
    }
    expect(events()).toEqual(recorded);
    expect(await logTypes()).toEqual(["study_started"]);
  });

  it("shows a finished session on its own day only", async () => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    await study.act({ action: "end", session });
    expect((await study.view()).session).toMatchObject({ id: session, over: true });
    day(26);
    expect((await study.view()).session).toBeNull();
  });

  it("has nothing with no closed unit and cases off", async () => {
    settings({ study: { cases: "off" } });
    await expect(desk().view()).resolves.toMatchObject({ off: false, next: [], session: null });
    await expect(desk().act({ action: "start" })).rejects.toMatchObject({ name: "UserError" });
  });

  it("refuses an unknown session and an unknown item", async () => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    await refused(study, { action: "show", session: "2026-12-25-9", item: 0 });
    await refused(study, { action: "show", session, item: 2 });
    await refused(study, { action: "end", session: "2026-12-25-9" });
  });

  it("writes one end and then only shows", async () => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    await study.act({ action: "end", session });
    const again = await study.act({ action: "end", session });
    expect(again.view.session).toMatchObject({ id: session, over: true });
    expect(await logTypes()).toEqual(["study_started", "study_ended"]);
    await refused(study, { action: "skip_item", session, item: 0 });
    const recorded = events();
    const shown = await study.act({ action: "show", session, item: 0 });
    expect(shown.item).toMatchObject({ kind: "own", state: "open" });
    expect(events()).toEqual(recorded);
  });
});

describe("a meeting on an own change", () => {
  it("shows the earlier change, records the meeting, and review reads the same stage", async () => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);

    const shown = await study.act({ action: "show", session, item: 0 });
    expect(shown.item).toMatchObject({
      kind: "own",
      index: 0,
      state: "open",
      unit: "octo/widgets#22",
      commit: own[1]?.headSha,
      card: { meeting: 2, view: "compare", asks: true, earlier: { state: "shown", pr: 21 } },
    });
    expect(shown.item?.kind === "own" && shown.item.code).toContain("forgetDevice");
    expect(studied().map((event) => event.type)).toEqual(["card_shown", "prompt_offered"]);

    const written = events();
    calls = [];
    await study.act({ action: "show", session, item: 0 });
    expect(events()).toEqual(written);

    const answered = await study.act(step(session, 0, { action: "answer_card", card: CARD, words: WORDS }));
    expect(answered.item).toMatchObject({ state: "answered", card: { words: WORDS } });
    const marked = await study.act(step(session, 0, { action: "self_mark", card: CARD, ticked: ["a", "b", "c"] }));
    expect(marked.item).toMatchObject({
      state: "done",
      card: { words: WORDS, outcome: "Meeting 2 of 3 recorded. Returns after 2026-12-31." },
    });
    expect(marked.view.session?.items[0]).toMatchObject({ state: "done", fact: "Answer and points recorded." });
    expect(calls).toEqual([]);
    const reloaded = await desk().act({ action: "show", session, item: 0 });
    expect(reloaded.item).toMatchObject({ state: "done", card: { words: WORDS } });

    expect(cardStates().get(CARD)).toMatchObject({ stage: 2, dueOn: "2027-01-01" });
    const review = await bench().unit(SECOND);
    expect(review.cards?.links).toMatchObject([{ card: CARD, note: "Returns after 2026-12-31." }]);
  });

  it("writes one of two answers sent at once", async () => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    await study.act({ action: "show", session, item: 0 });
    const answer = step(session, 0, { action: "answer_card", card: CARD, words: WORDS });
    const results = await Promise.allSettled([study.act(answer), study.act(answer)]);
    expect(results.map((each) => each.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(studied().filter((event) => event.type === "prompt_answered")).toHaveLength(1);
  });

  it.each([
    [404, "The code is no longer available.", "gone"],
    [500, "The code could not be read.", "unread"],
  ])("shows no code when the compare read gives %i, and records the skip", async (status, text, cause) => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    const recorded = events();
    compareFails = status;
    const shown = await study.act({ action: "show", session, item: 0 });
    expect(shown.item).toEqual({ kind: "unread", index: 0, state: "open", text });
    await refused(study, step(session, 0, { action: "open_card", card: CARD }));

    calls = [];
    await study.act({ action: "show", session, item: 0 });
    expect(compares().length > 0).toBe(cause === "unread");

    const skipped = await study.act({ action: "skip_item", session, item: 0 });
    expect(skipped.item).toEqual({ kind: "unread", index: 0, state: "skipped", text });
    expect((await readStudyLog(configDir)).at(-1)).toMatchObject({ type: "study_item_skipped", item: 0, cause });
    expect(events()).toEqual(recorded);

    compareFails = null;
    await study.act({ action: "end", session });
    const planned = (await desk().view()).next.map((line) => line.kind);
    expect(planned.includes("own")).toBe(cause === "unread");
  });

  it.each([
    ["an own change", 0],
    ["a case", 1],
  ])("does not take a signed-out gh for unreadable code of %s", async (_, item) => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    const recorded = events();
    compareFails = 401;
    for (const action of ["show", "skip_item"] as const) {
      await expect(study.act({ action, session, item })).rejects.toMatchObject({ name: "GhError", kind: "auth" });
    }
    expect(events()).toEqual(recorded);
    expect(await logTypes()).toEqual(["study_started"]);
  });

  it("reads the code from the PR of the part in a unit of stacked PRs", async () => {
    const [first, second] = own as [FixturePr, FixturePr];
    const patch = "@@ -1 +1,2 @@\n export const DEVICE_PAGE = 20;\n+export const DEVICE_LABEL = \"device\";";
    const file = { path: "src/labels.ts", previousPath: null, status: "modified", patch, additions: 1, deletions: 0 } as const;
    const bottom = { ...second, headBranch: "device-label", headSha: "b".repeat(40), files: [file] };
    const top = { ...second, ref: { ...SECOND, number: 23 }, baseBranch: "device-label" };
    ownPrs = [first, bottom, top];
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    const shown = await study.act({ action: "show", session, item: 0 });
    expect(shown.item).toMatchObject({ kind: "own", unit: "octo/widgets#22", card: { part: { pr: 23 } } });
    expect(calls).toContain("repos/octo/widgets/pulls/23");
    expect(calls).not.toContain("repos/octo/widgets/pulls/22");
  });

  it("asks, records and marks two cards of one unit in one session", async () => {
    ownPrs = own.map(withSecondCard);
    await metAndShipped([CARD, SECOND_CARD]);
    const study = desk();
    const { view } = await study.act({ action: "start" });
    expect(view.due).toBe(2);
    expect(view.session?.items.map((line) => line.place)).toEqual([
      "src/auth/logout.ts (octo/widgets#22)",
      "src/limits/device-22.ts (octo/widgets#22)",
      "octo/notes#31",
    ]);
    const session = view.session?.id ?? "";

    await study.act({ action: "show", session, item: 0 });
    const second = await study.act({ action: "show", session, item: 1 });
    expect(second.item).toMatchObject({ state: "open", card: { card: SECOND_CARD, asks: true, points: null } });
    expect(studied().map((event) => [event.type, "card" in event && event.card])).toEqual([
      ["card_shown", CARD],
      ["prompt_offered", CARD],
      ["card_shown", SECOND_CARD],
      ["prompt_offered", SECOND_CARD],
    ]);

    const states = [await meet(study, session, 0), await meet(study, session, 1, SECOND_CARD)];
    for (const [index, done] of states.entries()) {
      expect(done.view.session?.items[index]).toMatchObject({ state: "done", fact: "Answer and points recorded." });
    }
    expect(cardStates().get(CARD)).toMatchObject({ stage: 2, dueOn: "2027-01-01" });
    expect(cardStates().get(SECOND_CARD)).toMatchObject({ stage: 2, dueOn: "2027-01-01" });
  });

  it("takes the skip of a second card of one unit", async () => {
    ownPrs = own.map(withSecondCard);
    await metAndShipped([CARD, SECOND_CARD]);
    const study = desk();
    const session = await begin(study);
    await meet(study, session);
    await study.act({ action: "show", session, item: 1 });
    const skipped = await study.act(step(session, 1, { action: "skip_card", card: SECOND_CARD }));
    expect(skipped.item).toMatchObject({ state: "skipped" });
    expect(skipped.view.session?.items.map((line) => line.state)).toEqual(["done", "skipped", "open"]);
  });

  it.each([
    ["this change", 1],
    ["the earlier change", 0],
  ])("shows no question it did not record when %s is read only at the second try", async (_, index) => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    failsOnceAt = own[index]?.headSha ?? null;
    const failed = await study.act({ action: "show", session, item: 0 });
    expect(failsOnceAt).toBeNull();
    expect(failed.item).toMatchObject(
      index === 1 ? { kind: "unread", state: "open" } : { kind: "own", card: { earlier: { state: "unread" } } },
    );
    expect(studied()).toEqual([]);

    const shown = await study.act({ action: "show", session, item: 0 });
    expect(shown.item).toMatchObject({ kind: "own", card: { asks: true, earlier: { state: "shown" } } });
    const answered = await study.act(step(session, 0, { action: "answer_card", card: CARD, words: WORDS }));
    expect(answered.item).toMatchObject({ state: "answered" });
  });

  it.each<[string, CardAction[]]>([
    ["marked not applicable", [{ action: "card_not_applicable", card: CARD }]],
    ["opened", [{ action: "open_card", card: CARD }]],
    ["answered", [{ action: "answer_card", card: CARD, words: WORDS }]],
    [
      "met",
      [
        { action: "answer_card", card: CARD, words: WORDS },
        { action: "self_mark", card: CARD, ticked: ["a", "b", "c"] },
      ],
    ],
  ])("does not offer a meeting whose card review %s in between", async (_, steps) => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    const workbench = bench();
    await openUnit(workbench, SECOND);
    for (const taken of steps) await workbench.cardAct(SECOND, taken);
    const recorded = events();

    const shown = await study.act({ action: "show", session, item: 0 });
    expect(shown.item).toEqual({
      kind: "unread",
      index: 0,
      state: "open",
      text: CHANGED,
    });
    await refused(study, step(session, 0, { action: "answer_card", card: CARD, words: WORDS }));
    await study.act({ action: "skip_item", session, item: 0 });
    expect((await readStudyLog(configDir)).at(-1)).toMatchObject({ cause: "changed" });
    expect(events()).toEqual(recorded);
  });

  const answer: CardAction = { action: "answer_card", card: CARD, words: WORDS };
  const markAll: CardAction = { action: "self_mark", card: CARD, ticked: ["a", "b", "c"] };

  it("stops asking a shown item once review opened its card, and review says the meeting did not count", async () => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    await study.act({ action: "show", session, item: 0 });
    const workbench = bench();
    await openUnit(workbench, SECOND);
    await workbench.cardAct(SECOND, { action: "open_card", card: CARD });

    await refused(study, step(session, 0, answer));
    const shown = await study.act({ action: "show", session, item: 0 });
    expect(shown.item).toEqual({ kind: "unread", index: 0, state: "open", text: CHANGED });
    await study.act({ action: "skip_item", session, item: 0 });
    expect((await readStudyLog(configDir)).at(-1)).toMatchObject({ cause: "changed" });

    await workbench.cardAct(SECOND, answer);
    const marked = await workbench.cardAct(SECOND, markAll);
    expect(marked.cards?.open?.outcome).toBe(OPENED_FIRST);
    expect(cardStates().get(CARD)).toMatchObject({ stage: 1, dueOn: "2026-12-24" });
  });

  it("does not ask in review once a session opened the card of its open question", async () => {
    await metAndShipped();
    const asked = await openUnit(bench(), SECOND);
    expect(asked.cards?.open).toMatchObject({ meeting: 2, asks: true, state: "open" });
    day(26);
    const study = desk();
    const session = await begin(study);
    await study.act({ action: "show", session, item: 0 });
    await study.act(step(session, 0, { action: "open_card", card: CARD }));

    const workbench = bench();
    const view = await workbench.unit(SECOND);
    expect(view.cards?.open).toBeNull();
    expect(view.cards?.links).toMatchObject([{ card: CARD }]);
    const recorded = events();
    await expect(workbench.cardAct(SECOND, answer)).rejects.toMatchObject({ name: "UserError" });
    expect(events()).toEqual(recorded);

    await study.act(step(session, 0, answer));
    const marked = await study.act(step(session, 0, markAll));
    expect(marked.item).toMatchObject({ state: "done", card: { outcome: OPENED_FIRST } });
    expect(cardStates().get(CARD)).toMatchObject({ stage: 1, dueOn: "2026-12-24" });
  });

  it("counts one meeting when both sides answered, and says so on each side", async () => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    await study.act({ action: "show", session, item: 0 });
    await study.act(step(session, 0, answer));
    const workbench = bench();
    await openUnit(workbench, SECOND);
    await workbench.cardAct(SECOND, { action: "open_card", card: CARD });
    await workbench.cardAct(SECOND, answer);

    const counted = await study.act(step(session, 0, markAll));
    expect(counted.item).toMatchObject({ card: { outcome: "Meeting 2 of 3 recorded. Returns after 2026-12-31." } });
    const states = cardStates();
    expect(states.get(CARD)).toMatchObject({ stage: 2, dueOn: "2027-01-01" });
    const marked = await workbench.cardAct(SECOND, markAll);
    expect(marked.cards?.open?.outcome).toBe(NOT_COUNTED);
    expect(cardStates()).toEqual(states);
  });

  it("silences a card after two skips in a row, as review does", async () => {
    await metAndShipped();
    for (const date of [25, 26]) {
      day(date);
      const study = desk();
      const session = await begin(study);
      await study.act({ action: "show", session, item: 0 });
      const skipped = await study.act({ action: "skip_item", session, item: 0 });
      expect(skipped.item).toMatchObject({ kind: "own", state: "skipped" });
      await study.act({ action: "end", session });
    }
    expect(studied().filter((event) => event.type === "prompt_skipped")).toHaveLength(2);
    expect(await logTypes()).not.toContain("study_item_skipped");
    day(27);
    await expect(desk().view()).resolves.toMatchObject({ due: 0, waiting: [] });
    expect(cardStates().get(CARD)?.snoozedUntil).toBe("2027-01-09");
  });
});

describe("items that are settled", () => {
  it("takes not applicable once, and nothing after it on an open item", async () => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    await study.act({ action: "show", session, item: 0 });
    const before = cardStates();
    const mark = step(session, 0, { action: "card_not_applicable", card: CARD });
    const marked = await study.act(mark);
    expect(marked.item).toMatchObject({ state: "not_applicable" });
    await refused(study, mark);
    await refused(study, step(session, 0, { action: "answer_card", card: CARD, words: WORDS }));
    await refused(study, step(session, 0, { action: "self_mark", card: CARD, ticked: [] }));
    await refused(study, step(session, 0, { action: "open_card", card: CARD }));
    await refused(study, { action: "skip_item", session, item: 0 });
    expect(studied().filter((event) => event.type === "card_not_applicable")).toHaveLength(1);
    expect(cardStates()).toEqual(before);
  });

  it("opens the card of a done item, takes not applicable once and no second mark", async () => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    await meet(study, session);
    const opened = await study.act(step(session, 0, { action: "open_card", card: CARD }));
    expect(opened.item).toMatchObject({ state: "done", card: { full: expect.anything() } });
    const mark = step(session, 0, { action: "card_not_applicable", card: CARD });
    const marked = await study.act(mark);
    expect(marked.item).toMatchObject({ state: "done" });
    await refused(study, mark);
    await refused(study, step(session, 0, { action: "self_mark", card: CARD, ticked: ["a"] }));
    expect(studied().filter((event) => event.type === "card_not_applicable")).toHaveLength(1);
  });

  it("does not open a card after a skipped first meeting", async () => {
    const workbench = bench();
    await openUnit(workbench, FIRST);
    await close(workbench, FIRST);
    day(25);
    const study = desk();
    const session = await begin(study);
    const shown = await study.act({ action: "show", session, item: 0 });
    expect(shown.item).toMatchObject({ kind: "own", card: { meeting: 1, view: "glance" } });
    const skipped = await study.act({ action: "skip_item", session, item: 0 });
    expect(skipped.item).toMatchObject({ state: "skipped" });
    expect((await readStudyLog(configDir)).at(-1)).toMatchObject({ type: "study_item_skipped", cause: "owner" });
    await refused(study, step(session, 0, { action: "open_card", card: CARD }));
    await refused(study, { action: "skip_item", session, item: 0 });
    expect(cardStates().get(CARD)).toBeUndefined();
  });
});

describe("a case", () => {
  async function onCase(): Promise<{ study: StudyDesk; session: string }> {
    await metAndShipped();
    const study = desk();
    return { study, session: await begin(study) };
  }

  it("keeps the decision back until the answer, and moves no card", async () => {
    const { study, session } = await onCase();
    const recorded = events();
    const states = cardStates();
    const shown = await study.act({ action: "show", session, item: 1 });
    expect(shown.item).toMatchObject({
      kind: "case",
      index: 1,
      state: "open",
      case: { repo: "octo/notes", pr: 31, changed: false, words: null, reveal: null },
    });
    expect(JSON.stringify(shown)).not.toContain("finds a note by its id alone");
    expect(await logTypes()).toEqual(["study_started"]);
    await refused(study, { action: "mark_case", session, item: 1, ticked: [] });
    await refused(study, step(session, 1, { action: "open_card", card: CARD }));

    calls = [];
    const answered = await study.act({ action: "answer_case", session, item: 1, words: WORDS });
    expect(calls).toEqual([]);
    expect(answered.item).toMatchObject({
      state: "answered",
      case: { words: WORDS, reveal: { decision: "The new lookup finds a note by its id alone." } },
    });
    const reloaded = await desk().act({ action: "show", session, item: 1 });
    expect(reloaded.item).toMatchObject({ state: "answered", case: { words: WORDS } });
    await refused(study, { action: "answer_case", session, item: 1, words: WORDS });
    await refused(study, { action: "mark_case", session, item: 1, ticked: ["no-such-point"] });

    const reveal = answered.item?.kind === "case" ? answered.item.case.reveal : null;
    const ticked = reveal?.points.map((point) => point.id) ?? [];
    const marked = await study.act({ action: "mark_case", session, item: 1, ticked });
    expect(marked.item).toMatchObject({ state: "done", case: { words: WORDS } });
    expect(marked.view.session?.items[1]?.fact).toBe(
      "Answer and points recorded. Extra practice: no card moved forward.",
    );
    expect(await logTypes()).toEqual(["study_started", "case_answered", "case_self_marked"]);
    expect((await readStudyLog(configDir)).at(-1)).toMatchObject({
      case: "note-lookup",
      card: "authz-which-rows",
      commit: "31".repeat(20),
      points: Object.fromEntries(ticked.map((id) => [id, true])),
    });
    expect(events()).toEqual(recorded);
    expect(cardStates()).toEqual(states);
    await refused(study, { action: "skip_item", session, item: 1 });
  });

  it("records a skip of an open case and then shows the decision", async () => {
    const { study, session } = await onCase();
    await study.act({ action: "show", session, item: 1 });
    const skipped = await study.act({ action: "skip_item", session, item: 1 });
    expect(skipped.item).toMatchObject({ state: "skipped", case: { words: null, reveal: expect.anything() } });
    expect(await logTypes()).toEqual(["study_started", "case_skipped"]);
  });

  it("records a skip of an answered case as the owner's", async () => {
    const { study, session } = await onCase();
    await study.act({ action: "answer_case", session, item: 1, words: WORDS });
    await study.act({ action: "skip_item", session, item: 1 });
    expect((await readStudyLog(configDir)).at(-1)).toMatchObject({ type: "study_item_skipped", cause: "owner" });
  });

  it("says when the PR moved on since the case was written", async () => {
    const { study, session } = await onCase();
    casePrs = [{ ...(cited[0] as FixturePr), headSha: "f".repeat(40) }, cited[1] as FixturePr];
    const shown = await study.act({ action: "show", session, item: 1 });
    expect(shown.item).toMatchObject({ case: { changed: true, commit: "31".repeat(20) } });
  });

  it("shows nothing of a repository that turned private", async () => {
    const { study, session } = await onCase();
    casePrs = [{ ...(cited[0] as FixturePr), isPrivate: true }, cited[1] as FixturePr];
    const shown = await study.act({ action: "show", session, item: 1 });
    expect(shown.item).toEqual({ kind: "unread", index: 1, state: "open", text: "The code is no longer available." });
    await refused(study, { action: "answer_case", session, item: 1, words: WORDS });
    await study.act({ action: "skip_item", session, item: 1 });
    expect((await readStudyLog(configDir)).at(-1)).toMatchObject({ cause: "gone" });
  });

  it("reads a case again after a failure that may pass", async () => {
    const { study, session } = await onCase();
    compareFails = 500;
    const failed = await study.act({ action: "show", session, item: 1 });
    expect(failed.item).toMatchObject({ kind: "unread", text: "The code could not be read." });
    compareFails = null;
    const shown = await study.act({ action: "show", session, item: 1 });
    expect(shown.item).toMatchObject({ kind: "case" });
  });
});

describe("what a session writes", () => {
  it("holds no changed line of any PR", async () => {
    await metAndShipped();
    const study = desk();
    const session = await begin(study);
    await meet(study, session);
    await study.act({ action: "show", session, item: 1 });
    await study.act({ action: "answer_case", session, item: 1, words: WORDS });

    const lines = [...own, ...cited]
      .flatMap((pr) => pr.files)
      .flatMap((file) => parseSections(file.patch ?? ""))
      .flatMap((section) => [...section.added, ...section.removed])
      .map((line) => line.text.trim())
      .filter((line) => line.length >= 12);
    expect(lines.length).toBeGreaterThan(8);
    const written = [studyLogPath(configDir), ...filesUnder(records)].map((file) => readFileSync(file, "utf8"));
    for (const content of written) for (const line of lines) expect(content).not.toContain(line);
  });
});
