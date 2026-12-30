import { describe, expect, it } from "vitest";
import { checkGuide, checkWrittenGuide } from "./guide-check.js";
import { guideSource, type GuideSource } from "./guide-source.js";
import { Guide, GUIDE_OUTER_LIMITS } from "./guide.js";
import { CRLF } from "./patches.fixtures.js";
import { A, B } from "./units.fixtures.js";
import type { PrInfo } from "./types.js";

function withPatch(pr: PrInfo, patch: string): PrInfo {
  return {
    ...pr,
    files: [{ path: "src/a.ts", previousPath: null, status: "modified", patch, additions: 0, deletions: 0 }],
  };
}

function sourceOf(...prs: PrInfo[]): GuideSource {
  return guideSource("me/tool#1", "Skim", prs.map((pr) => ({ pr, hits: [], notChecked: [] })));
}

function guideFor(source: GuideSource, quote: string, ids = source.hunks.map((hunk) => hunk.id)): Guide {
  return {
    unit: source.unit,
    commits: [...source.commits],
    stops: [{ title: "All", reason: "Every change.", cite: { hunk: "h1", line: 1, quote }, hunks: ids }],
    context: [],
    question: "What changes?",
  };
}

const SIZES = {
  caps: { title: 50, reason: 150, look: 140, summary: 280, name: 50, explains: 380, here: 170, question: 130, points: 3, point: 110, entries: 3, context: 170, closing: 130, raise: 120 },
  outer: { title: 80, reason: 500, look: 240, summary: 600, name: 60, explains: 700, here: 300, question: 240, points: 4, point: 160, entries: 6, context: 300, closing: 300, raise: 300 },
};

describe("checkGuide", () => {
  const patch = "@@ -1 +1 @@\n-old\n+new";

  it("places equal hunks of two layers", () => {
    const source = sourceOf(withPatch(A, patch), withPatch(B, patch));
    const [first, second] = source.hunks.map(({ hunk }) => hunk.contentHash);
    const whole = checkGuide(guideFor(source, "-old"), source);

    expect(first).toBe(second);
    expect(whole.ok && whole.stored.stops[0]?.hunks.map(({ pr }) => pr)).toEqual([1, 2]);
    expect(checkGuide(guideFor(source, "-old", ["h1"]), source)).toEqual({
      ok: false,
      problems: ["h2 is in no stop"],
    });
  });

  it.each([" context", " context\r"])("accepts a quote from a CRLF file: %j", (quote) => {
    const source = sourceOf(withPatch(A, CRLF));

    expect(checkGuide(guideFor(source, quote), source).ok).toBe(true);
  });
});

