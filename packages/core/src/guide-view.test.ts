import { describe, expect, it } from "vitest";
import { withGuide } from "./guide-view.js";
import { StoredGuide } from "./guide.js";
import type { PartKey } from "./record.js";
import * as fixtures from "./record.fixtures.js";
import type { UnitView } from "./views.js";

const present = fixtures.keyOf(fixtures.part) as PartKey;

describe("withGuide", () => {
  const view: UnitView = {
    id: "octo/widgets#7",
    depth: "Skim",
    ruleDepth: "Skim",
    override: null,
    minutes: { shown: 2, units: 0 },
    layers: [],
    openHunks: 0,
    endState: null,
  };

  it("adds no guide key when nothing is stored", () => {
    expect("guide" in withGuide(view, null)).toBe(false);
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
    links: { github: "https://github.com/octo/widgets/pull/7" },
    title: "Retry",
    commit: "aaa111",
    depth: "Skim" as const,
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
    expect(withGuide(unit, stored).guide).toMatchObject({
      state: "open",
      stops: [{ cite: { pr: 7, path: present.path, side: "new", line: 10, text: "+new" } }],
    });
  });

  it("shows the reason and the answer line, and is outdated when that line is gone", () => {
    const [stop] = stored.stops;
    const at = (line: number): StoredGuide => ({
      ...stored,
      why: "It ends double charges.",
      stops: [{ ...stop!, answer: { part: present, line } }],
    });
    expect(withGuide(unit, at(1)).guide).toMatchObject({
      why: "It ends double charges.",
      stops: [{ answer: { side: "old", line: 10, text: "-old" } }],
    });
    expect(withGuide(unit, at(9)).guide).toEqual({ state: "outdated" });
    expect(withGuide(unit, { ...stored, why: null }).guide).not.toHaveProperty("why");
  });

  it.each(["Skim", "Deep", "Critical"] as const)("is open with no mark on a %s unit, and tells where it came from", (depth) => {
    const origin = { route: "cli", model: "claude-opus-5-6", at: "2026-12-23T10:00:00Z" } as const;
    const deep: UnitView = { ...unit, depth, ruleDepth: depth };
    expect(withGuide(deep, { ...stored, origin }).guide).toMatchObject({ state: "open", origin });
    expect(withGuide(deep, stored).guide).not.toHaveProperty("origin");
  });

  it("gives an older guide the defaults of the fields that it does not have", () => {
    expect(withGuide(unit, StoredGuide.parse(stored)).guide).toMatchObject({
      state: "open",
      summary: null,
      stops: [{ kind: "core", look: null }],
      concepts: [],
    });
  });

  it("gives the summary, the kind, the look line and each concept at the stop of its cite", () => {
    const other = { ...present, occurrence: 1 };
    const two: UnitView = {
      ...unit,
      layers: [{ ...layer, stops: [{ ...layer.stops[0]!, hunks: [hunk, { ...hunk, part: other }] }] }],
    };
    const concept = {
      name: "Bounded retries",
      explains: "A retry without a limit can repeat for ever.",
      question: "What ends the loop?",
      points: ["A count", "A deadline"],
    };
    const [stop] = stored.stops;
    const guide: StoredGuide = {
      ...stored,
      summary: "One call now repeats.",
      stops: [
        { ...stop!, kind: "core", look: "The last try." },
        { ...stop!, kind: "supporting", look: "The test name.", cite: { part: other, line: 1 }, hunks: [other] },
      ],
      concepts: [
        { ...concept, here: { text: "The new line repeats.", cite: { part: other, line: 2 } } },
        { ...concept, here: { text: "The old line did not.", cite: { part: present, line: 1 } } },
      ],
    };

    expect(withGuide(two, StoredGuide.parse(guide)).guide).toMatchObject({
      summary: "One call now repeats.",
      stops: [
        { id: "g1", kind: "core", look: "The last try." },
        { id: "g2", kind: "supporting", look: "The test name." },
      ],
      concepts: [
        {
          id: "c1",
          stopId: "g2",
          ...concept,
          here: { text: "The new line repeats.", cite: { side: "new", line: 10, text: "+new" } },
        },
        { id: "c2", stopId: "g1", here: { cite: { side: "old", line: 10, text: "-old" } } },
      ],
    });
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
    [
      "a concept cites no present line",
      {
        concepts: [
          {
            name: "Retries",
            explains: "They repeat.",
            here: { text: "Here.", cite: { part: present, line: 3 } },
            question: "When?",
            points: ["One", "Two"],
          },
        ],
      },
    ],
    ["a cite has no present line", { context: [{ text: "Old rows.", cite: { part: present, line: 3 } }] }],
  ])("is outdated when %s", (_, change) => {
    expect(withGuide(unit, { ...stored, ...change }).guide).toEqual({ state: "outdated" });
  });

  it("says when the stored guide is unreadable", () => {
    expect(withGuide(view, "unreadable").guide).toEqual({ state: "unreadable" });
  });
});
