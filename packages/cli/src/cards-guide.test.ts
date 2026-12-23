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
    stops: [{ title: "Audit write", reason: "A new write runs at sign-in.", cite, hunks: ["h1"] }],
    context: [],
    question: "Who sees a lost audit entry?",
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

describe("cards beside a guide", () => {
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
