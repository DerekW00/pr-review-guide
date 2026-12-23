import { describe, expect, it } from "vitest";
import { checkGuide } from "./guide-check.js";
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
