import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  hunkTexts,
  RecordEvent,
  type CardAction,
  type PrInfo,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { changedLines, fakeGh, leakedLines, prg, repo, startOpen, type Served } from "./served.fixtures.js";

const FIRST = "octo/widgets#21";
const SECOND = "octo/widgets#22";
const CARD = "errors-swallowed-failure";
const AREA_WORDS = "it decides who may sign in";
const CARD_WORDS = "each one hides a failed call";
const FORBIDDEN = /\bLGTM\b|\blearned\b|\d\s*%/i;

let root: string;
let config: string;
let records: string;
let marker: string;
let env: NodeJS.ProcessEnv;
let served: Served | undefined;
const responses: string[] = [];

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "prg-cards-e2e-"));
  config = join(root, "config");
  records = join(config, "records");
  mkdirSync(config);
  writeFileSync(join(config, "settings.json"), JSON.stringify({ recordDirs: { "octo/widgets": records } }));
  ({ env, marker } = fakeGh(root));
});

afterAll(async () => {
  await served?.stop();
  rmSync(root, { recursive: true, force: true });
});

function at(date: number): string {
  return new Date(2026, 11, date, 10).toISOString();
}

async function start(ref: string, date: number): Promise<Served> {
  await served?.stop();
  served = await startOpen(
    [ref, "--fixtures", "fixtures/meetings", "--cards", "fixtures/cards", "--now", at(date), "--config-dir", config],
    env,
  );
  return served;
}

async function view(response: Response): Promise<UnitView> {
  const text = await response.text();
  responses.push(text);
  expect(response.status, text).toBe(200);
  return JSON.parse(text) as UnitView;
}

function hunksOf(unit: UnitView) {
  return unit.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
}

async function unitSteps(ref: string, date: number) {
  const running = await start(ref, date);
  const act = async (action: UnitAction) => view(await running.post("/api/unit/actions", { ref, action }));
  const card = async (action: CardAction) => view(await running.post("/api/unit/cards", { ref, action }));
  const loaded = await view(await running.get(`/api/unit?ref=${encodeURIComponent(ref)}`));
  await act({ action: "opened" });
  const [layer] = loaded.layers;
  const [stop] = layer?.stops ?? [];
  if (!layer || !stop) throw new Error("the fixture has no stop");
  const shown = await act({ action: "shown", pr: layer.ref.number, stopId: stop.id });
  return { shown, act, card };
}

function fixtureHunk(name: string): string {
  const url = join(repo, "fixtures", "meetings", "prs", `${name}.json`);
  const [file] = (JSON.parse(readFileSync(url, "utf8")) as PrInfo).files;
  const [text] = file ? hunkTexts(file) : [];
  if (!text) throw new Error("the fixture has no hunk");
  return text;
}

function record(number: number): string {
  return readFileSync(join(records, `octo__widgets__${number}.jsonl`), "utf8");
}

function typesIn(number: number): string[] {
  return record(number)
    .trimEnd()
    .split("\n")
    .map((line) => RecordEvent.parse(JSON.parse(line)).type);
}

async function promptCompleted(date: number): Promise<unknown> {
  const out = await prg(["today", "--now", at(date), "--config-dir", config], env);
  responses.push(out);
  return (JSON.parse(out) as { promptCompleted: unknown }).promptCompleted;
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((name) => statSync(join(dir, name)).isFile())
    .sort();
}