describe("the check of the teaching fields", () => {
  const source = sourceOf(withPatch(A, "@@ -1 +1 @@\n-old\n+const total = add(1, 2);"));
  const base = guideFor(source, "-old");
  const cite = { hunk: "h1", line: 1, quote: "-old" };
  const concept = {
    name: "Pure functions",
    explains: "The same input gives the same output.",
    here: { text: "The sum has no other input.", cite },
    question: "What else could change the result?",
    points: ["Nothing", "A shared value"],
  };
  const full = {
    ...base,
    summary: "A sum replaces a constant.",
    stops: [{ ...base.stops[0]!, kind: "core", look: "The order of the numbers." }],
    concepts: [concept],
  } satisfies Guide;

  function problemsOf(guide: Guide): readonly string[] {
    const result = checkGuide(Guide.parse(guide), source);
    return result.ok ? [] : result.problems;
  }

  const withConcept = (change: Partial<typeof concept>): Guide => ({ ...full, concepts: [{ ...concept, ...change }] });
  const withStop = (change: Partial<Guide["stops"][number]>): Guide => ({
    ...full,
    stops: [{ ...full.stops[0]!, ...change }],
  });

  const atCaps = (size: (typeof SIZES)["caps"]): Guide => ({
    ...withStop({ title: "t".repeat(size.title), reason: "r".repeat(size.reason), look: "l".repeat(size.look) }),
    summary: "s".repeat(size.summary),
    concepts: Array.from({ length: 3 }, () => ({
      name: "n".repeat(size.name),
      explains: "e".repeat(size.explains),
      here: { text: "h".repeat(size.here), cite },
      question: "q".repeat(size.question),
      points: Array.from({ length: size.points }, () => "p".repeat(size.point)),
    })),
    context: Array.from({ length: size.entries }, () => ({ text: "c".repeat(size.context), cite: null })),
    question: "w".repeat(size.closing),
    raiseDepth: { depth: "Deep", reason: "d".repeat(size.raise), cite },
  });

  it("passes at every limit", () => {
    expect(problemsOf(atCaps(SIZES.caps))).toEqual([]);
  });

  it("passes at every outer limit only when asked to", () => {
    const long = atCaps(SIZES.outer);
    expect(checkGuide(long, source, GUIDE_OUTER_LIMITS).ok).toBe(true);
    expect(checkWrittenGuide(long, source, GUIDE_OUTER_LIMITS)).toMatchObject({
      ok: true,
      stored: { summary: long.summary, question: long.question },
    });
    expect(checkWrittenGuide(long, source).ok).toBe(false);
  });

  it("refuses above an outer limit too", () => {
    const result = checkWrittenGuide({ ...full, summary: "s".repeat(601) }, source, GUIDE_OUTER_LIMITS);
    expect(result).toEqual({ ok: false, problems: ["summary: longer than 600 characters"] });
  });

  it("refuses a concept that is only too long, and does not drop it", () => {
    const long = withConcept({ explains: "e".repeat(381) });
    expect(checkWrittenGuide(long, source)).toEqual({
      ok: false,
      problems: ["concepts.0.explains: longer than 380 characters"],
    });
  });

  it.each<[string, Guide, string[]]>([
    ["a long summary", { ...full, summary: "s".repeat(281) }, ["summary: longer than 280 characters"]],
    ["a long title", withStop({ title: "t".repeat(51) }), ["stops.0.title: longer than 50 characters"]],
    ["a long reason", withStop({ reason: "r".repeat(151) }), ["stops.0.reason: longer than 150 characters"]],
    ["a long look line", withStop({ look: "l".repeat(141) }), ["stops.0.look: longer than 140 characters"]],
    [
      "a long context text",
      { ...full, context: [{ text: "c".repeat(171), cite: null }] },
      ["context.0: longer than 170 characters"],
    ],
    [
      "4 context entries",
      { ...full, context: Array.from({ length: 4 }, () => ({ text: "Unknown.", cite: null })) },
      ["context: more than 3"],
    ],
    ["a long closing question", { ...full, question: "w".repeat(131) }, ["question: longer than 130 characters"]],
    [
      "a long raise reason",
      { ...full, raiseDepth: { depth: "Deep", reason: "d".repeat(121), cite } },
      ["raiseDepth.reason: longer than 120 characters"],
    ],
    ["only supporting stops", withStop({ kind: "supporting" }), ["stops: none of them is core"]],
    ["4 concepts", { ...full, concepts: [concept, concept, concept, concept] }, ["concepts: more than 3"]],
    ["a long name", withConcept({ name: "n".repeat(51) }), ["concepts.0.name: longer than 50 characters"]],
    [
      "a long explanation",
      withConcept({ explains: "e".repeat(381) }),
      ["concepts.0.explains: longer than 380 characters"],
    ],
    [
      "a long text about this change",
      withConcept({ here: { text: "h".repeat(171), cite } }),
      ["concepts.0.here.text: longer than 170 characters"],
    ],
    ["a long question", withConcept({ question: "q".repeat(131) }), ["concepts.0.question: longer than 130 characters"]],
    ["1 point", withConcept({ points: ["One"] }), ["concepts.0.points: not 2 to 3"]],
    ["4 points", withConcept({ points: ["1", "2", "3", "4"] }), ["concepts.0.points: not 2 to 3"]],
    [
      "a long point",
      withConcept({ points: ["One", "p".repeat(111)] }),
      ["concepts.0.points.1: longer than 110 characters"],
    ],
    [
      "a wrong quote in a concept",
      withConcept({ here: { text: "Here.", cite: { ...cite, quote: "-other" } } }),
      ["concepts.0.here.cite: the quote is not line 1 of h1"],
    ],
    ["an explanation that names a file", withConcept({ explains: "See a.ts for it." }), [
      "concepts.0.explains: names a file or a hunk of this change",
    ]],
    ["an explanation that names a hunk", withConcept({ explains: "As h1 shows." }), [
      "concepts.0.explains: names a file or a hunk of this change",
    ]],
  ])("refuses %s", (_, guide, problems) => {
    expect(problemsOf(guide)).toEqual(problems);
  });

  it.each<[string, (text: string) => Guide]>([
    ["explains", (explains) => withConcept({ explains })],
    ["question", (question) => withConcept({ question })],
    ["points", (point) => withConcept({ points: ["One", point] })],
  ])("lets %s of a concept say what developers do in general", (_, guide) => {
    expect(problemsOf(guide("A developer decides on a default and forgets it."))).toEqual([]);
  });

  it.each<[string, (text: string) => Guide]>([
    ["summary", (summary) => ({ ...full, summary })],
    ["stops.0.reason", (reason) => withStop({ reason })],
    ["concepts.0.here.text", (text) => withConcept({ here: { text, cite } })],
  ])("holds %s, which is about this change, to the whole author rule", (field, guide) => {
    expect(problemsOf(guide("A developer decides on a default."))).toEqual([
      `${field}: says why the author chose something`,
    ]);
  });

  it("does not take the name of one identifier for a copied line", () => {
    const names = sourceOf(withPatch(A, "@@ -1 +1,3 @@\n-old\n+SESSION_COOKIE_JWT_ISSUER,\n+  getDefaultKeyAlg();\n+const total = 1;"));
    const guide = guideFor(names, "-old");
    const reason = (text: string) => ({ ...guide, stops: [{ ...guide.stops[0]!, reason: text }] });

    expect(checkGuide(reason("It compares SESSION_COOKIE_JWT_ISSUER, then the type."), names).ok).toBe(true);
    expect(checkGuide(reason("It calls getDefaultKeyAlg(); last."), names).ok).toBe(true);
    expect(checkGuide(reason("It has const total = 1; now."), names)).toEqual({
      ok: false,
      problems: ["stops.0.reason: copies a line of the diff"],
    });
  });

  it("does not treat common words as short extensionless filenames in explanations", () => {
    const binSource = sourceOf({
      ...A,
      files: [{ path: "bin/go", previousPath: null, status: "modified", patch: "@@ -1 +1 @@\n-old\n+new", additions: 0, deletions: 0 }],
    });
    const base = guideFor(binSource, "-old");
    const guide: Guide = {
      ...base,
      concepts: [{ ...concept, explains: "An algorithm can go past a limit when inputs grow.", here: { text: "Here.", cite } }],
    };
    expect(checkGuide(guide, binSource).ok).toBe(true);
    for (const text of ["See bin/go for the loop.", "See bin/go."]) {
      const named: Guide = {
        ...base,
        concepts: [{ ...concept, explains: text, here: { text: "Here.", cite } }],
      };
      expect(checkGuide(named, binSource)).toEqual({
        ok: false,
        problems: ["concepts.0.explains: names a file or a hunk of this change"],
      });
    }
  });

  it("flags filenames followed by sentence punctuation while ignoring longer filenames", () => {
    for (const text of ["See a.ts.", "See src/a.ts.", "See ./src/a.ts.", "See other/a.ts."]) {
      expect(problemsOf(withConcept({ explains: text }))).toEqual([
        "concepts.0.explains: names a file or a hunk of this change",
      ]);
      expect(problemsOf({ ...full, context: [{ text, cite: null }] })).toEqual([
        "context.0: points at code and has no cite",
      ]);
    }
    expect(problemsOf(withConcept({ explains: "Compare extra.ts, a.tsx, and a.ts.bak." }))).toEqual([]);
  });

  it("refuses stop.cite pointing to a hunk outside the stop and core stops after supporting stops", () => {
    const two = sourceOf(
      withPatch(A, "@@ -1 +1 @@\n-old\n+new"),
      withPatch(B, "@@ -1 +1 @@\n-a\n+b"),
    );
    const guide: Guide = {
      unit: two.unit,
      commits: [...two.commits],
      stops: [
        {
          title: "Docs",
          kind: "supporting",
          reason: "First.",
          cite: { hunk: "h1", line: 1, quote: "-old" },
          hunks: ["h1"],
        },
        {
          title: "Core",
          kind: "core",
          reason: "Second.",
          cite: { hunk: "h1", line: 1, quote: "-old" },
          hunks: ["h2"],
        },
      ],
      context: [],
      question: "What changed?",
    };
    expect(checkGuide(guide, two)).toEqual({
      ok: false,
      problems: ["stops.1.cite: h1 is not in this stop", "stops: a core stop comes after a supporting stop"],
    });
  });

  describe("checkWrittenGuide", () => {
    const named = (name: string) => ({ ...concept, name });
    const storedNames = (guide: Guide) => {
      const result = checkWrittenGuide(guide, source);
      return result.ok ? result.stored.concepts?.map(({ name }) => name) : result.problems;
    };

    it("drops only the concept that breaks a rule and keeps the guide", () => {
      const bad = { ...named("Bad"), explains: "One person asks and another approves." };
      expect(storedNames({ ...full, concepts: [named("One"), bad, named("Two")] })).toEqual(["One", "Two"]);
    });

    it("keeps no more concepts than the limit", () => {
      const names = ["One", "Two", "Three", "Four"];
      expect(storedNames({ ...full, concepts: names.map(named) })).toEqual(["One", "Two", "Three"]);
    });

    it("refuses with every problem when something else is wrong", () => {
      const guide = { ...full, summary: "LGTM", concepts: [{ ...concept, explains: "It is 70% done." }] };
      expect(storedNames(guide)).toEqual([
        "summary: holds a verdict word",
        "concepts.0.explains: holds a percentage",
      ]);
    });
  });

  it.each<[string, (text: string) => Guide]>([
    ["summary", (summary) => ({ ...full, summary })],
    ["stops.0.look", (look) => withStop({ look })],
    ["concepts.0.name", (name) => withConcept({ name })],
    ["concepts.0.explains", (explains) => withConcept({ explains })],
    ["concepts.0.here.text", (text) => withConcept({ here: { text, cite } })],
    ["concepts.0.question", (question) => withConcept({ question })],
    ["concepts.0.points.1", (point) => withConcept({ points: ["One", point] })],
  ])("holds %s to the wording rules and to no copied line", (field, guide) => {
    expect(problemsOf(guide("LGTM"))).toEqual([`${field}: holds a verdict word`]);
    expect(problemsOf(guide("It is const total = add(1, 2); now."))).toEqual([`${field}: copies a line of the diff`]);
  });
});

