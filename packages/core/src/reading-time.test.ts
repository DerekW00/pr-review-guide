import { utf8ToBytes } from "@noble/hashes/utils.js";
import { describe, expect, it } from "vitest";
import { PartKey } from "./record.js";
import {
  addTime,
  flaggedLines,
  isReadToEnd,
  knownTime,
  readingView,
  TIME_LIMITS,
  TimeFile,
  TimeRequest,
} from "./reading-time.js";
import type { HunkView, UnitView } from "./views.js";

function part(occurrence: number, path = "src/a.ts"): PartKey {
  return PartKey.parse({ pr: 7, path, contentHash: "0123456789abcdef", occurrence });
}

const empty: TimeFile = {
  version: 1,
  unit: "octo/widgets#7",
  depth: "Critical",
  lines: 90,
  prs: 1,
  last: null,
  sections: [],
  concepts: [],
};

const kept = { keptIn: { host: "my-server", folder: "~/pr-records/widgets" }, others: [] };
const cite = { pr: 7, path: "src/a.ts", side: "new" as const, line: 1, text: "+new" };

function hunk(occurrence: number): HunkView {
  const range = { start: 10 * (occurrence + 1), count: 2 };
  return { part: part(occurrence), oldRange: range, newRange: range, text: "", status: "open", threads: [] };
}

function hit(area: string, line: number, label: "Confirmed" | "Possible" = "Confirmed") {
  return { area, label, path: "src/a.ts", line, side: "new" as const, ruleId: area, reason: area };
}

const hunks = [hunk(0), hunk(1), hunk(2)];

const view: UnitView = {
  id: "octo/widgets#7",
  depth: "Critical",
  ruleDepth: "Critical",
  override: null,
  minutes: { shown: 20, units: 0 },
  openHunks: 3,
  endState: null,
  layers: [
    {
      ref: { owner: "octo", repo: "widgets", number: 7 },
      links: { github: "https://github.com/octo/widgets/pull/7" },
      title: "Rotate",
      commit: "aaa111",
      depth: "Critical",
      hits: [hit("public-api", 20), hit("auth", 21), hit("docs", 10), hit("money", 30, "Possible")],
      logicLines: 6,
      sizeDecides: false,
      notChecked: [],
      stops: [{ id: "s1", title: "All", hunks }],
      otherThreads: [],
    },
  ],
  guide: {
    state: "open",
    summary: null,
    stops: hunks.map(({ part: key }, index) => ({
      id: `g${index + 1}`,
      title: `Section ${index + 1}`,
      kind: "core" as const,
      reason: "r",
      look: null,
      cite,
      hunks: [key],
    })),
    concepts: [
      { id: "c1", name: "Partial index", explains: "e", here: { text: "h", cite }, question: "q", points: [], stopId: "g1" },
    ],
    context: [],
    question: "q",
    raised: null,
  },
};

function read(file: TimeFile, occurrence: number, seconds: number, endSeen = true, day = "2026-12-23"): TimeFile {
  return addTime(file, [{ first: part(occurrence), lines: 2, seconds, endSeen }], day);
}

function shown(file: TimeFile | null, unit = view) {
  return readingView(file, unit, flaggedLines(unit), kept);
}

describe("TimeFile", () => {
  it("refuses a later version and any other key", () => {
    expect(TimeFile.safeParse(empty).success).toBe(true);
    expect(TimeFile.safeParse({ ...empty, version: 2 }).success).toBe(false);
    expect(TimeFile.safeParse({ ...empty, text: "const a = 1" }).success).toBe(false);
    const section = { first: null, lines: 0, seconds: 1, endSeen: true, day: "2026-12-23" };
    expect(TimeFile.safeParse({ ...empty, sections: [{ ...section, words: "why" }] }).success).toBe(false);
    expect(TimeFile.safeParse({ ...empty, sections: [{ ...section, day: "2026-12-23T10:00:00Z" }] }).success).toBe(false);
  });
});

describe("isReadToEnd", () => {
  it.each([
    [0, 4, true, false],
    [0, 5, true, true],
    [42, 41, true, false],
    [42, 42, true, true],
    [42, 600, false, false],
  ])("%i lines, %i seconds, end seen %s", (lines, seconds, endSeen, expected) => {
    expect(isReadToEnd({ lines, seconds, endSeen })).toBe(expected);
  });
});

