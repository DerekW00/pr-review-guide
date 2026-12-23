import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { RecordEvent, type PrRef, type UnitView } from "@prg/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { servePrs, type FixturePr } from "./fixtures-runner.js";
import { appendEvents, recordPath } from "./record-store.js";
import { createWorkbench, type Workbench } from "./workbench.js";

const fixtures = new URL("../../../fixtures/", import.meta.url);
const CARDS = fileURLToPath(new URL("cards", fixtures));
const CARD = "errors-swallowed-failure";
const SESSION = "2026-12-25-1";
const FIRST: PrRef = { owner: "octo", repo: "widgets", number: 21 };
const SECOND: PrRef = { owner: "octo", repo: "widgets", number: 22 };

function fixture(name: string): FixturePr {
  const url = new URL(`meetings/prs/${name}.json`, fixtures);
  return { ...(JSON.parse(readFileSync(url, "utf8")) as FixturePr), comments: [] };
}

let prs: FixturePr[];
let configDir: string;
let records: string;
let clock: Date;

beforeAll(() => {
  prs = [fixture("first-catch"), fixture("second-catch")];
});

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-study-review-"));
  records = join(configDir, "records");
  day(21);
  const recordDirs = { "octo/widgets": records };
  writeFileSync(join(configDir, "settings.json"), JSON.stringify({ recordDirs, promptCap: 1 }));
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

function day(date: number): void {
  clock = new Date(2026, 11, date, 10);
}

function bench(): Workbench {
  return createWorkbench({ run: servePrs(prs), configDir, cardsDir: CARDS, now: () => clock });
}

async function open(workbench: Workbench, ref: PrRef): Promise<UnitView> {
  const view = await workbench.unit(ref);
  await workbench.act(ref, { action: "opened" });
  const stopId = view.layers[0]?.stops[0]?.id;
  if (!stopId) throw new Error("the fixture has no stop");
  return workbench.act(ref, { action: "shown", pr: ref.number, stopId });
}

async function meetOnce(workbench: Workbench): Promise<void> {
  await open(workbench, FIRST);
  await workbench.cardAct(FIRST, { action: "open_card", card: CARD });
  day(25);
}

async function inSecond(workbench: Workbench) {
  const view = await workbench.unit(SECOND);
  const hunk = view.layers[0]?.stops[0]?.hunks[0];
  const rule = /rule ([\w-]+)\)/.exec(view.cards?.open?.cause ?? "")?.[1];
  if (!hunk || !rule) throw new Error("the fixture has no matched hunk");
  const common = {
    at: "2026-12-25T09:00:00Z",
    unit: "octo/widgets#22",
    commit: prs[1]?.headSha,
    ...hunk.part,
    range: { start: 1, count: 1 },
    session: SESSION,
    card: CARD,
  };
  return { common, rule, part: hunk.part };
}

async function study(unit: string, events: object[]): Promise<void> {
  await appendEvents(
    recordPath(records, unit),
    events.map((event) => RecordEvent.parse(event)),
  );
}

function offerAndAnswer(common: object) {
  const prompt = { ...common, prompt: "card", meeting: 2 };
  return [
    { ...prompt, type: "prompt_offered" },
    { ...prompt, type: "prompt_answered", words: "both hide it", earlier: null, earlierMissing: null },
  ];
}

describe("review after a study step", () => {
  it("still asks when the day's only offer was in a study session", async () => {
    const workbench = bench();
    await meetOnce(workbench);
    const { common } = await inSecond(workbench);
    await study(
      "octo/widgets#30",
      offerAndAnswer({ ...common, unit: "octo/widgets#30", pr: 30 }),
    );

    const shown = await open(workbench, SECOND);
    expect(shown.cards?.open).toMatchObject({ meeting: 2, asks: true, state: "open" });
  });

  it("does not show a study showing or answer of this unit as its own", async () => {
    const workbench = bench();
    await meetOnce(workbench);
    const { common, rule } = await inSecond(workbench);
    const showing = { type: "card_shown", cardVersion: 1, rule, label: "Confirmed", meeting: 2 };
    await study("octo/widgets#22", [
      { ...common, ...showing, view: "compare", why: "due" },
      ...offerAndAnswer(common),
    ]);

    const shown = await open(workbench, SECOND);
    expect(shown.cards?.open).toMatchObject({ meeting: 2, asks: true, state: "open", points: null });
    expect(shown.cards?.open?.earlier).toMatchObject({ state: "shown", pr: 21 });
  });

  it("sets the earlier change beside this one after a skip in a study session", async () => {
    const workbench = bench();
    await meetOnce(workbench);
    const { common } = await inSecond(workbench);
    await study("octo/widgets#22", [{ ...common, type: "prompt_skipped", prompt: "card", meeting: 2 }]);
    day(26);

    const shown = await open(workbench, SECOND);
    expect(shown.cards?.open).toMatchObject({ meeting: 2, view: "compare", state: "open" });
    expect(shown.cards?.open?.earlier).toMatchObject({ state: "shown", pr: 21 });
  });

  it("does not open the due meeting of a card that a study session opened in full in this unit", async () => {
    const workbench = bench();
    await meetOnce(workbench);
    const { common, rule } = await inSecond(workbench);
    const showing = { type: "card_shown", cardVersion: 1, rule, label: "Confirmed", meeting: 2 };
    await study("octo/widgets#22", [{ ...common, ...showing, view: "full", why: "due" }]);

    const shown = await open(workbench, SECOND);
    expect(shown.cards?.open).toBeNull();
  });

  it("removes a card that a study session marked not applicable in this unit", async () => {
    const workbench = bench();
    await meetOnce(workbench);
    const { common, rule } = await inSecond(workbench);
    await study("octo/widgets#22", [{ ...common, type: "card_not_applicable", rule }]);

    const shown = await open(workbench, SECOND);
    expect(shown.cards?.open).toBeNull();
  });
});
