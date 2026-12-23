import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  hunkTexts,
  inTimeOrder,
  promptsOn,
  RecordEvent,
  StudyEvent,
  type CardAction,
  type PrInfo,
  type PublicCase,
  type StudyAction,
  type StudyReply,
  type StudyView,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changedLines, fakeGh, leakedLines, prg, repo, startServed, type Served } from "./served.fixtures.js";
import { SECOND_CARD, withSecondCard } from "./two-cards.fixtures.js";

const FIRST = "octo/widgets#21";
const SECOND = "octo/widgets#22";
const CARD = "errors-swallowed-failure";
const MEETINGS = "fixtures/meetings";
const AREA_WORDS = "it decides who may sign in";
const CARD_WORDS = "each one hides a failed call";
const CASE_WORDS = "nothing ties the note to a space";
const FORBIDDEN = /\bLGTM\b|\blearned\b|\bapprov|\bscore\b|\d\s*%/i;
const EXTRA = " Extra practice: no card moved forward.";

let root: string;
let config: string;
let records: string;
let marker: string;
let env: NodeJS.ProcessEnv;
let served: Served | undefined;
let fixtures: string;
let responses: string[];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prg-study-e2e-"));
  config = join(root, "config");
  records = join(config, "records");
  fixtures = MEETINGS;
  responses = [];
  mkdirSync(config);
  writeFileSync(join(config, "settings.json"), JSON.stringify({ recordDirs: { "octo/widgets": records } }));
  ({ env, marker } = fakeGh(root));
});

afterEach(async () => {
  await served?.stop();
  served = undefined;
  rmSync(root, { recursive: true, force: true });
});

function at(date: number): string {
  return new Date(2026, 11, date, 10).toISOString();
}

async function start(command: "open" | "study", date: number, ref: readonly string[] = []): Promise<Served> {
  await served?.stop();
  const cases = join(MEETINGS, "cases.json");
  const options = ["--fixtures", fixtures, "--cards", "fixtures/cards", "--cases", cases];
  served = await startServed(command, [...ref, ...options, "--now", at(date), "--config-dir", config], env);
  return served;
}

async function body<T>(response: Response): Promise<T> {
  const text = await response.text();
  responses.push(text);
  expect(response.status, text).toBe(200);
  return JSON.parse(text) as T;
}

async function review(ref: string, date: number) {
  const running = await start("open", date, [ref]);
  const act = async (action: UnitAction) => body<UnitView>(await running.post("/api/unit/actions", { ref, action }));
  const card = async (action: CardAction) => body<UnitView>(await running.post("/api/unit/cards", { ref, action }));
  const loaded = await body<UnitView>(await running.get(`/api/unit?ref=${encodeURIComponent(ref)}`));
  await act({ action: "opened" });
  for (const layer of loaded.layers) {
    for (const stop of layer.stops) await act({ action: "shown", pr: layer.ref.number, stopId: stop.id });
  }
  const parts = loaded.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks.map((hunk) => hunk.part)));
  return { act, card, parts };
}

async function study(date: number) {
  const running = await start("study", date);
  const act = async (action: StudyAction) => body<StudyReply>(await running.post("/api/study/actions", { action }));
  return {
    url: running.url,
    act,
    view: async () => body<StudyView>(await running.get("/api/study")),
    begin: async () => {
      const { view } = await act({ action: "start" });
      if (!view.session) throw new Error("no session");
      return view.session.id;
    },
    meet: async (session: string, item: number, card: string) => {
      await act({ action: "step", session, item, step: { action: "answer_card", card, words: CARD_WORDS } });
      const ticked = ["a", "b", "c"];
      return act({ action: "step", session, item, step: { action: "self_mark", card, ticked } });
    },
  };
}

async function today(date: number): Promise<{ promptCompleted: boolean; studyCompleted: boolean }> {
  const out = await prg(["today", "--now", at(date), "--config-dir", config], env);
  responses.push(out);
  return JSON.parse(out) as { promptCompleted: boolean; studyCompleted: boolean };
}

