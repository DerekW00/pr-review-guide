import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  END_STATES,
  parseFile,
  planCheck,
  RecordEvent,
  UnitAction,
  type ChangedFile,
  type HunkView,
  type PrInfo,
  type PrRef,
  type UnitView,
} from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { servePrs, type FixturePr } from "./fixtures-runner.js";
import type { Runner } from "./gh.js";
import { runToday } from "./today.js";
import { createWorkbench, type Workbench } from "./workbench.js";

const fixtures = new URL("../../../fixtures/", import.meta.url);

const prs: readonly FixturePr[] = readdirSync(new URL("prs/", fixtures)).map((name) => {
  const pr = JSON.parse(readFileSync(new URL(`prs/${name}`, fixtures), "utf8")) as PrInfo;
  const threads = new URL(`threads/${name}`, fixtures);
  const comments = existsSync(fileURLToPath(threads))
    ? (JSON.parse(readFileSync(threads, "utf8")) as object[])
    : [];
  return { ...pr, state: "open", mergedAt: null, comments };
});

const BOTTOM: PrRef = { owner: "better-auth", repo: "better-auth", number: 13094 };
const TOP: PrRef = { ...BOTTOM, number: 13095 };
const HONO: PrRef = { owner: "honojs", repo: "hono", number: 5670 };
const DOCS: PrRef = { ...HONO, number: 5527 };
const UNIT = "better-auth/better-auth#13094";
const NEW_SHA = "f".repeat(40);
const NO_MARK = "One of these hunks has no mark to take back, so none was changed. Reload the page.";

let configDir: string;
let recordDir: string;
let served: Runner;
let calls: string[];

const run: Runner = async (args) => {
  calls.push(args[3] ?? "");
  return served(args);
};

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-unit-"));
  recordDir = join(configDir, "records");
  const recordDirs = { "better-auth/better-auth": recordDir, "honojs/hono": recordDir };
  writeFileSync(join(configDir, "settings.json"), JSON.stringify({ recordDirs }));
  served = servePrs(prs);
  calls = [];
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

function workbench(): Workbench {
  return createWorkbench({ run, configDir, now: () => new Date(2026, 11, 22, 10) });
}

function changedPatch(file: ChangedFile): ChangedFile {
  return { ...file, patch: (file.patch ?? "").replace(/^\+.*$/m, (line) => `${line} changed`) };
}

function push(number: number, change: (file: ChangedFile) => ChangedFile = (file) => file, path = ""): void {
  served = servePrs(
    prs.map((pr) =>
      pr.ref.number === number
        ? { ...pr, headSha: NEW_SHA, files: pr.files.map((file) => (file.path.endsWith(path) ? change(file) : file)) }
        : pr,
    ),
  );
}

function hunksOf(view: UnitView): HunkView[] {
  return view.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
}

function hunkIn(view: UnitView, number: number, path: string): HunkView {
  const found = hunksOf(view).find((hunk) => hunk.part.pr === number && hunk.part.path.endsWith(path));
  if (!found) throw new Error(`no hunk of ${path} in ${number}`);
  return found;
}

function at({ part, newRange }: HunkView): string {
  return `${part.path}:${newRange.start}`;
}

function mark(hunk: HunkView, value: "explained" | "gap" | "skip" | "not_applicable"): UnitAction {
  return { action: "mark", part: hunk.part, mark: value };
}

function withdraw(...hunks: readonly HunkView[]): UnitAction {
  return { action: "withdraw", parts: hunks.map((hunk) => hunk.part) };
}

function files(): string[] {
  return existsSync(recordDir) ? readdirSync(recordDir).sort() : [];
}

function text(name = "better-auth__better-auth__13094.jsonl"): string {
  return readFileSync(join(recordDir, name), "utf8");
}

function events(name?: string): RecordEvent[] {
  return text(name)
    .trimEnd()
    .split("\n")
    .map((line) => RecordEvent.parse(JSON.parse(line)));
}

