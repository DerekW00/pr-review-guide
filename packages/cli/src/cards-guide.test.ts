import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { RecordEvent, type CardAction, type Guide, type PrRef, type UnitView } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { servePrs, type FixturePr } from "./fixtures-runner.js";
import { importGuide } from "./guide-command.js";
import { createStudyDesk } from "./study-desk.js";
import { createWorkbench, type Workbench } from "./workbench.js";

const fixtures = new URL("../../../fixtures/", import.meta.url);
const CARD = "errors-swallowed-failure";
const UNIT: PrRef = { owner: "octo", repo: "widgets", number: 21 };
const REASON = "A new write runs at sign-in.";
const QUESTION = "Who sees a lost audit entry?";

function fixture(name: string): FixturePr {
  const url = new URL(`meetings/prs/${name}.json`, fixtures);
  return { ...(JSON.parse(readFileSync(url, "utf8")) as FixturePr), comments: [] };
}

const pr = fixture("first-catch");
const later = fixture("second-catch");

let configDir: string;
let records: string;
let clock: Date;

beforeEach(async () => {
  clock = new Date(2026, 11, 21, 10);
  configDir = mkdtempSync(join(tmpdir(), "prg-cards-guide-"));
  records = join(configDir, "records");
  const settings = { recordDirs: { "octo/widgets": records }, modelRoute: { "octo/widgets": "agent" } };
  writeFileSync(join(configDir, "settings.json"), JSON.stringify(settings));
  const cite = { hunk: "h1", line: 3, quote: "+export async function recordSignIn(userId: string): Promise<void> {" };
  const guide: Guide = {
    unit: "octo/widgets#21",
    commits: [{ pr: 21, commit: pr.headSha }],
    stops: [{ title: "Audit write", reason: REASON, cite, hunks: ["h1"] }],
    context: [],
    question: QUESTION,
  };
  const file = join(configDir, "guide.json");
  writeFileSync(file, JSON.stringify(guide));
  await importGuide(bench(), configDir, file);
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

function bench(): Workbench {
  return createWorkbench({
    run: servePrs([pr, later]),
    configDir,
    cardsDir: fileURLToPath(new URL("cards", fixtures)),
    now: () => clock,
  });
}

function eventTypes(): string[] {
  return readdirSync(records)
    .filter((name) => name.endsWith(".jsonl"))
    .flatMap((name) => readFileSync(join(records, name), "utf8").split("\n"))
    .filter(Boolean)
    .map((line) => RecordEvent.parse(JSON.parse(line)).type);
}

function mark(workbench: Workbench, view: UnitView): Promise<UnitView> {
  const hunk = view.layers[0]?.stops[0]?.hunks[0];
  if (!hunk) throw new Error("the fixture has no hunk");
  return workbench.act(UNIT, { action: "mark", part: hunk.part, mark: "gap" });
}

function saved(): string {
  return readdirSync(records)
    .map((name) => readFileSync(join(records, name), "utf8"))
    .join("");
}

describe("cards beside a guide", () => {
  it("opens the guide of a Deep unit from an answered card question, and keeps both to the end", async () => {
    const workbench = bench();
    const first = await workbench.unit(UNIT);
    expect(first).toMatchObject({ depth: "Deep", guide: { state: "closed" }, cards: { open: { card: CARD } } });
    await workbench.act(UNIT, { action: "opened" });
    const stopId = first.layers[0]!.stops[0]!.id;
    const shown = await workbench.act(UNIT, { action: "shown", pr: 21, stopId });
    expect(shown).toMatchObject({ guide: { state: "closed" }, cards: { area: { area: "auth", state: "open" } } });

    const answered = await workbench.cardAct(UNIT, { action: "answer_area", area: "auth", words: "signing in" });
    expect(answered).toMatchObject({
      depth: "Deep",
      openHunks: first.openHunks,
      guide: { state: "open", question: QUESTION },
      cards: { area: { state: "answered" }, open: { card: CARD, meeting: 1 } },
    });
    expect(await bench().unit(UNIT)).toEqual(answered);

    const before = eventTypes();
    await workbench.act(UNIT, { action: "guide_shown", stopId: "g1" });
    expect(eventTypes()).toEqual(before);
    const opened = await workbench.cardAct(UNIT, { action: "open_card", card: CARD });
    expect(opened).toMatchObject({ guide: { state: "open" }, cards: { open: { full: { points: expect.anything() } } } });
    await mark(workbench, opened);
    const closed = await workbench.act(UNIT, { action: "close", endState: "open_gaps" });
    expect(closed).toMatchObject({ endState: "open_gaps", guide: { state: "open" }, cards: { open: { card: CARD } } });
    for (const text of [QUESTION, REASON, "recordSignIn"]) expect(saved()).not.toContain(text);
  });

  it("offers the cards of a model stop once, as the stop of the rules does", async () => {
    const workbench = bench();
    await mark(workbench, await workbench.unit(UNIT));
    const shown = await workbench.act(UNIT, { action: "guide_shown", stopId: "g1" });
    const offered = ["self_marked", "stop_shown", "prompt_offered", "card_shown"];
    expect(eventTypes()).toEqual(offered);
    expect(shown.cards?.open).toMatchObject({ card: CARD, meeting: 1 });
    await workbench.act(UNIT, { action: "guide_shown", stopId: "g1" });
    expect(eventTypes()).toEqual(offered);
    const answered = await workbench.cardAct(UNIT, { action: "answer_area", area: "auth", words: "signing in" });
    expect(answered.cards?.area?.state).toBe("answered");
  });

  it("keeps the guide closed in review when a study session meets the card of its unit", async () => {
    const LATER = later.ref;
    const cite = { hunk: "h1", line: 3, quote: "+export async function forgetDevice(deviceId: string): Promise<string> {" };
    const guide: Guide = {
      unit: "octo/widgets#22",
      commits: [{ pr: 22, commit: later.headSha }],
      stops: [{ title: "Device removal", reason: REASON, cite, hunks: ["h1"] }],
      context: [],
      question: QUESTION,
    };
    const file = join(configDir, "guide.json");
    writeFileSync(file, JSON.stringify(guide));
    const workbench = bench();
    await importGuide(workbench, configDir, file);
    await workbench.unit(UNIT);
    await workbench.cardAct(UNIT, { action: "open_card", card: CARD });
    await workbench.unit(LATER);
    await workbench.act(LATER, { action: "opened" });
    await workbench.act(LATER, { action: "close", endState: "not_read_closely" });

    clock = new Date(2026, 11, 25, 10);
    const study = createStudyDesk({
      run: servePrs([pr, later]),
      configDir,
      cardsDir: fileURLToPath(new URL("cards", fixtures)),
      casesFile: join(configDir, "no-cases.json"),
      now: () => clock,
    });
    const session = (await study.act({ action: "start" })).view.session!.id;
    const at = { session, item: 0 };
    const shown = await study.act({ action: "show", ...at });
    expect(shown.item).toMatchObject({ kind: "own", unit: "octo/widgets#22", card: { card: CARD, meeting: 2 } });
    const answer: CardAction = { action: "answer_card", card: CARD, words: "both hide it" };
    await study.act({ action: "step", ...at, step: answer });
    const step: CardAction = { action: "self_mark", card: CARD, ticked: ["a", "b", "c"] };
    const met = await study.act({ action: "step", ...at, step });
    expect(met.item).toMatchObject({
      state: "done",
      card: { outcome: "Meeting 2 of 3 recorded. Returns after 2026-12-31." },
    });
    for (const text of [QUESTION, REASON]) expect(JSON.stringify([shown, met])).not.toContain(text);

    const back = await bench().unit(LATER);
    expect(back).toMatchObject({ depth: "Deep", guide: { state: "closed" } });
    const hunk = back.layers[0]!.stops[0]!.hunks[0]!;
    const marked = await workbench.act(LATER, { action: "mark", part: hunk.part, mark: "gap" });
    expect(marked.guide).toMatchObject({ state: "open", question: QUESTION });
  });
});
