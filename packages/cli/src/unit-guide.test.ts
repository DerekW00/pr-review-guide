import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Guide,
  hunkLines,
  RecordEvent,
  type GuideView,
  type HunkView,
  type PrInfo,
  type PrRef,
  type UnitView,
} from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { servePrs, type FixturePr } from "./fixtures-runner.js";
import type { Runner } from "./gh.js";
import { importGuide } from "./guide-command.js";
import { createWorkbench, type Workbench } from "./workbench.js";

const fixtures = new URL("../../../fixtures/", import.meta.url);

const prs: readonly FixturePr[] = readdirSync(new URL("prs/", fixtures)).map((name) => {
  const pr = JSON.parse(readFileSync(new URL(`prs/${name}`, fixtures), "utf8")) as PrInfo;
  return { ...pr, state: "open", mergedAt: null, comments: [] };
});

const BOTTOM: PrRef = { owner: "better-auth", repo: "better-auth", number: 13094 };
const TOP: PrRef = { ...BOTTOM, number: 13095 };
const DOCS: PrRef = { owner: "honojs", repo: "hono", number: 5527 };
const STORED = "better-auth__better-auth__13094.json";
const NOT_AVAILABLE = "The model order is not available. Reload the page.";

function guideFile(name: string): string {
  return fileURLToPath(new URL(`guides/${name}`, fixtures));
}

const written = Guide.parse(JSON.parse(readFileSync(guideFile(STORED), "utf8")));
const modelTexts = [
  written.summary!,
  ...written.stops.flatMap((stop) => [stop.title, stop.reason, stop.look!]),
  ...written.concepts!.flatMap(({ name, explains, here, question, points }) => [name, explains, here.text, question, ...points]),
  ...written.context.map((each) => each.text),
  written.question,
  written.raiseDepth!.reason,
];

let configDir: string;
let recordDir: string;
let served: Runner;

const run: Runner = async (args) => served(args);

function settings(route: "agent" | "api" | null = "agent"): void {
  const repos = ["better-auth/better-auth", "honojs/hono"];
  writeFileSync(
    join(configDir, "settings.json"),
    JSON.stringify({
      recordDirs: Object.fromEntries(repos.map((repo) => [repo, recordDir])),
      ...(route ? { modelRoute: Object.fromEntries(repos.map((repo) => [repo, route])) } : {}),
    }),
  );
}

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-unit-guide-"));
  recordDir = join(configDir, "records");
  served = servePrs(prs);
  settings();
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

function workbench(): Workbench {
  return createWorkbench({ run, configDir, now: () => new Date(2026, 11, 22, 10) });
}

function bringIn(name = STORED): Promise<string> {
  return importGuide(workbench(), configDir, guideFile(name));
}

function breakStored(): void {
  mkdirSync(join(configDir, "guides"), { recursive: true });
  writeFileSync(join(configDir, "guides", STORED), "{");
}

function push(number: number): void {
  served = servePrs(prs.map((pr) => (pr.ref.number === number ? { ...pr, headSha: "f".repeat(40) } : pr)));
}

function hunksOf(view: UnitView): HunkView[] {
  return view.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
}

function hunkOf(view: UnitView, number = 13094): HunkView {
  return hunksOf(view).find((hunk) => hunk.part.pr === number)!;
}

function mark(bench: Workbench, view: UnitView, number?: number): Promise<UnitView> {
  return bench.act(TOP, { action: "mark", part: hunkOf(view, number).part, mark: "explained" });
}

function opened(guide: GuideView | undefined) {
  if (guide?.state !== "open") throw new Error(`guide is ${guide?.state}`);
  return guide;
}