async function explainAll(bench: Workbench, view: UnitView, except: readonly HunkView[] = []): Promise<void> {
  const skipped = new Set(except.map((hunk) => JSON.stringify(hunk.part)));
  for (const hunk of hunksOf(view)) {
    if (!skipped.has(JSON.stringify(hunk.part))) await bench.act(TOP, mark(hunk, "explained"));
  }
}

describe("unit", () => {
  it.each([TOP, BOTTOM])("reads the whole stack for %o", async (ref) => {
    const view = await workbench().unit(ref);
    expect(view).toMatchObject({ id: UNIT, depth: "Deep", ruleDepth: "Deep", override: null, openHunks: 21, endState: null });
    expect(view.layers.map((layer) => layer.ref.number)).toEqual([13094, 13095]);
    expect(view.layers[0]?.stops.map((stop) => [stop.id, stop.hunks.length])).toEqual([
      ["auth", 14],
      ["not-placed", 3],
    ]);
  });

  it("puts every hunk of every fixture into one stop", async () => {
    writeFileSync(
      join(configDir, "settings.json"),
      JSON.stringify({ recordDirs: Object.fromEntries(prs.map(({ ref }) => [`${ref.owner}/${ref.repo}`, recordDir])) }),
    );
    for (const pr of prs) {
      const view = await workbench().unit(pr.ref);
      const layer = view.layers.find((each) => each.ref.number === pr.ref.number);
      const stops = layer?.stops.map(({ id, title, hunks }) => ({ id, title, hunks: hunks.map((hunk) => hunk.part) })) ?? [];
      expect(planCheck(pr.files.flatMap(parseFile), stops)).toEqual({ ok: true });
      for (const hunk of layer?.stops.flatMap((stop) => stop.hunks) ?? []) expect(hunk.text).toMatch(/^@@ /);
    }
  });

  it("places threads on hunks and keeps the rest with the layer", async () => {
    const view = await workbench().unit(BOTTOM);
    const hunk = hunksOf(view).find((each) => each.threads.some((thread) => thread.line === 451));
    expect(hunk?.newRange.start).toBe(430);
    expect(view.layers[0]?.otherThreads.map(({ side, outdated }) => [side, outdated])).toEqual([
      ["new", true],
      ["file", false],
    ]);
  });

  it("opens a layer whose threads cannot be read", async () => {
    const inner = served;
    served = async (args) =>
      args[3]?.includes("13094/comments") ? { code: 1, stdout: "", stderr: "gh: Server Error (HTTP 500)" } : inner(args);
    const view = await workbench().unit(BOTTOM);
    expect(view.layers[0]?.notChecked).toContain("review threads: could not be read from GitHub");
    expect(view.layers[1]?.notChecked).not.toContain("review threads: could not be read from GitHub");
  });

  it.each([
    ["the default pack", null, "Critical", false],
    ["ci set to Standard", "Standard", "Standard", false],
    ["ci set to Skim", "Skim", "Standard", true],
  ])("says whether size decides with %s", async (_, ci, depth, sizeDecides) => {
    if (ci) {
      mkdirSync(join(configDir, "rules"));
      writeFileSync(join(configDir, "rules", "honojs__hono.json"), JSON.stringify({ areaDepths: { ci }, rules: [] }));
    }
    const view = await workbench().unit(HONO);
    expect(view.layers[0]).toMatchObject({ depth, sizeDecides });
  });

  it("says size decides for a PR with no hit", async () => {
    const view = await workbench().unit(DOCS);
    expect(view.layers[0]).toMatchObject({ hits: [], sizeDecides: true });
  });

  it("opens a unit with no hunk and closes it", async () => {
    const file = { status: "modified" as const, patch: null, additions: 0, deletions: 0 };
    served = servePrs([
      {
        ...prs[0]!,
        ref: HONO,
        comments: [],
        files: [
          { ...file, path: "logo.png", previousPath: null },
          { ...file, path: "b.ts", previousPath: "a.ts", status: "renamed" },
        ],
      },
    ]);
    const bench = workbench();
    const view = await bench.unit(HONO);
    expect(view.layers[0]?.stops).toEqual([]);
    expect(view.layers[0]?.notChecked).toHaveLength(2);
    await expect(bench.act(HONO, { action: "close", endState: "not_read_closely" })).resolves.toMatchObject({
      endState: "not_read_closely",
    });
  });

  it("refuses a repository with no record location before it reads the PR", async () => {
    const ref = { owner: "cli", repo: "cli", number: 14116 };
    const bench = workbench();
    await expect(bench.unit(ref)).rejects.toThrow(/recordDirs/);
    await expect(bench.act(ref, { action: "opened" })).rejects.toThrow(/recordDirs/);
    await expect(bench.recordPage(ref)).rejects.toThrow(/recordDirs/);
    expect(calls.filter((path) => path.includes("pulls"))).toEqual([]);
  });
});

