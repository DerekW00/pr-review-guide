import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PartKey,
  TimeFile,
  type GuideStopView,
  type QueueView,
  type ReadingView,
  type UnitView,
} from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeKit, type FakeKit } from "./fake-kit.fixtures.js";
import { servePrs } from "./fixtures-runner.js";
import { importGuide } from "./guide-command.js";
import { writeGuide } from "./guide-store.js";
import { DEEP, DEEP_UNIT, hunksOf, SKIM, startWorld, STORED, type LiveWorld } from "./live-desk.fixtures.js";
import { switchPath, timePath } from "./time-store.js";
import { createWorkbench } from "./workbench.js";

const HONO = "honojs/hono#5670";
const PART = PartKey.parse({ pr: 1, path: "src/a.ts", contentHash: "0123456789abcdef", occurrence: 0 });
const guideFile = fileURLToPath(new URL(`../../../fixtures/guides/${STORED}`, import.meta.url));

let world: LiveWorld;
let kit: FakeKit;
let reads: string[];

beforeEach(async () => {
  kit = fakeKit("claude", "Claude");
  world = await startWorld([kit]);
  reads = [];
  world.beforeRead = (path) => void reads.push(path);
  const bench = createWorkbench({ run: servePrs(world.prs), configDir: world.configDir, now: () => world.clock });
  await importGuide(bench, world.configDir, guideFile);
});

afterEach(async () => {
  await world.close();
});

function stopsOf(view: UnitView): readonly GuideStopView[] {
  if (view.guide?.state !== "open") throw new Error(`guide is ${view.guide?.state}`);
  return view.guide.stops;
}

function firstPart(parts: readonly PartKey[] = []): PartKey {
  const [first] = parts;
  if (!first) throw new Error("no hunk");
  return first;
}

function firstOf(view: UnitView, index: number): PartKey {
  return firstPart(stopsOf(view)[index]?.hunks);
}

function readingOf({ reading }: UnitView): ReadingView {
  if (!reading) throw new Error("no reading");
  return reading;
}

function spent(first: PartKey | null, seconds = 600, endSeen = true) {
  return { first, seconds, endSeen };
}

async function sendTime(sections: readonly object[], concepts: readonly string[] = [], ref = DEEP): Promise<ReadingView | null> {
  const response = await world.send("/api/unit/time", { ref, sections, concepts });
  const body = await response.text();
  if (response.status !== 200) throw new Error(body);
  const answer: { reading: ReadingView | null } = JSON.parse(body);
  return answer.reading;
}

async function queue(): Promise<QueueView> {
  const view: QueueView = JSON.parse(await (await world.send("/api/queue")).text());
  return view;
}

function kept(unit = DEEP_UNIT): TimeFile {
  return TimeFile.parse(JSON.parse(readFileSync(timePath(world.records, unit), "utf8")));
}

function names(): string[] {
  try {
    return readdirSync(world.records).sort();
  } catch {
    return [];
  }
}

function put(unit: string, over: Partial<TimeFile>): void {
  const file = { version: 1, unit, depth: "Standard", lines: 60, prs: 1, last: null, sections: [], concepts: [], ...over };
  mkdirSync(world.records, { recursive: true });
  writeFileSync(timePath(world.records, unit), JSON.stringify(TimeFile.parse(file)));
}

function putQuickUnits(depth: "Standard" | "Critical" = "Standard"): void {
  for (let number = 1; number <= 5; number += 1) {
    const first = { ...PART, pr: number };
    put(`octo/widgets#${number}`, {
      depth,
      sections: [{ first, lines: 60, seconds: 600, endSeen: true, day: "2026-12-20" }],
    });
  }
}

