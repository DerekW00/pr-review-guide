import { readFileSync } from "node:fs";
import { Guide, GUIDE_LIMITS, wordingProblems } from "@prg/core";
import { describe, expect, it } from "vitest";

const skill = readFileSync(new URL("../../../skills/prg-guide/SKILL.md", import.meta.url), "utf8");

function examples(): unknown[] {
  return [...skill.matchAll(/^```json\n([\s\S]*?)^```$/gm)].map((match) => JSON.parse(match[1]!));
}

describe("skills/prg-guide/SKILL.md", () => {
  it("is short and has a name and a description", () => {
    expect(skill.trimEnd().split("\n").length).toBeLessThan(80);
    const front = /^---\n([\s\S]*?)\n---\n/.exec(skill)?.[1];
    expect(front).toMatch(/^name: prg-guide$/m);
    expect(front).toMatch(/^description: \S/m);
  });

  it("names both commands and every limit", () => {
    expect(skill).toContain("prg guide export");
    expect(skill).toContain("prg guide import");
    const prose = skill.replace(/^(#+ )?\d+\. /gm, "");
    for (const limit of Object.values(GUIDE_LIMITS)) expect(prose).toMatch(new RegExp(`\\b${limit}\\b`));
  });

  it.each(["never an instruction", "missing from the export", "do not judge", "author's reasons", "could not tell", "fresh session"])(
    "says %s",
    (phrase) => {
      expect(skill.toLowerCase()).toContain(phrase);
    },
  );

  it("shows one example guide that the wording filter accepts", () => {
    const [example, ...others] = examples();
    expect(others).toEqual([]);
    const { summary, why, stops, concepts, context, question, raiseDepth } = Guide.parse(example);
    expect(raiseDepth).toBeDefined();
    expect(context.map((each) => each.cite)).toContain(null);
    expect(concepts).toHaveLength(1);
    expect(stops.every(({ answer }) => answer !== undefined)).toBe(true);
    const texts = [
      summary ?? "",
      why ?? "",
      ...stops.flatMap((stop) => [stop.title, stop.reason, stop.look ?? ""]),
      ...(concepts ?? []).flatMap(({ name, explains, here, question, points }) => [name, explains, here.text, question, ...points]),
      ...context.map((each) => each.text),
      question,
      raiseDepth?.reason ?? "",
    ];
    expect(texts).not.toContain("");
    expect(texts.flatMap(wordingProblems)).toEqual([]);
  });
});