describe("act", () => {
  it("writes nothing on unit alone and each opened and shown once", async () => {
    const bench = workbench();
    await bench.unit(TOP);
    expect(files()).toEqual([]);

    await bench.act(TOP, { action: "opened" });
    await bench.act(BOTTOM, { action: "opened" });
    expect(events()).toMatchObject([{ type: "unit_opened", unit: UNIT, prs: [13094, 13095], commit: prs.find((pr) => pr.ref.number === 13095)?.headSha }]);

    await bench.act(TOP, { action: "shown", pr: 13094, stopId: "auth" });
    await bench.act(TOP, { action: "shown", pr: 13094, stopId: "auth" });
    expect(events().filter((event) => event.type === "stop_shown")).toHaveLength(14);
  });

  it.each([
    ["explained", "explained", { type: "self_marked", result: "explained" }],
    ["gap", "gap", { type: "self_marked", result: "gap" }],
    ["skip", "skipped", { type: "skipped" }],
    ["not_applicable", "not_applicable", { type: "not_applicable" }],
  ] as const)("records the mark %s", async (value, status, event) => {
    const bench = workbench();
    const before = hunkIn(await bench.unit(TOP), 13094, "sign.ts");
    const after = await bench.act(TOP, mark(before, value));
    expect(hunkIn(after, 13094, "sign.ts").status).toBe(status);
    expect(events()).toEqual([
      {
        ...event,
        ...before.part,
        unit: UNIT,
        commit: prs.find((pr) => pr.ref.number === 13094)?.headSha,
        range: before.newRange,
        at: expect.any(String),
      },
    ]);
  });

  it("refuses a single skip mark on a hunk that already has a mark", async () => {
    const bench = workbench();
    const target = hunkIn(await bench.unit(TOP), 13094, "sign.ts");
    await bench.act(TOP, mark(target, "explained"));
    const before = text();
    await expect(bench.act(TOP, mark(target, "skip"))).rejects.toMatchObject({
      name: "UserError",
      message: "One of these hunks already has a mark, so none was changed. Reload the page.",
    });
    expect(text()).toBe(before);
  });

  function markFile(hunks: readonly HunkView[], value: "explained" | "gap" | "skip" | "not_applicable"): UnitAction {
    return { action: "mark_parts", parts: hunks.map((hunk) => hunk.part), mark: value };
  }

  it.each([
    ["explained", "explained", { type: "self_marked", result: "explained" }],
    ["gap", "gap", { type: "self_marked", result: "gap" }],
    ["skip", "skipped", { type: "skipped" }],
    ["not_applicable", "not_applicable", { type: "not_applicable" }],
  ] as const)("records the mark %s of several hunks as one event each", async (value, status, event) => {
    const bench = workbench();
    const hunks = hunksOf(await bench.unit(TOP)).slice(0, 3);
    const after = await bench.act(TOP, markFile(hunks, value));
    expect(hunksOf(after).map((hunk) => hunk.status)).toEqual(
      hunksOf(after).map((_, index) => (index < 3 ? status : "open")),
    );
    expect(events()).toEqual(
      hunks.map((hunk) => ({
        ...event,
        ...hunk.part,
        unit: UNIT,
        commit: prs.find((pr) => pr.ref.number === hunk.part.pr)?.headSha,
        range: hunk.newRange,
        at: expect.any(String),
      })),
    );
  });

  it("writes no mark of several when one of the hunks already has one", async () => {
    const bench = workbench();
    const hunks = hunksOf(await bench.unit(TOP)).slice(0, 3);
    await bench.act(TOP, mark(hunks[1]!, "skip"));
    const before = text();
    await expect(bench.act(TOP, markFile(hunks, "explained"))).rejects.toMatchObject({
      name: "UserError",
      message: "One of these hunks already has a mark, so none was changed. Reload the page.",
    });
    expect(text()).toBe(before);
  });

  it("writes no mark of several when one of the hunks changed on GitHub", async () => {
    const bench = workbench();
    const view = await bench.unit(TOP);
    const kept = hunkIn(view, 13094, "sign.ts");
    const changed = hunkIn(view, 13095, "jwt.test.ts");
    await bench.act(TOP, { action: "opened" });
    const before = text();
    push(13095, changedPatch, "jwt.test.ts");
    await expect(bench.act(TOP, markFile([kept, changed], "explained"))).rejects.toThrow(
      "This part changed on GitHub. Reload the page.",
    );
    expect(text()).toBe(before);
  });

  it.each(["explained", "gap", "skip", "not_applicable"] as const)("takes back the mark %s", async (value) => {
    const bench = workbench();
    const before = hunkIn(await bench.unit(TOP), 13094, "sign.ts");
    await bench.act(TOP, mark(before, value));
    const kept = text();
    const after = await bench.act(TOP, withdraw(before));
    expect(hunkIn(after, 13094, "sign.ts").status).toBe("open");
    expect(after.openHunks).toBe(21);
    expect(text().startsWith(kept)).toBe(true);
    expect(events().slice(1)).toEqual([
      {
        type: "mark_withdrawn",
        ...before.part,
        unit: UNIT,
        commit: prs.find((pr) => pr.ref.number === 13094)?.headSha,
        range: before.newRange,
        at: expect.any(String),
      },
    ]);
  });

  it("takes back the last mark first, and refuses when none is left", async () => {
    const bench = workbench();
    const hunk = hunkIn(await bench.unit(TOP), 13094, "sign.ts");
    await bench.act(TOP, mark(hunk, "gap"));
    await bench.act(TOP, mark(hunk, "explained"));
    expect(hunkIn(await bench.act(TOP, withdraw(hunk)), 13094, "sign.ts").status).toBe("gap");
    expect(hunkIn(await bench.act(TOP, withdraw(hunk)), 13094, "sign.ts").status).toBe("open");
    await expect(bench.act(TOP, withdraw(hunk))).rejects.toThrow(NO_MARK);
  });

  it("takes back a file mark in one request", async () => {
    const bench = workbench();
    const view = await bench.unit(TOP);
    const hunks = hunksOf(view).slice(0, 3);
    await bench.act(TOP, markFile(hunks, "explained"));
    const after = await bench.act(TOP, withdraw(...hunks));
    expect(hunksOf(after).map((hunk) => hunk.status)).toEqual(hunksOf(view).map(() => "open"));
    expect(events().slice(3)).toMatchObject(hunks.map((hunk) => ({ type: "mark_withdrawn", ...hunk.part })));
  });

  it("takes back nothing when one of the hunks has no mark", async () => {
    const bench = workbench();
    const hunks = hunksOf(await bench.unit(TOP)).slice(0, 3);
    await bench.act(TOP, markFile(hunks.slice(0, 2), "explained"));
    const before = text();
    await expect(bench.act(TOP, withdraw(...hunks))).rejects.toMatchObject({ name: "UserError", message: NO_MARK });
    expect(text()).toBe(before);
  });

  it("takes back nothing when one of the hunks changed on GitHub", async () => {
    const bench = workbench();
    const view = await bench.unit(TOP);
    const hunks = [hunkIn(view, 13094, "sign.ts"), hunkIn(view, 13095, "jwt.test.ts")];
    await bench.act(TOP, markFile(hunks, "explained"));
    const before = text();
    push(13095, changedPatch, "jwt.test.ts");
    await expect(bench.act(TOP, withdraw(...hunks))).rejects.toThrow("This part changed on GitHub. Reload the page.");
    expect(text()).toBe(before);
  });

  it("opens an ended unit again when an explanation is taken back, and refuses can_explain", async () => {
    const bench = workbench();
    const view = await bench.unit(TOP);
    const hunk = hunkIn(view, 13094, "sign.ts");
    await explainAll(bench, view);
    await bench.act(TOP, { action: "close", endState: "can_explain" });
    expect((await bench.queue()).items.map((item) => item.id)).not.toContain(UNIT);
    expect(await bench.act(TOP, withdraw(hunk))).toMatchObject({ endState: null, openHunks: 1 });
    expect((await bench.queue()).items.map((item) => item.id)).toContain(UNIT);
    await expect(bench.act(TOP, { action: "close", endState: "can_explain" })).rejects.toThrow(at(hunk));
  });

  it("refuses can_explain with a hunk left and names it", async () => {
    const bench = workbench();
    const view = await bench.unit(TOP);
    const left = hunkIn(view, 13094, "sign.ts");
    await explainAll(bench, view, [left]);
    const before = text();
    await expect(bench.act(TOP, { action: "close", endState: "can_explain" })).rejects.toMatchObject({
      name: "UserError",
      message: expect.stringContaining(at(left)),
    });
    expect(text()).toBe(before);
    expect(files()).toHaveLength(1);
  });

  it.each(END_STATES.filter((state) => state !== "can_explain"))("closes as %s with hunks open", async (endState) => {
    const view = await workbench().act(TOP, { action: "close", endState });
    expect(view.endState).toBe(endState);
    expect(events()).toMatchObject([{ type: "unit_closed", endState, prs: [13094, 13095] }]);
    expect(files()).toEqual(["better-auth__better-auth__13094.jsonl", "better-auth__better-auth__13094.md"]);
  });

  it("closes as can_explain when every hunk is explained or not applicable", async () => {
    const bench = workbench();
    const view = await bench.unit(TOP);
    const [first] = hunksOf(view);
    await explainAll(bench, view, [first!]);
    await bench.act(TOP, mark(first!, "not_applicable"));
    const closed = await bench.act(TOP, { action: "close", endState: "can_explain" });
    expect(closed).toMatchObject({ endState: "can_explain", openHunks: 0 });
    expect(events().at(-1)).toMatchObject({ parts: hunksOf(view).map(() => expect.anything()) });
  });

  it("overrides the depth for the unit and the queue", async () => {
    const bench = workbench();
    const view = await bench.act(TOP, { action: "override", depth: "Skim", reason: "read before" });
    expect(view).toMatchObject({ depth: "Skim", ruleDepth: "Deep", override: { depth: "Skim", reason: "read before" } });
    expect(events()).toMatchObject([{ type: "depth_overridden", depth: "Skim", from: "Deep" }]);
    const { items } = await bench.queue();
    expect(items.find((item) => item.id === UNIT)).toMatchObject({ depth: "Skim", overridden: true });
  });

  it("ignores an override made when the rules gave a lower depth", async () => {
    await workbench().act(TOP, { action: "override", depth: "Skim", reason: "read before" });
    const [file = ""] = readdirSync(recordDir).filter((name) => name.endsWith(".jsonl"));
    const path = join(recordDir, file);
    writeFileSync(path, readFileSync(path, "utf8").replace('"from":"Deep"', '"from":"Standard"'));
    const bench = workbench();
    expect(await bench.unit(TOP)).toMatchObject({ depth: "Deep", override: null });
    const { items } = await bench.queue();
    expect(items.find((item) => item.id === UNIT)).toMatchObject({ depth: "Deep", overridden: false });
  });

  it("refuses a part that is gone", async () => {
    const bench = workbench();
    const hunk = hunkIn(await bench.unit(TOP), 13094, "sign.ts");
    await bench.act(TOP, { action: "opened" });
    const before = text();
    push(13094, changedPatch, "sign.ts");
    await expect(bench.act(TOP, mark(hunk, "explained"))).rejects.toThrow("This part changed on GitHub. Reload the page.");
    expect(text()).toBe(before);
  });

  it.each([
    ["mark", (hunk: HunkView) => mark(hunk, "explained"), "Reload the page"],
    ["close", (): UnitAction => ({ action: "close", endState: "can_explain" }), "Still open"],
  ])("keeps the unit of the page after a refused %s", async (_, refused, message) => {
    const bench = workbench();
    const view = await bench.unit(TOP);
    const hunk = hunkIn(view, 13094, "sign.ts");
    push(13094, changedPatch, "sign.ts");
    await expect(bench.act(TOP, refused(hunk))).rejects.toThrow(message);
    await bench.act(TOP, { action: "shown", pr: 13094, stopId: "auth" });
    expect(events()).toContainEqual(
      expect.objectContaining({ type: "stop_shown", commit: view.layers[0]?.commit, ...hunk.part }),
    );
  });

  it("accepts an unchanged hunk after a rebase", async () => {
    const bench = workbench();
    const hunk = hunkIn(await bench.unit(TOP), 13094, "sign.ts");
    push(13094);
    await bench.act(TOP, mark(hunk, "explained"));
    expect(events()).toMatchObject([{ type: "self_marked", commit: NEW_SHA }]);
  });

  it("checks a close against the new push", async () => {
    const bench = workbench();
    const view = await bench.unit(TOP);
    await explainAll(bench, view);
    const before = text();
    push(13095, changedPatch, "jwt.test.ts");
    const changed = hunksOf(await workbench().unit(TOP)).filter((hunk) => hunk.status === "open");
    expect(changed).toHaveLength(1);
    await expect(bench.act(TOP, { action: "close", endState: "can_explain" })).rejects.toThrow(at(changed[0]!));
    expect(text()).toBe(before);
  });

  it("reads a closed stack as a stack", async () => {
    const bench = workbench();
    await bench.act(TOP, { action: "close", endState: "open_gaps" });
    const view = await workbench().unit(TOP);
    expect(view).toMatchObject({ id: UNIT, endState: "open_gaps" });
    expect(view.layers).toHaveLength(2);
  });

  it("continues the record when the bottom PR is gone", async () => {
    const hunk = hunkIn(await workbench().unit(TOP), 13095, "jwt.test.ts");
    await workbench().act(TOP, mark(hunk, "explained"));
    served = servePrs(prs.filter((pr) => pr.ref.number !== 13094));
    const bench = workbench();
    const view = await bench.unit(TOP);
    expect(view.id).toBe("better-auth/better-auth#13095");
    expect(hunkIn(view, 13095, "jwt.test.ts").status).toBe("explained");
    await bench.act(TOP, { action: "opened" });
    expect(files()).toEqual(["better-auth__better-auth__13094.jsonl"]);
    expect(events().map((event) => event.unit)).toEqual([UNIT, UNIT]);
  });

  it("counts a unit once for the day when its bottom PR goes between two closes", async () => {
    await workbench().act(TOP, { action: "close", endState: "need_person" });
    served = servePrs(prs.filter((pr) => pr.ref.number !== 13094));
    await workbench().act(TOP, { action: "close", endState: "open_gaps" });
    const today = JSON.parse(await runToday({ configDir, now: new Date(2026, 11, 22, 23) }));
    expect(today.unitsClosed).toEqual({ can_explain: 0, open_gaps: 1, need_person: 0, not_read_closely: 0 });
  });

  it("writes whole lines for two calls started together", async () => {
    const bench = workbench();
    const [first, second] = hunksOf(await bench.unit(TOP));
    await Promise.all([bench.act(TOP, mark(first!, "explained")), bench.act(TOP, mark(second!, "gap"))]);
    expect(events().map((event) => event.type)).toEqual(["self_marked", "self_marked"]);
  });

  it("goes on after a refused call", async () => {
    const bench = workbench();
    const refused = bench.act(TOP, { action: "shown", pr: 13094, stopId: "no-such-stop" });
    const next = bench.act(TOP, { action: "opened" });
    await expect(refused).rejects.toThrow("Reload the page");
    await expect(next).resolves.toMatchObject({ id: UNIT });
  });

  it("holds no diff text, title, thread text or verdict", async () => {
    const bench = workbench();
    const view = await bench.unit(TOP);
    await bench.act(TOP, { action: "opened" });
    await bench.act(TOP, { action: "shown", pr: 13094, stopId: "auth" });
    await explainAll(bench, view);
    await bench.act(TOP, { action: "close", endState: "can_explain" });
    const page = text("better-auth__better-auth__13094.md");
    await expect(bench.recordPage(TOP)).resolves.toBe(page);

    const forbidden = [
      ...hunksOf(view).flatMap((hunk) =>
        hunk.text.split("\n").filter((line) => /^[+-]/.test(line)).map((line) => line.slice(1).trim()),
      ),
      ...view.layers.map((layer) => layer.title),
      ...[...hunksOf(view).flatMap((hunk) => hunk.threads), ...view.layers.flatMap((layer) => layer.otherThreads)]
        .flatMap((thread) => thread.comments.map((comment) => comment.body)),
    ].filter((each) => each.length >= 12);
    expect(forbidden.length).toBeGreaterThan(20);
    for (const written of [text(), page]) {
      expect(forbidden.filter((each) => written.includes(each))).toEqual([]);
      expect(written).not.toMatch(/\bapprov\w*|\bLGTM\b/i);
      expect(written).not.toMatch(/\d\s*%/);
    }
  });
});