describe("the time of a unit", () => {
  it("changes nothing but the new field while there is no file, and writes none", async () => {
    const on = await world.unit();
    writeFileSync(switchPath(world.configDir), JSON.stringify({ version: 1, on: false }));
    const { reading, ...rest } = on;
    expect(await world.unit()).toEqual(rest);
    expect(reading).toMatchObject({
      keptIn: { host: hostname(), folder: world.records },
      resume: null,
      readStops: [],
      explained: [],
    });
    expect(names()).toEqual([]);
  });

  it("fills in the lines, the depth, the PRs and the concept names itself", async () => {
    const view = await world.unit();
    const all = stopsOf(view).map((_, index) => spent(firstOf(view, index)));
    const answer = await sendTime([spent(null, 40), ...all], ["c1"]);
    const file = kept();
    const lines = view.layers.reduce((sum, layer) => sum + layer.logicLines, 0);
    expect(file).toMatchObject({ unit: DEEP_UNIT, depth: "Deep", lines, prs: 2, last: firstOf(view, 3) });
    expect(file.sections.map(({ first }) => first)).toEqual([null, ...stopsOf(view).map(({ hunks }) => hunks[0])]);
    expect(file.sections.reduce((sum, section) => sum + section.lines, 0)).toBe(lines);
    expect(file.sections.every(({ day }) => day === "2026-12-23")).toBe(true);
    expect(file.concepts).toEqual([{ name: "A fallback for rows older than a column", day: "2026-12-23" }]);
    expect(names()).toEqual(["better-auth__better-auth__13094.time.json"]);
    expect(statSync(timePath(world.records, DEEP_UNIT)).mode & 0o777).toBe(0o600);
    expect(answer).toMatchObject({ readStops: ["g1", "g2", "g3", "g4"], flagged: [] });
    expect((await world.unit()).reading).toEqual(answer);
  });

  it("ignores a section and a concept that it does not know, and writes no file for them", async () => {
    const view = await world.unit();
    const inside = stopsOf(view)[0]?.hunks[1];
    if (!inside) throw new Error("the first section has one hunk");
    const unknown = { ...firstOf(view, 0), path: "src/other.ts" };
    expect(await sendTime([spent(unknown), spent(inside)], ["c9"])).toEqual(view.reading);
    expect(names()).toEqual([]);
    await sendTime([spent(unknown), spent(firstOf(view, 1))], ["c9"]);
    expect(kept().sections.map(({ first }) => first)).toEqual([firstOf(view, 1)]);
    expect(kept().concepts).toEqual([]);
  });

  it("measures nothing without a guide", async () => {
    const view = await world.unit(SKIM);
    await sendTime([spent(null), spent(hunksOf(view)[0]?.part ?? null)], [], SKIM);
    expect(names()).toEqual([]);
  });

  it("gives the place where the reader left, and the flagged sections not read to the end", async () => {
    const view = await world.unit();
    expect(readingOf(view).flagged.map(({ stopId }) => stopId)).toContain("g2");
    await sendTime([spent(firstOf(view, 0)), spent(firstOf(view, 1), 30, false)]);
    world.clock = new Date(2026, 11, 25, 10);
    const reading = readingOf(await world.unit());
    expect(reading.resume).toEqual({ stopId: "g2", leftAt: 2, day: "2026-12-23" });
    expect(reading.flagged.map(({ stopId }) => stopId)).toContain("g2");
    expect(reading.flagged.map(({ stopId }) => stopId)).not.toContain("g1");
  });

  it("keeps its file when the bottom PR leaves the stack, and does not name itself as another unit", async () => {
    const view = await world.unit();
    await world.act({ action: "opened" });
    await sendTime([spent(firstOf(view, 0))], ["c1"]);
    world.prs = world.prs
      .filter(({ ref }) => ref.number !== 13094)
      .map((pr) => (pr.ref.number === 13095 ? { ...pr, baseBranch: "main" } : pr));
    const alone = await world.unit();
    expect(alone.id).toBe(DEEP);
    const hunks = hunksOf(alone).map(({ part }) => part);
    const cite = { part: firstPart(hunks), line: 1 };
    await writeGuide(world.configDir, {
      unit: DEEP,
      commits: alone.layers.map(({ ref, commit }) => ({ pr: ref.number, commit })),
      stops: [{ title: "All", reason: "One change.", cite, hunks }],
      concepts: [
        {
          name: "A fallback for rows older than a column",
          explains: "Old rows have no value.",
          question: "What do they get?",
          points: ["A default"],
          here: { text: "Here.", cite },
        },
      ],
      context: [],
      question: "Why?",
      raiseDepth: null,
    });
    const after = await world.unit();
    expect(stopsOf(after)).toHaveLength(1);
    expect(readingOf(after)).toMatchObject({ explained: [], resume: { stopId: "g1" } });
    await sendTime([spent(firstOf(after, 0))]);
    expect(kept()).toMatchObject({ unit: DEEP_UNIT, prs: 1 });
    expect(names()).toEqual(["better-auth__better-auth__13094.jsonl", "better-auth__better-auth__13094.time.json"]);
  });

  it("names the unit and the day where a concept was explained before", async () => {
    put("octo/widgets#47", { concepts: [{ name: "a fallback for rows older than a column!", day: "2026-12-11" }] });
    expect(readingOf(await world.unit()).explained).toEqual([
      { conceptId: "c1", day: "2026-12-11", unit: "octo/widgets#47" },
    ]);
  });

  it("opens the unit with a broken file, says nothing from it and leaves it", async () => {
    mkdirSync(world.records);
    const path = timePath(world.records, DEEP_UNIT);
    writeFileSync(path, "{");
    const view = await world.unit();
    expect(view.reading).toMatchObject({ unreadable: true, resume: null, flagged: [], readStops: [] });
    expect(await sendTime([spent(firstOf(view, 0))])).toEqual(view.reading);
    expect(readFileSync(path, "utf8")).toBe("{");
    expect((await queue()).items).toHaveLength(5);
  });
});

