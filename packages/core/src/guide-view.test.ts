import { describe, expect, it } from "vitest";
import { modelTextOpen, withGuide } from "./guide-view.js";
import { StoredGuide } from "./guide.js";
import { RecordEvent, type PartKey } from "./record.js";
import * as fixtures from "./record.fixtures.js";
import type { Depth } from "./types.js";
import type { UnitView } from "./views.js";

const present = fixtures.keyOf(fixtures.part) as PartKey;
const cardEvents: readonly RecordEvent[] = fixtures.cardEvents.map((each) => RecordEvent.parse(each));
const gone = { ...fixtures.part, contentHash: "fedcba9876543210" };

function open(depth: Depth, events: object[] = [], ruleDepth = depth): boolean {
  return modelTextOpen({ depth, ruleDepth, events: events.map((each) => RecordEvent.parse(each)), parts: [present] });
}

describe("modelTextOpen", () => {
  it.each<[Depth, boolean]>([
    ["Skim", true],
    ["Standard", true],
    ["Deep", false],
    ["Critical", false],
  ])("with no events is %s: %s", (depth, expected) => {
    expect(open(depth)).toBe(expected);
  });

  it("goes by the depth from the rules when the owner set a lower one", () => {
    expect(open("Skim", [], "Deep")).toBe(false);
  });

  it.each([
    ["explained", fixtures.selfMarked],
    ["gap", fixtures.gap],
    ["skipped", fixtures.skipped],
    ["not applicable", fixtures.notApplicable],
    ["answered", fixtures.answered],
  ])("opens a Deep unit after a present part is %s", (_, event) => {
    expect(open("Deep", [event])).toBe(true);
  });

  it("closes a Deep unit again when its only mark is taken back", () => {
    expect(open("Deep", [fixtures.gap, fixtures.withdrawn])).toBe(false);
    expect(open("Deep", [fixtures.skipped, fixtures.gap, fixtures.withdrawn])).toBe(true);
  });

  it("opens a Deep unit after a written prompt is answered or skipped, not after its offer", () => {
    const prompt = (type: string) => cardEvents.filter((event) => event.type === type);
    for (const type of ["prompt_answered", "prompt_skipped"]) {
      expect(prompt(type)).toHaveLength(2);
      for (const event of prompt(type)) expect(open("Deep", [event])).toBe(true);
    }
    expect(open("Deep", cardEvents.filter((event) => !/^prompt_(answered|skipped)$/.test(event.type)))).toBe(false);
  });

  it.each([
    ["unit_opened", fixtures.allEvents[0]!],
    ["stop_shown", fixtures.shown],
    ["question_asked", fixtures.questionAsked],
    ["depth_overridden", fixtures.overridden],
    ["a mark on a part that is gone", { ...fixtures.selfMarked, ...gone }],
  ])("keeps a Deep unit closed after %s", (_, event) => {
    expect(open("Deep", [event])).toBe(false);
  });
});

describe("withGuide", () => {
  const view: UnitView = {
    id: "octo/widgets#7",
    depth: "Skim",
    ruleDepth: "Skim",
    override: null,
    timeBand: { lowMinutes: 1, highMinutes: 3 },
    layers: [],
    openHunks: 0,
    endState: null,
  };

  it("adds no guide key when nothing is stored", () => {
    expect("guide" in withGuide(view, null, [])).toBe(false);
  });

  const hunk = {
    part: present,
    oldRange: { start: 10, count: 1 },
    newRange: { start: 10, count: 1 },
    text: "@@ -10 +10 @@\n-old\n+new",
    status: "open" as const,
    threads: [],
  };
  const layer = {
    ref: { owner: "octo", repo: "widgets", number: 7 },
    title: "Retry",
    commit: "aaa111",
    depth: "Skim" as const,
    timeBand: view.timeBand,
    hits: [],
    logicLines: 2,
    sizeDecides: true,
    notChecked: [],
    stops: [{ id: "not-placed", title: "Not placed by a rule", hunks: [hunk] }],
    otherThreads: [],
  };
  const unit: UnitView = { ...view, layers: [layer] };
  const stored: StoredGuide = {
    unit: unit.id,
    commits: [{ pr: 7, commit: "aaa111" }],
    stops: [{ title: "Retry", reason: "It retries.", cite: { part: present, line: 2 }, hunks: [present] }],
    context: [],
    question: "When does it stop?",
    raiseDepth: null,
  };

  it("cites the file line of the present hunk", () => {
    expect(withGuide(unit, stored, []).guide).toMatchObject({
      state: "open",
      stops: [{ cite: { pr: 7, path: present.path, side: "new", line: 10, text: "+new" } }],
    });
  });

  it("tells where an open guide came from, and nothing while it is closed", () => {
    const origin = { route: "api", model: "claude-opus-5-6", at: "2026-12-23T10:00:00Z" } as const;
    expect(withGuide(unit, { ...stored, origin }, []).guide).toMatchObject({ state: "open", origin });
    expect(withGuide(unit, stored, []).guide).not.toHaveProperty("origin");
    const deep: UnitView = { ...unit, depth: "Deep", ruleDepth: "Deep" };
    const asked = [RecordEvent.parse(fixtures.questionAsked)];
    expect(withGuide(deep, { ...stored, origin }, asked).guide).toEqual({ state: "closed" });
  });

  it("reads a stored guide with and without an origin", () => {
    const origin = { route: "agent", model: null, at: "2026-12-23T10:00:00+01:00" };
    expect(StoredGuide.parse(stored)).toEqual(stored);
    expect(StoredGuide.parse({ ...stored, origin })).toEqual({ ...stored, origin });
    expect(StoredGuide.safeParse({ ...stored, origin: { ...origin, route: "off" } }).success).toBe(false);
  });

  it.each<[string, Partial<StoredGuide>]>([
    ["the commits differ", { commits: [{ pr: 7, commit: "bbb222" }] }],
    ["a present part is in no stop", { stops: [{ ...stored.stops[0]!, hunks: [] }] }],
    ["a part is in two stops", { stops: [stored.stops[0]!, stored.stops[0]!] }],
    ["a cite has no present line", { context: [{ text: "Old rows.", cite: { part: present, line: 3 } }] }],
  ])("is outdated when %s", (_, change) => {
    expect(withGuide(unit, { ...stored, ...change }, []).guide).toEqual({ state: "outdated" });
  });

  it("says when the stored guide is unreadable", () => {
    expect(withGuide(view, "unreadable", []).guide).toEqual({ state: "unreadable" });
  });
});
