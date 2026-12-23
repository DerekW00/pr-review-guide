import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseSections,
  RecordEvent,
  type CardAction,
  type PrRef,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { askNotes } from "./ask-notes.js";
import { servePrs, type FixturePr } from "./fixtures-runner.js";
import type { Runner } from "./gh.js";
import { appendEvents, recordPath } from "./record-store.js";
import { startServer, TOKEN_HEADER } from "./server.js";
import { createWorkbench, type Workbench } from "./workbench.js";

const fixtures = new URL("../../../fixtures/", import.meta.url);
const CARDS = fileURLToPath(new URL("cards", fixtures));
const CARD = "errors-swallowed-failure";
const FIRST: PrRef = { owner: "octo", repo: "widgets", number: 21 };
const SECOND: PrRef = { owner: "octo", repo: "widgets", number: 22 };
const ELSEWHERE: PrRef = { owner: "octo", repo: "gadgets", number: 22 };

function fixture(name: string): FixturePr {
  const url = new URL(`meetings/prs/${name}.json`, fixtures);
  return { ...(JSON.parse(readFileSync(url, "utf8")) as FixturePr), comments: [] };
}

let first: FixturePr;
let second: FixturePr;
let prs: FixturePr[];
let calls: string[];
let compareFails: number | null;
let configDir: string;
let records: string;
let clock: Date;

beforeAll(() => {
  first = fixture("first-catch");
  second = fixture("second-catch");
});

