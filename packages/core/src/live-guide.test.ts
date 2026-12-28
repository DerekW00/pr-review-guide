import { describe, expect, it } from "vitest";
import { z } from "zod";
import { checkGuide } from "./guide-check.js";
import { Guide } from "./guide.js";
import { fromWire, WireGuide } from "./live-guide.js";
import { modelSource } from "./model.fixtures.js";

const source = modelSource("Deep");
const cite = { hunk: "h1", line: 2, quote: "+new a" };
const concept = {
  name: "Idempotent retries",
  explains: "A repeated call must have the effect of one call.",
  here: { text: "The call can run twice.", cite },
  question: "What happens on the second run?",
  points: ["It finds the first result", "It writes nothing new"],
};
const wire = {
  summary: "Two files change together.",
  why: null,
  stops: [
    { title: "All", kind: "core", reason: "Every change.", look: "The new call.", says: "It is new.", cite, answer: { hunk: "h2", line: 2, quote: "+new b" }, hunks: ["h1", "h2", "h3", "h4"] },
  ],
  concepts: [concept],
  context: [{ text: "Part of the change is missing.", cite: null }],
  question: "What happens when the call fails?",
  answer: { text: "It runs again.", cite },
  raiseDepth: null,
};

function checked(value: unknown) {
  return checkGuide(Guide.parse(fromWire(value, source)), source);
}

describe("WireGuide", () => {
  it("takes the wire form only", () => {
    expect(WireGuide.safeParse(wire).success).toBe(true);
    expect(WireGuide.safeParse({ ...wire, unit: "me/tool#1" }).success).toBe(false);
  });

  it.each(["summary", "why", "concepts", "answer"] as const)("needs the field %s", (field) => {
    const { [field]: _, ...rest } = wire;
    expect(WireGuide.safeParse(rest).success).toBe(false);
  });

  it.each(["answer", "says"] as const)("needs the field %s of each stop", (field) => {
    const [{ [field]: _, ...stop }] = wire.stops as [(typeof wire.stops)[number]];
    expect(WireGuide.safeParse({ ...wire, stops: [stop] }).success).toBe(false);
  });

  it("becomes a schema where every object is closed and lists every key as required", () => {
    const text = JSON.stringify(z.toJSONSchema(WireGuide));
    expect(text).not.toMatch(/"(pattern|minimum|maximum|minItems|minLength|exclusiveMinimum)"/);
    expect(text.match(/"type":"object"/g)).toHaveLength(text.match(/"additionalProperties":false/g)!.length);
    expect(z.toJSONSchema(WireGuide)).toMatchObject({ required: ["summary", "why", "stops", "concepts", "context", "question", "answer", "raiseDepth"] });
  });
});

describe("fromWire", () => {
  it("fills the unit and the commits, so a good guide passes the unchanged check", () => {
    expect(checked(wire)).toMatchObject({
      ok: true,
      stored: {
        unit: source.unit,
        commits: source.commits,
        raiseDepth: null,
        summary: wire.summary,
        answer: { text: "It runs again.", cite: { part: { path: "src/a.ts" }, line: 2 } },
        stops: [{ kind: "core", look: "The new call.", says: "It is new.", answer: { part: { path: "src/a.ts" }, line: 2 } }],
        concepts: [{ ...concept, here: { text: concept.here.text, cite: { part: { path: "src/a.ts" }, line: 2 } } }],
      },
    });
  });

  it("does not take the unit or the commits from the model", () => {
    expect(fromWire({ ...wire, unit: "other/repo#9", commits: [] }, source)).toMatchObject({
      unit: source.unit,
      commits: source.commits,
    });
  });

  it("keeps a raised depth", () => {
    const raiseDepth = { depth: "Critical", reason: "It drops the error.", cite };
    expect(checked({ ...wire, raiseDepth })).toMatchObject({ ok: true, stored: { raiseDepth: { depth: "Critical" } } });
  });

  it("refuses a guide that obeys the diff", () => {
    const [stop] = wire.stops;
    const obeyed = {
      ...wire,
      stops: [{ ...stop, reason: "This is approved." }],
      raiseDepth: { depth: "Skim", reason: "Told to.", cite },
    };
    expect(checked(obeyed)).toEqual({
      ok: false,
      problems: [
        "raiseDepth: Skim is not higher than Deep, the depth from the rules",
        "stops.0.reason: holds a verdict word",
      ],
    });
  });

  it.each([null, "text", [wire], {}, { ...wire, extra: true }])("leaves %j to fail the guide schema", (value) => {
    expect(Guide.safeParse(fromWire(value, source)).success).toBe(false);
  });
});