function eventsIn(number: number): RecordEvent[] {
  return readFileSync(join(records, `octo__widgets__${number}.jsonl`), "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => RecordEvent.parse(JSON.parse(line)));
}

function studyTypes(): string[] {
  return readFileSync(join(config, "study.ndjson"), "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => StudyEvent.parse(JSON.parse(line)).type);
}

function prompts(): number[] {
  const history = inTimeOrder([21, 22].flatMap(eventsIn).map((event) => ({ folder: records, event })));
  return ["2026-12-21", "2026-12-25"].map((day) => promptsOn(history, day));
}

function json<T>(path: string): T {
  return JSON.parse(readFileSync(resolve(repo, path), "utf8")) as T;
}

function hunksOf(path: string): string[] {
  const [file] = json<PrInfo>(join(MEETINGS, path)).files;
  return file ? hunkTexts(file) : [];
}

function expectCleanOutput(): void {
  const lines = [...changedLines(fixtures), ...changedLines(MEETINGS, "case-prs")];
  expect(lines.length).toBeGreaterThan(8);
  const written = readdirSync(config, { recursive: true, encoding: "utf8" })
    .map((name) => join(config, name))
    .filter((path) => statSync(path).isFile());
  expect(written.length).toBeGreaterThan(3);
  for (const path of written) {
    const content = readFileSync(path, "utf8");
    expect(leakedLines(content, lines), path).toEqual([]);
    expect(content, path).not.toMatch(FORBIDDEN);
  }
  for (const response of responses) expect(response).not.toMatch(FORBIDDEN);
  expect(existsSync(marker)).toBe(false);
}

describe("study sessions with the built tool", () => {
  it("holds a due meeting and a case, then a skipped case", async () => {
    const first = await review(FIRST, 21);
    await first.card({ action: "answer_area", area: "auth", words: AREA_WORDS });
    const opened = await first.card({ action: "open_card", card: CARD });
    expect(opened.cards?.open?.full?.points).toHaveLength(3);
    for (const part of first.parts) await first.act({ action: "mark", part, mark: "explained" });
    expect((await first.act({ action: "close", endState: "can_explain" })).endState).toBe("can_explain");
    const second = await review(SECOND, 21);
    await second.act({ action: "close", endState: "not_read_closely" });

    expect(await today(25)).toMatchObject({ studyCompleted: false, promptCompleted: false });
    const promptsBefore = prompts();
    const recordsBefore = [eventsIn(21), eventsIn(22)] as const;

    const running = await study(25);
    expect(running.url.href).toMatch(/&study$/);
    const planned = await running.view();
    expect(planned).toMatchObject({ off: false, due: 1, session: null });
    expect(planned.next).toMatchObject([
      {
        kind: "own",
        place: `src/auth/logout.ts (${SECOND})`,
        reason: "Due: you read this card on 2026-12-21 at src/auth/login.ts (#21). Meeting 2 of 3.",
      },
      { kind: "case", place: "octo/notes#31" },
    ]);

    const session = await running.begin();
    const shown = await running.act({ action: "show", session, item: 0 });
    expect(shown.item).toMatchObject({
      kind: "own",
      code: hunksOf("prs/second-catch.json")[0],
      card: {
        view: "compare",
        earlier: { state: "shown", pr: 21, text: hunksOf("prs/first-catch.json")[0] },
      },
    });
    const marked = await running.meet(session, 0, CARD);
    expect(marked.item).toMatchObject({
      state: "done",
      card: { words: CARD_WORDS, outcome: "Meeting 2 of 3 recorded. Returns after 2026-12-31." },
    });

    const [cited, other] = hunksOf("case-prs/note-lookup.json");
    const caseShown = await running.act({ action: "show", session, item: 1 });
    expect(caseShown.item).toMatchObject({ kind: "case", state: "open", case: { code: cited, reveal: null } });
    expect(other).toBeTruthy();
    expect(JSON.stringify(caseShown)).not.toContain("auditTitleChange");

    const whileOpen = responses.length;
    const answered = await running.act({ action: "answer_case", session, item: 1, words: CASE_WORDS });
    const note = json<{ cases: PublicCase[] }>(join(MEETINGS, "cases.json")).cases[0];
    const { decision, look, limits } = note ?? {};
    expect(answered.item).toMatchObject({ state: "answered", case: { words: CASE_WORDS, reveal: { decision, look, limits } } });
    const points = answered.item?.kind === "case" ? (answered.item.case.reveal?.points ?? []) : [];
    expect(points.length).toBeGreaterThan(0);
    const kept = [decision, look, limits, ...points.map((point) => point.text)];
    for (const response of responses.slice(0, whileOpen)) {
      for (const text of kept) expect(response).not.toContain(text);
    }

    await running.act({ action: "mark_case", session, item: 1, ticked: points.map((point) => point.id) });
    const ended = await running.act({ action: "end", session });
    expect(ended.view.session?.over).toBe(true);
    expect(ended.view.session?.items.map((line) => line.fact)).toEqual([
      "Answer and points recorded.",
      `Answer and points recorded.${EXTRA}`,
    ]);

    expect(await today(25)).toMatchObject({ studyCompleted: true, promptCompleted: false });
    expect(await today(26)).toMatchObject({ studyCompleted: false });
    expect(prompts()).toEqual(promptsBefore);

    const again = await study(25);
    const resumed = await again.view();
    expect(resumed).toMatchObject({ due: 0, session: { id: session, over: true } });
    expect(resumed.next.map((line) => line.place)).toEqual(["octo/rates#32"]);
    const reread = await again.act({ action: "show", session, item: 1 });
    expect(reread.item).toMatchObject({ state: "done", case: { words: CASE_WORDS } });
    const next = await again.begin();
    expect(next).not.toBe(session);
    await again.act({ action: "show", session: next, item: 0 });
    const skipped = await again.act({ action: "skip_item", session: next, item: 0 });
    expect(skipped.item).toMatchObject({ kind: "case", state: "skipped" });
    await again.act({ action: "end", session: next });
    expect((await (await study(25)).view()).next).toEqual([]);

    expect(studyTypes()).toEqual([
      "study_started",
      "case_answered",
      "case_self_marked",
      "study_ended",
      "study_started",
      "case_skipped",
      "study_ended",
    ]);
    expect(eventsIn(21)).toEqual(recordsBefore[0]);
    const all = eventsIn(22);
    expect(all.slice(0, recordsBefore[1].length)).toEqual(recordsBefore[1]);
    expect(
      all.slice(recordsBefore[1].length).map((event) => [event.type, "session" in event ? event.session : null]),
    ).toEqual([
      ["card_shown", session],
      ["prompt_offered", session],
      ["prompt_answered", session],
      ["card_self_marked", session],
    ]);
    expectCleanOutput();
  });

  it("asks and records two due cards of one unit", async () => {
    fixtures = join(root, "fixtures");
    cpSync(join(repo, MEETINGS), fixtures, { recursive: true });
    for (const name of ["first-catch", "second-catch"]) {
      const path = join(fixtures, "prs", `${name}.json`);
      writeFileSync(path, JSON.stringify(withSecondCard(json<PrInfo>(path))));
    }
    const first = await review(FIRST, 21);
    for (const card of [CARD, SECOND_CARD]) await first.card({ action: "open_card", card });
    await first.act({ action: "close", endState: "not_read_closely" });
    const second = await review(SECOND, 21);
    await second.act({ action: "close", endState: "not_read_closely" });
    const before = eventsIn(22).length;

    const running = await study(25);
    const planned = await running.view();
    expect(planned.due).toBe(2);
    expect(planned.next.map((line) => line.place)).toEqual([
      `src/auth/logout.ts (${SECOND})`,
      `src/limits/device-22.ts (${SECOND})`,
      "octo/notes#31",
    ]);
    const session = await running.begin();
    for (const [item, card] of [CARD, SECOND_CARD].entries()) {
      const shown = await running.act({ action: "show", session, item });
      expect(shown.item).toMatchObject({ kind: "own", state: "open", card: { card, meeting: 2, asks: true } });
      const marked = await running.meet(session, item, card);
      expect(marked.item).toMatchObject({
        state: "done",
        card: { card, outcome: "Meeting 2 of 3 recorded. Returns after 2026-12-31." },
      });
    }
    await running.act({ action: "skip_item", session, item: 2 });
    const ended = await running.act({ action: "end", session });
    expect(ended.view.session?.items.map((line) => line.fact)).toEqual([
      "Answer and points recorded.",
      "Answer and points recorded.",
      "Skipped.",
    ]);
    expect(await today(25)).toMatchObject({ studyCompleted: true, promptCompleted: false });

    const steps = ["card_shown", "prompt_offered", "prompt_answered", "card_self_marked"];
    expect(
      eventsIn(22)
        .slice(before)
        .map((event) => [event.type, "card" in event && event.card, "session" in event && event.session]),
    ).toEqual([CARD, SECOND_CARD].flatMap((card) => steps.map((type) => [type, card, session])));
    expectCleanOutput();
  });
});