describe("two card meetings with the built tool", () => {
  it("meets a card, brings it back as a comparison and records both", async () => {
    const first = await unitSteps(FIRST, 21);
    expect(first.shown.cards?.area).toMatchObject({ area: "auth", state: "open" });
    expect(first.shown.cards?.open).toMatchObject({
      card: CARD,
      meeting: 1,
      view: "glance",
      cause: expect.stringMatching(/^Matched line \d+: .+ \((Confirmed|Likely), rule [\w-]+\)\.$/),
      reason: "New to you: first match in reading order.",
    });

    const answeredArea = await first.card({ action: "answer_area", area: "auth", words: AREA_WORDS });
    expect(answeredArea.cards?.area).toMatchObject({ state: "answered", words: AREA_WORDS });
    const opened = await first.card({ action: "open_card", card: CARD });
    expect(opened.cards?.open?.full?.points).toHaveLength(3);
    for (const { part } of hunksOf(opened)) await first.act({ action: "mark", part, mark: "explained" });
    expect((await first.act({ action: "close", endState: "can_explain" })).endState).toBe("can_explain");

    const beforeSecond = responses.length;
    const second = await unitSteps(SECOND, 25);
    expect(second.shown.cards?.open).toMatchObject({
      card: CARD,
      meeting: 2,
      view: "compare",
      asks: true,
      points: null,
      reason: "Due: you read this card on 2026-12-21 at src/auth/login.ts (#21). Meeting 2 of 3.",
      earlier: { state: "shown", pr: 21, path: "src/auth/login.ts", text: fixtureHunk("first-catch") },
    });
    expect(hunksOf(second.shown).map((hunk) => hunk.text)).toEqual([fixtureHunk("second-catch")]);
    const pointTexts = opened.cards?.open?.full?.points.map((point) => point.text) ?? [];
    expect(pointTexts).toHaveLength(3);
    for (const response of responses.slice(beforeSecond)) {
      for (const point of pointTexts) expect(response).not.toContain(point);
    }

    const answered = await second.card({ action: "answer_card", card: CARD, words: CARD_WORDS });
    expect(answered.cards?.open?.points?.map((point) => point.text)).toEqual(pointTexts);
    const marked = await second.card({ action: "self_mark", card: CARD, ticked: ["a", "b", "c"] });
    expect(marked.cards?.open?.outcome).toBe("Meeting 2 of 3 recorded. Returns after 2026-12-31.");
    const restarted = await start(SECOND, 25);
    const reloaded = await view(await restarted.get(`/api/unit?ref=${encodeURIComponent(SECOND)}`));
    expect(reloaded.cards?.open).toMatchObject({ state: "marked", words: CARD_WORDS });

    expect(await promptCompleted(25)).toBe(true);
    expect(await promptCompleted(26)).toBe(false);

    expect(filesUnder(config)).toEqual([
      join("records", "octo__widgets__21.jsonl"),
      join("records", "octo__widgets__21.md"),
      join("records", "octo__widgets__22.jsonl"),
      "settings.json",
    ]);
    expect(typesIn(21)).toEqual([
      "unit_opened",
      "card_matched",
      "stop_shown",
      "prompt_offered",
      "card_shown",
      "prompt_answered",
      "card_shown",
      "self_marked",
      "unit_closed",
    ]);
    expect(typesIn(22)).toEqual([
      "unit_opened",
      "card_matched",
      "stop_shown",
      "card_shown",
      "prompt_offered",
      "prompt_answered",
      "card_self_marked",
    ]);
    expect(record(21)).toContain(AREA_WORDS);
    expect(record(22)).toContain(CARD_WORDS);

    const lines = changedLines("fixtures/meetings");
    expect(lines.length).toBeGreaterThan(4);
    for (const name of filesUnder(records)) {
      const content = readFileSync(join(records, name), "utf8");
      expect(leakedLines(content, lines)).toEqual([]);
      expect(content).not.toMatch(FORBIDDEN);
    }
    for (const response of responses) expect(response).not.toMatch(FORBIDDEN);
    expect(existsSync(marker)).toBe(false);
  });

  it("builds a page script without the YAML parser", () => {
    const assets = join(repo, "packages/web/dist/assets");
    const scripts = readdirSync(assets).filter((name) => name.endsWith(".js"));
    expect(scripts).toHaveLength(1);
    for (const name of scripts) {
      expect(readFileSync(join(assets, name), "utf8")).not.toContain("Alias resolution is disabled");
    }
  });
});
