import { describe, expect, it } from "vitest";
import { checkGuide, checkWrittenGuide } from "./guide-check.js";
import { guideSource, type GuideSource } from "./guide-source.js";
import { Guide } from "./guide.js";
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

  it("passes at every limit", () => {
    const atLimit: Guide = {
      ...withStop({ reason: "r".repeat(500), look: "l".repeat(240) }),
      summary: "s".repeat(600),
      concepts: Array.from({ length: 3 }, () => ({
        name: "n".repeat(60),
        explains: "e".repeat(700),
        here: { text: "h".repeat(300), cite },
        question: "q".repeat(240),
        points: Array.from({ length: 4 }, () => "p".repeat(160)),
      })),
    };
    expect(problemsOf(atLimit)).toEqual([]);
  });

  it.each<[string, Guide, string[]]>([
    ["a long summary", { ...full, summary: "s".repeat(601) }, ["summary: longer than 600 characters"]],
    ["a long reason", withStop({ reason: "r".repeat(501) }), ["stops.0.reason: longer than 500 characters"]],
    ["a long look line", withStop({ look: "l".repeat(241) }), ["stops.0.look: longer than 240 characters"]],
    ["only supporting stops", withStop({ kind: "supporting" }), ["stops: none of them is core"]],
    ["4 concepts", { ...full, concepts: [concept, concept, concept, concept] }, ["concepts: more than 3"]],
    ["a long name", withConcept({ name: "n".repeat(61) }), ["concepts.0.name: longer than 60 characters"]],
    [
      "a long explanation",
      withConcept({ explains: "e".repeat(701) }),
      ["concepts.0.explains: longer than 700 characters"],
    ],
    [
      "a long text about this change",
      withConcept({ here: { text: "h".repeat(301), cite } }),
      ["concepts.0.here.text: longer than 300 characters"],
    ],
    ["a long question", withConcept({ question: "q".repeat(241) }), ["concepts.0.question: longer than 240 characters"]],
    ["1 point", withConcept({ points: ["One"] }), ["concepts.0.points: not 2 to 4"]],
    ["5 points", withConcept({ points: ["1", "2", "3", "4", "5"] }), ["concepts.0.points: not 2 to 4"]],
    [
      "a long point",
      withConcept({ points: ["One", "p".repeat(161)] }),
      ["concepts.0.points.1: longer than 160 characters"],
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