describe("the time route", () => {
  it("asks GitHub for nothing while the unit is held, and starts no model", async () => {
    const view = await world.unit();
    const checks = kit.checks.length;
    reads.length = 0;
    await sendTime([spent(firstOf(view, 0))]);
    expect(reads).toEqual([]);
    expect(kit.checks).toHaveLength(checks);
    expect(kit.calls).toEqual([]);
  });

  it("loads the unit once after a restart", async () => {
    const view = await world.unit();
    await world.restart();
    await sendTime([spent(firstOf(view, 0))]);
    expect(reads.length).toBeGreaterThan(0);
    reads.length = 0;
    await sendTime([spent(firstOf(view, 0))]);
    expect(reads).toEqual([]);
    expect(kept().sections).toMatchObject([{ seconds: 1200 }]);
  });

  it("does not wait behind a mark", async () => {
    const view = await world.unit();
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let waiting = false;
    world.beforeRead = () => {
      waiting = true;
      return gate;
    };
    let ended = false;
    const marked = world.act({ action: "mark", part: firstOf(view, 0), mark: "explained" }).finally(() => (ended = true));
    await vi.waitFor(() => expect(waiting).toBe(true));
    expect(await sendTime([spent(firstOf(view, 0))])).toMatchObject({ readStops: ["g1"] });
    expect(ended).toBe(false);
    release();
    expect((await marked).openHunks).toBe(view.openHunks - 1);
  });

  it("leaves the record and the time file whole when marks and times arrive together", async () => {
    const view = await world.unit();
    const parts = hunksOf(view).map(({ part }) => part);
    await Promise.all(
      parts.flatMap((part, index) => [
        world.act({ action: "mark", part, mark: "explained" }),
        sendTime([spent(firstOf(view, index % 4), 10), spent(null, 1)]),
      ]),
    );
    expect(world.events().filter(({ type }) => type === "self_marked")).toHaveLength(parts.length);
    const seconds = kept().sections.reduce((sum, section) => sum + section.seconds, 0);
    expect(seconds).toBe(parts.length * 11);
    expect(names()).toHaveLength(2);
    expect((await world.unit()).openHunks).toBe(0);
  });
});