describe("addTime", () => {
  it("adds seconds, keeps the end seen and takes the new day", () => {
    const file = read(read(empty, 0, 10, true, "2026-12-22"), 0, 15, false);
    expect(file.sections).toEqual([{ first: part(0), lines: 2, seconds: 25, endSeen: true, day: "2026-12-23" }]);
    expect(TimeFile.safeParse(file).success).toBe(true);
  });

  it("takes as last the latest section that reached 20 seconds in total", () => {
    const first = read(empty, 0, 30);
    expect(read(first, 1, 19).last).toEqual(part(0));
    expect(read(read(first, 1, 19), 1, 1).last).toEqual(part(1));
    expect(addTime(first, [{ first: null, lines: 0, seconds: 60, endSeen: true }], "2026-12-24").last).toEqual(part(0));
  });

  it("keeps the last section after a short look back at an earlier one", () => {
    const file = read(read(empty, 0, 60), 1, 300, false);
    expect(read(file, 0, 19).last).toEqual(part(1));
    expect(read(file, 0, 20).last).toEqual(part(0));
  });

  it("asks for the end again when the section got more lines", () => {
    const longer = { first: part(0), lines: 40, seconds: 1, endSeen: false };
    expect(addTime(read(empty, 0, 600), [longer], "2026-12-24").sections).toEqual([
      { first: part(0), lines: 40, seconds: 601, endSeen: false, day: "2026-12-24" },
    ]);
  });

  it("keeps one concept for a name, without case and punctuation", () => {
    const file = addTime(empty, [{ concept: "Partial index" }], "2026-12-20");
    expect(addTime(file, [{ concept: "partial-index." }], "2026-12-23").concepts).toEqual([
      { name: "partial-index.", day: "2026-12-23" },
    ]);
  });

  it("drops the oldest section and concept above the limits", () => {
    const full: TimeFile = {
      ...empty,
      sections: Array.from({ length: TIME_LIMITS.sections }, (_, index) => {
        const day = index === 3 ? "2026-12-01" : "2026-12-20";
        return { first: part(index), lines: 1, seconds: 1, endSeen: false, day };
      }),
      concepts: Array.from({ length: TIME_LIMITS.concepts }, (_, index) => {
        return { name: `n${index}`, day: index === 5 ? "2026-12-01" : "2026-12-20" };
      }),
    };
    const file = addTime(full, [{ first: part(900), lines: 1, seconds: 1, endSeen: false }, { concept: "new" }], "2026-12-23");
    expect(TimeFile.safeParse(file).success).toBe(true);
    expect(file.sections.map(({ first }) => first?.occurrence)).not.toContain(3);
    expect(file.sections.at(-1)?.first).toEqual(part(900));
    expect(file.concepts.map(({ name }) => name)).not.toContain("n5");
  });

  it("stays within the size limit", () => {
    const long = "d/".repeat(400);
    const full: TimeFile = {
      ...empty,
      sections: Array.from({ length: 400 }, (_, index) => {
        return { first: part(index, long), lines: 1, seconds: 1, endSeen: false, day: "2026-12-20" };
      }),
    };
    const file = addTime(full, [{ first: part(900), lines: 1, seconds: 1, endSeen: false }], "2026-12-23");
    expect(utf8ToBytes(JSON.stringify(file)).length).toBeLessThanOrEqual(TIME_LIMITS.bytes);
    expect(file.sections.at(-1)?.first).toEqual(part(900));
  });
});

describe("TimeRequest", () => {
  const item = { first: null, seconds: 600, endSeen: false };
  const parses = (over: object) =>
    TimeRequest.safeParse({ ref: "octo/widgets#7", sections: [item], concepts: ["c1"], ...over }).success;

  it("takes 1 to 600 seconds, 50 sections and 5 concepts, and no other key", () => {
    expect(parses({})).toBe(true);
    expect(parses({ sections: Array.from({ length: 50 }, () => item), concepts: Array.from({ length: 5 }, () => "c1") })).toBe(true);
    expect(parses({ sections: Array.from({ length: 51 }, () => item) })).toBe(false);
    expect(parses({ concepts: Array.from({ length: 6 }, () => "c1") })).toBe(false);
    for (const seconds of [0, 601, 1.5]) expect(parses({ sections: [{ ...item, seconds }] })).toBe(false);
    expect(parses({ sections: [{ ...item, lines: 4 }] })).toBe(false);
  });
});