function record(extension = "jsonl"): string {
  const path = join(recordDir, `better-auth__better-auth__13094.${extension}`);
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

function events(): RecordEvent[] {
  return record()
    .split("\n")
    .filter(Boolean)
    .map((line) => RecordEvent.parse(JSON.parse(line)));
}

describe("guide in the unit view", () => {
  it("is off by default", async () => {
    await bringIn();
    settings(null);
    expect("guide" in (await workbench().unit(TOP))).toBe(false);
    breakStored();
    expect("guide" in (await workbench().unit(TOP))).toBe(false);
  });

  it("shows a stored guide with the api route as with the agent route", async () => {
    await bringIn();
    const withAgent = (await workbench().unit(TOP)).guide;
    settings("api");
    expect((await workbench().unit(TOP)).guide).toEqual(withAgent);
    expect(withAgent).toBeDefined();
  });

  it("opens the guide of a Skim unit at once", async () => {
    await bringIn("honojs__hono__5527.json");
    const view = await workbench().unit(DOCS);
    expect(view.depth).toBe("Skim");
    expect(opened(view.guide).stops).toHaveLength(2);
  });

  it("opens a stored guide with texts longer than a model may write now", async () => {
    await bringIn();
    const path = join(configDir, "guides", STORED);
    const summary = "s".repeat(600);
    writeFileSync(path, JSON.stringify({ ...(JSON.parse(readFileSync(path, "utf8")) as object), summary }));

    expect(opened((await workbench().unit(TOP)).guide).summary).toBe(summary);
  });

  it("is open on a Deep unit before any mark and moves nothing", async () => {
    const plain = await workbench().unit(TOP);
    const queued = await workbench().queue();
    await bringIn();
    const bench = workbench();
    const after = await bench.unit(TOP);
    const guide = opened(after.guide);
    expect(after.openHunks).toBe(21);
    expect(guide.summary).toBe(written.summary);
    expect(guide.stops.map(({ kind, look }) => ({ kind, look }))).toEqual(
      written.stops.map(({ kind, look }) => ({ kind, look })),
    );
    expect(guide.concepts.map(({ id, name, stopId }) => ({ id, name, stopId }))).toEqual([
      { id: "c1", name: written.concepts![0]!.name, stopId: "g2" },
      { id: "c2", name: written.concepts![1]!.name, stopId: "g1" },
    ]);
    expect(guide.stops.map((stop) => stop.id)).toEqual(["g1", "g2", "g3", "g4"]);
    expect(guide.stops.flatMap((stop) => stop.hunks)).toHaveLength(21);
    expect(guide.question).toBe(written.question);
    expect(guide.context.map((each) => each.cite?.pr ?? null)).toEqual([13094, null]);

    const source = hunksOf(after).find(
      ({ part, oldRange }) =>
        part.pr === 13095 && part.path.endsWith("jwt/index.ts") && oldRange.start <= 230 && 230 < oldRange.start + oldRange.count,
    )!;
    const line = hunkLines(source, source.text).find((each) => each.side === "old" && each.fileLine === 230)!;
    expect(guide.raised).toEqual({
      depth: "Critical",
      reason: written.raiseDepth!.reason,
      cite: { pr: 13095, path: "packages/better-auth/src/plugins/jwt/index.ts", side: "old", line: 230, text: line.text },
    });

    const stops = (each: UnitView) => each.layers.map((layer) => layer.stops.map((stop) => [stop.id, stop.hunks.map((hunk) => hunk.part)]));
    expect([after.depth, after.ruleDepth, after.timeBand]).toEqual([plain.depth, plain.ruleDepth, plain.timeBand]);
    expect(stops(after)).toEqual(stops(plain));
    expect((await workbench().queue()).items.map((item) => item.id)).toEqual(queued.items.map((item) => item.id));
  });

  it("stays open when the only mark is taken back", async () => {
    await bringIn();
    const bench = workbench();
    const view = await bench.unit(TOP);
    expect((await mark(bench, view)).guide).toMatchObject({ state: "open" });
    const after = await bench.act(TOP, { action: "withdraw", parts: [hunkOf(view).part] });
    expect(after.guide).toEqual(opened(view.guide));
  });

  it("is outdated after a push, also in the view that a mark returns", async () => {
    await bringIn();
    push(13095);
    const bench = workbench();
    const view = await bench.unit(TOP);
    expect(view.guide).toEqual({ state: "outdated" });
    expect((await mark(bench, view, 13095)).guide).toEqual({ state: "outdated" });
  });

  it("drops a raise that the rules reached", async () => {
    await bringIn();
    mkdirSync(join(configDir, "rules"));
    const rule = { id: "own-jwt", area: "auth", label: "Confirmed", reason: "Key code changed", paths: ["**/jwt/**"] };
    writeFileSync(join(configDir, "rules", "better-auth__better-auth.json"), JSON.stringify({ rules: [rule] }));
    const bench = workbench();
    const view = await mark(bench, await bench.unit(TOP));
    expect(view.depth).toBe("Critical");
    expect(opened(view.guide).raised).toBeNull();
  });

  it("opens the unit with a broken guide", async () => {
    breakStored();
    const bench = workbench();
    const view = await bench.unit(TOP);
    expect(view.guide).toEqual({ state: "unreadable" });
    const after = await mark(bench, view);
    expect(after.openHunks).toBe(20);
    expect(after.guide).toEqual({ state: "unreadable" });
  });
});

describe("guide_shown", () => {
  it("records each hunk of a model stop once, at the commit of its PR", async () => {
    await bringIn();
    const bench = workbench();
    const view = await mark(bench, await bench.unit(TOP));
    const stop = opened(view.guide).stops[2]!;

    await bench.act(TOP, { action: "guide_shown", stopId: "g3" });
    const shown = events().filter((event) => event.type === "stop_shown");
    expect(shown).toHaveLength(3);
    const commits = new Map(view.layers.map((layer) => [layer.ref.number, layer.commit]));
    expect(shown.map(({ pr, path, contentHash, occurrence }) => ({ pr, path, contentHash, occurrence }))).toEqual(
      expect.arrayContaining([...stop.hunks]),
    );
    for (const event of shown) expect(event.commit).toBe(commits.get(event.pr));
    expect(new Set(shown.map((event) => event.commit)).size).toBe(2);

    const before = record();
    await bench.act(TOP, { action: "guide_shown", stopId: "g3" });
    expect(record()).toBe(before);
  });

  it("is refused with no open guide and for a stop that is not there", async () => {
    breakStored();
    await expect(workbench().act(TOP, { action: "guide_shown", stopId: "g3" })).rejects.toMatchObject({
      name: "UserError",
      message: NOT_AVAILABLE,
    });
    expect(record()).toBe("");

    await bringIn();
    const bench = workbench();
    await mark(bench, await bench.unit(TOP));
    const before = record();
    await expect(bench.act(TOP, { action: "guide_shown", stopId: "g9" })).rejects.toThrow(NOT_AVAILABLE);
    expect(record()).toBe(before);
  });

  it("leaves no model text in the record", async () => {
    await bringIn();
    const bench = workbench();
    await mark(bench, await bench.unit(BOTTOM));
    await bench.act(TOP, { action: "guide_shown", stopId: "g1" });
    await bench.act(TOP, { action: "close", endState: "open_gaps" });
    for (const extension of ["jsonl", "md"]) {
      const saved = record(extension);
      expect(saved).not.toBe("");
      expect(modelTexts.filter((text) => saved.includes(text))).toEqual([]);
    }
  });
});