describe("off and delete", () => {
  it("reads, writes and shows nothing while it is off", async () => {
    const plain = await world.unit(HONO);
    const rows = (await queue()).items.map(({ minutes }) => minutes);
    const view = await world.unit();
    await sendTime([spent(firstOf(view, 0))]);
    putQuickUnits();
    const before = readFileSync(timePath(world.records, DEEP_UNIT), "utf8");
    expect((await world.send("/api/reading-time", { on: false })).status).toBe(200);
    reads.length = 0;
    expect(await sendTime([spent(firstOf(view, 0))])).toBeNull();
    expect(reads).toEqual([]);
    expect(readFileSync(timePath(world.records, DEEP_UNIT), "utf8")).toBe(before);
    expect(await world.unit()).not.toHaveProperty("reading");
    expect(await world.act({ action: "opened" })).not.toHaveProperty("reading");
    expect((await world.unit(HONO)).minutes).toEqual(plain.minutes);
    expect((await queue()).items.map(({ minutes }) => minutes)).toEqual(rows);

    expect((await world.send("/api/reading-time", { on: true })).status).toBe(200);
    expect(readingOf(await world.unit()).readStops).toEqual(["g1"]);
  });

  it("deletes the reading times and keeps the record", async () => {
    const view = await world.unit();
    await world.act({ action: "opened" });
    await sendTime([spent(firstOf(view, 0))]);
    putQuickUnits();
    expect((await world.send("/api/reading-time", { delete: "all" })).status).toBe(200);
    expect(names()).toEqual(["better-auth__better-auth__13094.jsonl"]);
    expect((await world.unit()).reading).toEqual(view.reading);
  });
});

describe("delete with a file that prg cannot read", () => {
  it("answers with the name of the file that stays, and deletes the others", async () => {
    putQuickUnits();
    const broken = timePath(world.records, DEEP_UNIT);
    writeFileSync(broken, "{");
    const response = await world.send("/api/reading-time", { delete: "all" });
    expect(response.status).toBe(409);
    expect(await response.text()).toContain(broken);
    expect(names()).toEqual(["better-auth__better-auth__13094.time.json"]);
  });
});

describe("learned minutes", () => {
  it("shortens a Skim or Standard unit after 5 units, in the queue and on the page alike", async () => {
    const minutesOf = async (ref: string) => (await queue()).items.find(({ id }) => id === ref)?.minutes;
    expect(await minutesOf(SKIM)).toEqual({ shown: 5, units: 0 });
    const critical = await minutesOf(HONO);
    putQuickUnits();
    expect(await minutesOf(SKIM)).toEqual({ shown: 3, units: 5 });
    expect((await world.unit(SKIM)).minutes).toEqual(await minutesOf(SKIM));
    expect(await minutesOf(HONO)).toEqual(critical);
    expect((await world.unit(HONO)).minutes).toEqual(critical);
  });

  it("never shortens a Critical unit, however fast the earlier ones were", async () => {
    const before = (await world.unit(HONO)).minutes;
    putQuickUnits("Critical");
    expect((await world.unit(HONO)).minutes).toEqual(before);
  });
});

describe("a habit", () => {
  it("changes nothing in the view, the order or what a model and a context command get", async () => {
    const settings = JSON.parse(readFileSync(join(world.configDir, "settings.json"), "utf8"));
    const contextCommand = { "better-auth/better-auth": { command: ["/usr/bin/true"] } };
    writeFileSync(join(world.configDir, "settings.json"), JSON.stringify({ ...settings, contextCommand }));
    const bench = createWorkbench({
      run: servePrs(world.prs),
      configDir: world.configDir,
      now: () => world.clock,
      kits: [kit],
    });
    const ref = { owner: "better-auth", repo: "better-auth", number: 13095 };
    const seen = async () => {
      const { reading: _reading, minutes: _minutes, ...view } = await bench.unit(ref);
      const { items, hidden } = await bench.queue();
      const rows = [...items, ...hidden].map(({ minutes: _shown, ...row }) => row);
      return { view, rows, source: await bench.guideSource(ref) };
    };
    const before = await seen();
    expect(before.view.about?.command).toMatchObject({ state: "set", key: expect.any(String) });
    const firsts = stopsOf(await world.unit()).map(({ hunks }) => hunks[0] ?? null);
    let seed = 11;
    const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
    for (let round = 0; round < 200; round += 1) {
      const sections = [null, ...firsts]
        .filter(() => random(3) > 0)
        .map((first) => ({
          first,
          lines: random(90),
          seconds: random(4000),
          endSeen: random(2) === 0,
          day: `2026-12-${10 + random(14)}`,
        }));
      const depths = ["Skim", "Standard", "Deep", "Critical"] as const;
      put(round % 2 === 0 ? DEEP_UNIT : `octo/widgets#${round}`, {
        depth: depths[random(4)] ?? "Skim",
        lines: random(200),
        last: firsts[random(4)] ?? null,
        sections,
      });
      expect(await seen()).toEqual(before);
    }
  }, 60_000);
});
