import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { RecordEvent, type Guide, type PrRef, type UnitView } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { servePrs, type FixturePr } from "./fixtures-runner.js";
import { importGuide } from "./guide-command.js";
import { createWorkbench, type Workbench } from "./workbench.js";

const fixtures = new URL("../../../fixtures/", import.meta.url);
const CARD = "errors-swallowed-failure";
const UNIT: PrRef = { owner: "octo", repo: "widgets", number: 21 };
const REASON = "A new write runs at sign-in.";
const QUESTION = "Who sees a lost audit entry?";

const pr: FixturePr = {
  ...(JSON.parse(readFileSync(new URL("meetings/prs/first-catch.json", fixtures), "utf8")) as FixturePr),
  comments: [],
};

let configDir: string;
let records: string;

beforeEach(async () => {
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
    run: servePrs([pr]),
    configDir,
    cardsDir: fileURLToPath(new URL("cards", fixtures)),
    now: () => new Date(2026, 11, 21, 10),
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
});