describe("knownTime", () => {
  const texts = ["@@ -1,2 +1,3 @@\n same\n-old\n+new\n+++i;\n\\ No newline at end of file", "@@ -9 +9 @@\n-a\n+b"];
  const placed = (paths: readonly string[]) => paths.map((path, index) => ({ ...hunk(index), part: part(index, path), text: texts[index] ?? "" }));

  function unitWith(paths: readonly string[]): UnitView {
    const own = placed(paths);
    const guide = view.guide?.state === "open" ? view.guide : undefined;
    const stops = guide?.stops.slice(0, 1).map((stop) => ({ ...stop, hunks: own.map((each) => each.part) })) ?? [];
    return {
      ...view,
      layers: view.layers.map((layer) => ({ ...layer, stops: [{ id: "s1", title: "All", hunks: own }] })),
      ...(guide && { guide: { ...guide, stops } }),
    };
  }

  const spent = (first: PartKey | null) => ({ first, seconds: 30, endSeen: true });

  it("counts the changed lines of each hunk in the section, without tests and generated files", () => {
    const linesOf = (paths: readonly string[]) =>
      knownTime(unitWith(paths), { sections: [spent(part(0, paths[0]))], concepts: [] });
    expect(linesOf(["src/a.ts", "src/b.ts"])).toEqual([{ ...spent(part(0)), lines: 5 }]);
    expect(linesOf(["src/a.ts", "src/b.test.ts"])).toMatchObject([{ lines: 3 }]);
    expect(linesOf(["pnpm-lock.yaml", "src/b.ts"])).toMatchObject([{ lines: 2 }]);
  });

  it("leaves out a section and a concept that the guide does not have", () => {
    const added = knownTime(view, {
      sections: [spent(part(9)), spent(null), spent(part(1))],
      concepts: ["c1", "c9", "Partial index"],
    });
    expect(added).toMatchObject([{ first: null, lines: 0 }, { first: part(1) }, { concept: "Partial index" }]);
    expect(added).toHaveLength(3);
  });

  it("knows a section by its first hunk", () => {
    const unit = unitWith(["src/a.ts", "src/b.ts"]);
    expect(knownTime(unit, { sections: [spent(part(1, "src/b.ts"))], concepts: [] })).toEqual([]);
  });

  it("takes nothing without an open guide", () => {
    const { guide: _guide, ...plain } = view;
    for (const unit of [plain, { ...view, guide: { state: "outdated" as const } }]) {
      expect(knownTime(unit, { sections: [spent(null)], concepts: ["c1"] })).toEqual([]);
    }
  });
});

describe("resume", () => {
  const resume = (file: TimeFile) => shown(file).resume;

  it("is absent without time data, and until a section reached 20 seconds", () => {
    expect(shown(null).resume).toBeNull();
    expect(resume(read(empty, 1, 19))).toBeNull();
  });

  it("opens the section where the reader left", () => {
    expect(resume(read(empty, 1, 30, false))).toEqual({ stopId: "g2", leftAt: 2, day: "2026-12-23" });
  });

  it("opens the next section that was not read to the end", () => {
    const file = read(read(empty, 2, 3), 1, 30);
    expect(resume(read(file, 0, 30))).toEqual({ stopId: "g3", leftAt: 1, day: "2026-12-23" });
    expect(resume(read(read(empty, 1, 30), 0, 30))).toMatchObject({ stopId: "g3", leftAt: 1 });
  });

  it("opens the first section not read when the first hunk of the last one is gone", () => {
    const file = read(read(empty, 0, 30), 9, 30);
    expect(resume(file)).toEqual({ stopId: "g2", leftAt: null, day: "2026-12-23" });
  });
});

describe("flagged sections", () => {
  it("takes the lines that a rule hit at Deep or Critical, the deepest first", () => {
    expect(flaggedLines(view).map(({ area }) => area)).toEqual(["auth", "public-api"]);
    expect(flaggedLines(view, { docs: "Critical" }).map(({ area }) => area)).toEqual(["auth", "docs", "public-api"]);
  });

  it("lists the section with the line, under its deepest area", () => {
    expect(shown(empty).flagged).toEqual([{ stopId: "g2", area: "auth" }]);
  });

  it("adds the line cited for a raised depth", () => {
    const guide = view.guide?.state === "open" ? view.guide : undefined;
    const raised = { depth: "Deep" as const, reason: "r", cite: { ...cite, line: 30 } };
    const unit: UnitView = { ...view, ...(guide && { guide: { ...guide, raised } }) };
    expect(shown(empty, unit).flagged).toEqual([
      { stopId: "g2", area: "auth" },
      { stopId: "g3", area: "raised by a model" },
    ]);
  });

  it.each([
    ["1 second with the end seen", 1, true],
    ["10 minutes without the end", 600, false],
  ])("keeps a section after %s", (_, seconds, endSeen) => {
    const file = read(empty, 1, seconds, endSeen);
    expect(shown(file)).toMatchObject({ flagged: [{ stopId: "g2" }], readStops: [] });
  });

  it("leaves out a section that was read to the end", () => {
    expect(shown(read(empty, 1, 30))).toMatchObject({ flagged: [], readStops: ["g2"] });
  });
});