const PART = { pr: 7, path: "src/a.ts", contentHash: "0123456789abcdef", occurrence: 0 };

describe("UnitAction", () => {
  it("takes one mark for several parts", () => {
    const parts = [PART, { ...PART, occurrence: 1 }];
    expect(UnitAction.safeParse({ action: "mark_parts", parts, mark: "gap" }).success).toBe(true);
  });

  it("takes several parts to withdraw, and no mark with them", () => {
    const parts = [PART, { ...PART, occurrence: 1 }];
    expect(UnitAction.safeParse({ action: "withdraw", parts }).success).toBe(true);
    expect(UnitAction.safeParse({ action: "withdraw", parts, mark: "gap" }).success).toBe(false);
  });

  it.each([
    { action: "override", depth: "Skim", reason: "  " },
    { action: "override", depth: "Skim", reason: "two\nlines" },
    { action: "opened", commit: "abc" },
    { action: "merge" },
    { action: "mark_parts", parts: [], mark: "gap" },
    { action: "mark_parts", parts: [PART, PART], mark: "gap" },
    { action: "mark_parts", parts: [PART], mark: "open" },
    { action: "withdraw", parts: [] },
    { action: "withdraw", parts: [PART, PART] },
  ])("rejects %j", (action) => {
    expect(UnitAction.safeParse(action).success).toBe(false);
  });
});