describe("the reason and the answers", () => {
  const patch = "@@ -1 +1 @@\n-old\n+new\n@@ -9 +9 @@\n-far\n+away";
  const told = sourceOf(withPatch({ ...A, body: "It ends the double charge." }, patch));
  const base = guideFor(told, "-old");
  const [all] = base.stops;
  const near = { ...all!, look: "What is new?", hunks: ["h1"] };
  const far = { ...all!, cite: { hunk: "h2", line: 1, quote: "-far" }, hunks: ["h2"] };
  const problemsOf = (guide: Guide, source = told) => {
    const result = checkGuide(guide, source);
    return result.ok ? [] : result.problems;
  };

  it("keeps the reason and the line that answers a question", () => {
    const answer = { hunk: "h1", line: 2, quote: "+new" };
    const result = checkGuide({ ...base, why: "It ends double charges.", stops: [{ ...near, answer }, far] }, told);
    expect(result).toMatchObject({
      ok: true,
      stored: { why: "It ends double charges.", stops: [{ answer: { line: 2 } }, {}] },
    });
  });

  it.each<[string, Guide, string]>([
    ["an answer in another stop", { ...base, stops: [{ ...near, answer: far.cite }, far] }, "stops.0.answer: h2 is not in this stop"],
    [
      "a wrong quote of an answer",
      { ...base, stops: [{ ...near, answer: { hunk: "h1", line: 2, quote: "+other" } }, far] },
      "stops.0.answer: the quote is not line 2 of h1",
    ],
    ["a verdict in the reason", { ...base, why: "It is approved." }, "why: holds a verdict word"],
    ["a long reason", { ...base, why: "w".repeat(201) }, "why: longer than 200 characters"],
  ])("refuses %s", (_, guide, problem) => {
    expect(problemsOf(guide)).toEqual([problem]);
  });

  it.each(["Managers can approve expenses.", "w".repeat(401)])("drops only the reason from a written guide: %.30s", (why) => {
    const result = checkWrittenGuide({ ...base, why }, told);
    expect(result).toMatchObject({ ok: true, stored: { why: null, question: base.question } });
  });

  it("asks again for a written reason that is only a little too long", () => {
    expect(checkWrittenGuide({ ...base, why: "w".repeat(201) }, told).ok).toBe(false);
  });

  it("refuses a reason that no description can hold", () => {
    const silent = sourceOf(withPatch({ ...A, body: "<!-- fill this in -->" }, patch));
    expect(problemsOf({ ...base, why: null }, silent)).toEqual([]);
    expect(problemsOf({ ...base, why: "It ends double charges." }, silent)).toEqual([
      "why: there is no description to take it from",
    ]);
  });
});

describe("Guide", () => {
  const source = sourceOf(withPatch(A, "@@ -1 +1 @@\n-old\n+new"));
  const guide = guideFor(source, "-old");
  const [stop] = guide.stops;

  it("accepts the guide it is given", () => {
    expect(Guide.safeParse(guide).success).toBe(true);
  });

  it.each([
    ["an unknown key", { ...guide, extra: true }],
    ["a verdict", { ...guide, verdict: "fine" }],
    ["a score", { ...guide, stops: [{ ...stop, score: 1 }] }],
    ["a stop with no hunk", { ...guide, stops: [{ ...stop, hunks: [] }] }],
    ["no stop", { ...guide, stops: [] }],
    ["a blank reason", { ...guide, stops: [{ ...stop, reason: " \n" }] }],
  ])("rejects %s", (_, input) => {
    expect(Guide.safeParse(input).success).toBe(false);
  });
});