beforeEach(() => {
  prs = [first, second];
  calls = [];
  compareFails = null;
  configDir = mkdtempSync(join(tmpdir(), "prg-cards-"));
  records = join(configDir, "records");
  day(21);
  settings();
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

const run: Runner = async (args) => {
  const path = args[3] ?? "";
  calls.push(path);
  if (compareFails !== null && path.includes("/compare/")) {
    return { code: 1, stdout: "", stderr: `gh: failed (HTTP ${compareFails})` };
  }
  return servePrs(prs)(args);
};

function day(date: number): void {
  clock = new Date(2026, 11, date, 10);
}

function settings(values: object = {}): void {
  const recordDirs = { "octo/widgets": records };
  writeFileSync(join(configDir, "settings.json"), JSON.stringify({ recordDirs, ...values }));
}

function bench(cardsDir = CARDS): Workbench {
  return createWorkbench({ run, configDir, cardsDir, now: () => clock });
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((name) => join(dir, name))
    .filter((path) => statSync(path).isFile());
}

function events(dir = records): RecordEvent[] {
  let names: string[];
  try {
    names = filesUnder(dir);
  } catch {
    return [];
  }
  return names
    .filter((name) => name.endsWith(".jsonl"))
    .sort()
    .flatMap((name) => readFileSync(name, "utf8").split("\n"))
    .filter((line) => line !== "")
    .map((line) => RecordEvent.parse(JSON.parse(line)));
}

function ofType<Type extends RecordEvent["type"]>(type: Type, dir = records) {
  return events(dir).filter((event): event is Extract<RecordEvent, { type: Type }> => event.type === type);
}

function cardEventTypes(): string[] {
  return events()
    .map((event) => event.type)
    .filter((type) => type.startsWith("card_") || type.startsWith("prompt_"));
}

function hunksOf(view: UnitView) {
  return view.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
}

function showAll(workbench: Workbench, ref: PrRef, view: UnitView): Promise<UnitView> {
  const stopId = view.layers[0]?.stops[0]?.id;
  if (!stopId) throw new Error("the fixture has no stop");
  return workbench.act(ref, { action: "shown", pr: ref.number, stopId });
}

async function open(workbench: Workbench, ref: PrRef): Promise<UnitView> {
  const view = await workbench.unit(ref);
  await workbench.act(ref, { action: "opened" });
  return showAll(workbench, ref, view);
}

async function meetOnce(workbench: Workbench): Promise<void> {
  await open(workbench, FIRST);
  await workbench.cardAct(FIRST, { action: "open_card", card: CARD });
  day(25);
}

async function refused(workbench: Workbench, ref: PrRef, action: CardAction): Promise<string> {
  const before = events().length;
  const error: unknown = await workbench.cardAct(ref, action).then(
    () => undefined,
    (failure: unknown) => failure,
  );
  expect(events()).toHaveLength(before);
  if (!(error instanceof Error)) throw new Error("the step was taken");
  return error.message;
}

async function gadgets(folder: string): Promise<void> {
  prs = [first, second, { ...second, ref: ELSEWHERE }];
  settings({ recordDirs: { "octo/widgets": records, "octo/gadgets": folder } });
  const asked = RecordEvent.parse({
    type: "prompt_offered",
    prompt: "area",
    area: "auth",
    at: "2026-12-01T10:00:00Z",
    unit: "octo/gadgets#9",
    commit: "aaa111",
    pr: 9,
    path: "src/auth/check.ts",
    contentHash: "0".repeat(16),
    occurrence: 0,
    range: { start: 1, count: 1 },
  });
  await appendEvents(recordPath(folder, "octo/gadgets#9"), [asked]);
}

describe("cards on the unit", () => {
  it("takes meeting 1 from the match to the full card", async () => {
    const workbench = bench();
    const read = await workbench.unit(FIRST);
    expect(events()).toEqual([]);
    expect(read.depth).toBe("Deep");
    expect(read.cards?.open).toMatchObject({ card: CARD, meeting: 1, view: "glance", guess: false });

    await workbench.act(FIRST, { action: "opened" });
    expect(cardEventTypes()).toEqual(["card_matched"]);

    const shown = await showAll(workbench, FIRST, read);
    expect(cardEventTypes()).toEqual(["card_matched", "prompt_offered", "card_shown"]);
    expect(ofType("card_shown")[0]).toMatchObject({ view: "glance", meeting: 1 });
    expect(ofType("prompt_offered")[0]).toMatchObject({ prompt: "area", area: "auth" });
    expect(shown.cards?.area).toMatchObject({ area: "auth", state: "open" });
    expect(shown.cards?.open?.noQuestion).toBe('No written question here: this unit\'s question is about "auth".');
    expect(shown.cards?.open?.full).toBeNull();

    const opened = await workbench.cardAct(FIRST, { action: "open_card", card: CARD });
    expect(opened.cards?.open?.full?.points.map((point) => point.id)).toEqual(["a", "b", "c"]);
    const written = events();
    await showAll(workbench, FIRST, read);
    await workbench.cardAct(FIRST, { action: "open_card", card: CARD });
    expect(events()).toEqual(written);
    expect(opened.openHunks).toBe(read.openHunks);
  });

  it("sets the earlier change beside the new one in meeting 2", async () => {
    const workbench = bench();
    await meetOnce(workbench);
    const { full } = (await workbench.unit(FIRST)).cards!.open!;
    const earlierText = hunksOf(await workbench.unit(FIRST))[0]?.text;

    const shown = await open(workbench, SECOND);
    expect(shown.cards?.open).toMatchObject({ meeting: 2, view: "compare", asks: true, points: null });
    const { part } = hunksOf(shown)[0]!;
    const unit = await workbench.modelUnit(SECOND);
    const asked = await unit.asked(part, (moment) => ({ scope: "hunk", turn: 1, notes: askNotes(moment) }));
    const notes = asked.notes.join("\n");
    expect(notes).toContain(`"${shown.cards?.open?.question}"`);
    for (const { text } of full!.points) expect(notes).not.toContain(text);
    expect(shown.cards?.open?.earlier).toMatchObject({
      state: "shown",
      pr: 21,
      commit: first.headSha,
      text: earlierText,
    });

    const answered = await workbench.cardAct(SECOND, {
      action: "answer_card",
      card: CARD,
      words: "both hide the failure",
    });
    expect(answered.cards?.open?.points).toHaveLength(3);
    expect(ofType("prompt_answered")[0]?.prompt === "card" && ofType("prompt_answered")[0]).toMatchObject({
      earlier: { commit: first.headSha, pr: 21, path: "src/auth/login.ts" },
      earlierMissing: null,
    });

    const marked = await workbench.cardAct(SECOND, { action: "self_mark", card: CARD, ticked: ["a", "b", "c"] });
    expect(marked.cards?.open?.state).toBe("marked");
    expect(marked.cards?.open?.outcome).toBe("Meeting 2 of 3 recorded. Returns after 2026-12-31.");
  });

  it.each<[string, readonly CardAction[], string]>([
    [
      "marked",
      [
        { action: "answer_card", card: CARD, words: "both hide the failure" },
        { action: "self_mark", card: CARD, ticked: ["a", "b", "c"] },
      ],
      "marked",
    ],
    ["skipped", [{ action: "skip_card", card: CARD }], "skipped"],
  ])("keeps the question and the comparison after meeting 2 is %s", async (_, steps, state) => {
    const workbench = bench();
    await meetOnce(workbench);
    const before = (await open(workbench, SECOND)).cards?.open;
    expect(before?.question).toBe("What do these two changes share?");
    for (const step of steps) await workbench.cardAct(SECOND, step);
    for (const view of [await workbench.unit(SECOND), await bench().unit(SECOND)]) {
      expect(view.cards?.open).toMatchObject({ state, question: before?.question, earlier: before?.earlier });
    }
  });

  it("gives no written prompt once today's are used", async () => {
    settings({ promptCap: 1 });
    const workbench = bench();
    await open(workbench, FIRST);
    const later = await open(workbench, SECOND);
    expect(later.cards?.area).toBeNull();
    expect(later.cards?.open?.noQuestion).toBe("No written question here: today's 1 are used.");
    expect(ofType("prompt_offered")).toHaveLength(1);
  });

  it("gives the last prompt to the unit that is shown first", async () => {
    settings({ promptCap: 1 });
    const workbench = bench();
    const views = [await workbench.unit(FIRST), await workbench.unit(SECOND)];
    expect(views.map((view) => view.cards?.area?.area)).toEqual(["auth", "auth"]);
    await Promise.all([showAll(workbench, SECOND, views[1] as UnitView), showAll(workbench, FIRST, views[0] as UnitView)]);
    expect(ofType("prompt_offered").map((event) => event.pr)).toEqual([22]);
  });

  describe("says why there is no earlier change", () => {
    async function compare(workbench: Workbench): Promise<UnitView> {
      await meetOnce(workbench);
      return open(workbench, SECOND);
    }

    it("when GitHub no longer has the commit", async () => {
      const workbench = bench();
      await meetOnce(workbench);
      compareFails = 404;
      const shown = await open(workbench, SECOND);
      expect(shown.cards?.open).toMatchObject({
        view: "closed",
        earlier: { state: "missing", reason: "commit_gone" },
        question: "This call fails for every request for one hour. What does the user see, and what tells the team?",
      });
      expect(ofType("card_shown").at(-1)).toMatchObject({ view: "closed", meeting: 2 });
    });

    it("when the earlier change is in another record folder", async () => {
      const other = join(configDir, "other-records");
      await gadgets(other);
      const workbench = bench();
      await meetOnce(workbench);
      calls = [];
      const shown = await open(workbench, ELSEWHERE);
      expect(shown.cards?.open?.earlier).toEqual({ state: "missing", reason: "other_folder" });
      await workbench.cardAct(ELSEWHERE, { action: "answer_card", card: CARD, words: "no one finds out" });
      expect(ofType("prompt_answered", other).at(-1)).toMatchObject({
        earlier: null,
        earlierMissing: "other_folder",
      });
      expect(calls.filter((path) => path.includes("/compare/"))).toEqual([]);
      for (const file of filesUnder(other)) {
        expect(readFileSync(file, "utf8")).not.toMatch(/widgets|login/i);
      }
    });

    it("when GitHub fails for a moment, and reads it again", async () => {
      const workbench = bench();
      await meetOnce(workbench);
      const before = cardEventTypes();
      compareFails = 500;
      const shown = await open(workbench, SECOND);
      expect(shown.cards?.open?.earlier).toEqual({ state: "unread" });
      expect(cardEventTypes()).toEqual([...before, "card_matched"]);
      compareFails = null;
      const again = await workbench.unit(SECOND);
      expect(again.cards?.open?.earlier).toMatchObject({ state: "shown" });
    });

    it("when the comparison is cut at 300 files, and reads it again", async () => {
      const workbench = bench();
      await meetOnce(workbench);
      const [file] = first.files;
      if (!file) throw new Error("the fixture has no file");
      const files = Array.from({ length: 300 }, (_, index) => ({ ...file, path: `docs/${index}.md` }));
      prs = [{ ...first, files }, second];
      expect((await open(workbench, SECOND)).cards?.open?.earlier).toEqual({ state: "unread" });
      prs = [first, second];
      expect((await workbench.unit(SECOND)).cards?.open?.earlier).toMatchObject({ state: "shown" });
    });

    it("reads a hunk it has once", async () => {
      const workbench = bench();
      await compare(workbench);
      calls = [];
      await workbench.unit(SECOND);
      expect(calls.filter((path) => path.includes("/compare/"))).toEqual([]);
    });
  });

  it("refuses a step when a push removed the matched line, and writes nothing", async () => {
    const workbench = bench();
    await open(workbench, FIRST);
    const [file] = first.files;
    if (!file) throw new Error("the fixture has no file");
    const patch = (file.patch ?? "").replace("+  } catch {}", "+  } finally {}");
    prs = [{ ...first, headSha: "3".repeat(40), files: [{ ...file, patch }] }, second];
    expect(await refused(workbench, FIRST, { action: "open_card", card: CARD })).toBe(
      "This part changed on GitHub. Reload the page.",
    );
  });

  it("refuses a step that cannot be taken", async () => {
    const workbench = bench();
    await open(workbench, FIRST);
    for (const action of [
      { action: "self_mark", card: CARD, ticked: [] },
      { action: "open_card", card: "no-such-card" },
      { action: "skip_area", area: "money" },
    ] satisfies CardAction[]) {
      expect(await refused(workbench, FIRST, action)).toBe("This card cannot take that step now. Reload the page.");
    }
  });

  it("gives links only at Standard and nothing at Skim", async () => {
    const workbench = bench();
    await open(workbench, FIRST);
    const override = (depth: "Standard" | "Skim"): UnitAction => ({ action: "override", depth, reason: "small" });
    const standard = await workbench.act(FIRST, override("Standard"));
    expect(standard.cards).toMatchObject({ area: null, open: null, links: [{ card: CARD }] });
    const skim = await workbench.act(FIRST, override("Skim"));
    expect(skim.cards).toEqual({ area: null, open: null, links: [] });
  });

  it("writes no card event with teaching off", async () => {
    settings({ teaching: "off" });
    const workbench = bench();
    const shown = await open(workbench, FIRST);
    expect(shown.cards).toBeUndefined();
    expect(cardEventTypes()).toEqual([]);
    expect(await refused(workbench, FIRST, { action: "open_card", card: CARD })).toBe(
      "This card cannot take that step now. Reload the page.",
    );
  });

  it("treats one folder written in two ways as one folder", async () => {
    await gadgets(`${records}/`);
    const workbench = bench();
    await meetOnce(workbench);
    const shown = await open(workbench, ELSEWHERE);
    expect(shown.cards?.open).toMatchObject({ view: "compare", earlier: { state: "shown", pr: 21 } });
  });

  it.each([
    ["an empty", "empty"],
    ["a missing", "missing"],
  ])("opens, marks and closes with %s cards folder", async (_, name) => {
    const cardsDir = join(configDir, name);
    if (name === "empty") mkdirSync(cardsDir);
    const workbench = bench(cardsDir);
    const shown = await open(workbench, FIRST);
    expect(shown.cards).toEqual({ area: expect.objectContaining({ area: "auth" }), open: null, links: [] });
    await workbench.cardAct(FIRST, { action: "answer_area", area: "auth", words: "signing in" });
    let view = shown;
    for (const { part } of hunksOf(shown)) view = await workbench.act(FIRST, { action: "mark", part, mark: "explained" });
    const closed = await workbench.act(FIRST, { action: "close", endState: "can_explain" });
    expect(closed.endState).toBe("can_explain");
    expect(closed.cards?.area?.state).toBe("answered");
  });

  it("lets a private card rule change the match and nothing about the triage", async () => {
    settings({ teaching: "off" });
    const without = await bench().unit(FIRST);
    settings();
    mkdirSync(join(configDir, "card-rules"));
    const rule = {
      id: "errors-empty-catch",
      area: CARD,
      label: "Likely",
      reason: "Our own reason",
      addedLine: "recordSignIn",
    };
    writeFileSync(join(configDir, "card-rules", "octo__widgets.json"), JSON.stringify({ rules: [rule] }));
    const changed = await bench().unit(FIRST);
    expect(changed.cards?.open?.cause).toBe("Matched line 3: Our own reason (Likely, rule errors-empty-catch).");
    expect(changed.depth).toBe(without.depth);
    expect(changed.ruleDepth).toBe(without.ruleDepth);
    expect(changed.timeBand).toEqual(without.timeBand);
    expect(changed.layers.map((layer) => layer.stops)).toEqual(without.layers.map((layer) => layer.stops));
  });

  it("writes no line of the changes into any file", async () => {
    const workbench = bench();
    await open(workbench, FIRST);
    await workbench.cardAct(FIRST, { action: "answer_area", area: "auth", words: "signing in" });
    await workbench.cardAct(FIRST, { action: "open_card", card: CARD });
    day(25);
    await open(workbench, SECOND);
    await workbench.cardAct(SECOND, { action: "answer_card", card: CARD, words: "both hide it" });
    const marked = await workbench.cardAct(SECOND, { action: "self_mark", card: CARD, ticked: ["a"] });
    for (const { part } of hunksOf(marked)) await workbench.act(SECOND, { action: "mark", part, mark: "explained" });
    await workbench.act(SECOND, { action: "close", endState: "can_explain" });

    const lines = [first, second]
      .flatMap((pr) => pr.files)
      .flatMap((file) => parseSections(file.patch ?? ""))
      .flatMap((section) => [...section.added, ...section.removed])
      .map((line) => line.text.trim())
      .filter((line) => line.length >= 12);
    expect(lines.length).toBeGreaterThan(4);
    const written = filesUnder(configDir).map((file) => readFileSync(file, "utf8"));
    expect(written.length).toBeGreaterThan(3);
    for (const content of written) for (const line of lines) expect(content).not.toContain(line);
  });
});

describe("POST /api/unit/cards", () => {
  it("takes a step, refuses the rest and gives the saved words back, also after a reload", async () => {
    const workbench = bench();
    await open(workbench, FIRST);
    const server = await startServer(workbench, new Map());
    try {
      const post = async (body: object, token = server.token) => {
        const response = await fetch(`${server.origin}/api/unit/cards`, {
          method: "POST",
          headers: { "content-type": "application/json", [TOKEN_HEADER]: token },
          body: JSON.stringify(body),
        });
        return { status: response.status, body: await response.text() };
      };
      const ref = "octo/widgets#21";
      const action = { action: "answer_area", area: "auth", words: "my own words" };

      expect((await post({ ref, action }, "wrong")).status).toBe(401);
      expect((await post({ ref, action: { ...action, extra: 1 } })).status).toBe(400);
      expect((await post({ ref, action, extra: 1 })).status).toBe(400);

      const taken = await post({ ref, action });
      expect(taken.status).toBe(200);
      const answered = { state: "answered", words: "my own words" };
      expect((JSON.parse(taken.body) as UnitView).cards?.area).toMatchObject(answered);
      expect((await bench().unit(FIRST)).cards?.area).toMatchObject(answered);

      const again = await post({ ref, action });
      expect(again.status).toBe(409);
      expect(again.body).not.toContain("my own words");
    } finally {
      await server.close();
    }
  });
});