describe("the first section read to the end", () => {
  const isKnown = (file: TimeFile | null, others: readonly TimeFile[] = []) =>
    readingView(file, view, [], { ...kept, others }).readBefore === true;

  it("counts in this unit and in each other one", () => {
    expect(isKnown(read(empty, 1, 30))).toBe(true);
    expect(isKnown(null, [{ ...read(empty, 1, 30), unit: "octo/widgets#9" }])).toBe(true);
  });

  it("is not a glance, a section with its end not seen, or the part above the sections", () => {
    const top = addTime(empty, [{ first: null, lines: 0, seconds: 60, endSeen: true }], "2026-12-23");
    const files = [empty, read(empty, 1, 1), read(empty, 1, 600, false), top];
    expect(files.map((file) => isKnown(file, files))).toEqual([false, false, false, false]);
  });
});

describe("a guide that groups the hunks in another way", () => {
  const changed = hunks.map((each) => ({ ...each, text: "@@ -1,2 +1,2 @@\n-old\n+new" }));

  function grouped(groups: readonly (readonly HunkView[])[]): UnitView {
    const guide = view.guide?.state === "open" ? view.guide : undefined;
    const stops = guide?.stops.flatMap((stop, index) => {
      const group = groups[index];
      return group ? [{ ...stop, hunks: group.map((each) => each.part) }] : [];
    });
    return {
      ...view,
      layers: view.layers.map((layer) => ({ ...layer, stops: [{ id: "s1", title: "All", hunks: changed }] })),
      ...(guide && stops && { guide: { ...guide, stops } }),
    };
  }

  it("does not count a section as read when only its first hunk was read", () => {
    const file = read(empty, 0, 600);
    expect(shown(file, grouped(changed.map((each) => [each])))).toMatchObject({ readStops: ["g1"] });
    expect(shown(file, grouped([changed]))).toMatchObject({
      flagged: [{ stopId: "g1", area: "auth" }],
      readStops: [],
      resume: { stopId: "g1" },
    });
  });

  it("does not count it after one more second, but after its end was seen", () => {
    const unit = grouped([changed]);
    const more = (file: TimeFile, endSeen: boolean) =>
      addTime(file, knownTime(unit, { sections: [{ first: part(0), seconds: 1, endSeen }], concepts: [] }), "2026-12-24");
    const file = more(read(empty, 0, 600), false);
    expect(shown(file, unit).readStops).toEqual([]);
    expect(shown(more(file, true), unit)).toMatchObject({ flagged: [], readStops: ["g1"] });
  });
});

describe("explained before", () => {
  const other = (unit: string, name: string, day: string): TimeFile => ({ ...empty, unit, concepts: [{ name, day }] });

  it("gives the latest other unit with the same name", () => {
    const others = [
      other("octo/widgets#40", "Partial index", "2026-12-01"),
      other("octo/widgets#47", "partial index!", "2026-12-11"),
      other("octo/widgets#7", "Partial index", "2026-12-20"),
      other("octo/widgets#48", "Index", "2026-12-21"),
    ];
    expect(readingView(null, view, [], { ...kept, others }).explained).toEqual([
      { conceptId: "c1", day: "2026-12-11", unit: "octo/widgets#47" },
    ]);
  });
});

describe("a time file and the view", () => {
  it("never changes the view, whatever it holds", () => {
    let seed = 7;
    const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
    const before = JSON.stringify(view);
    for (let run = 0; run < 200; run += 1) {
      let file = empty;
      for (let step = random(6); step > 0; step -= 1) {
        file = read(file, random(5), random(100), random(2) === 0, `2026-12-${10 + random(15)}`);
      }
      shown(file);
      expect(JSON.stringify(view)).toBe(before);
    }
  });
});
