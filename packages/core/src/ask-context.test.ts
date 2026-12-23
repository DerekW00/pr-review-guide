import { describe, expect, it } from "vitest";
import { anchorHunk, askContext } from "./ask-context.js";
import { hunkKey } from "./diff.js";
import type { GuideHunk } from "./guide-source.js";
import { modelSource } from "./model.fixtures.js";
import type { AskScope } from "./model.js";
import { modelSourceChars } from "./model-source.js";
import type { PartKey } from "./record.js";

const source = modelSource();
const ids = (hunks: readonly GuideHunk[] | undefined) => hunks?.map((hunk) => hunk.id);
const ALL = 1_000_000;

function partOf(id: string): PartKey {
  const { pr, hunk } = source.hunks.find((each) => each.id === id)!;
  return { pr, ...hunkKey(hunk) };
}

function charsOf(scope: AskScope): number {
  return askContext(source, partOf("h1"), scope, true, ALL)!.chars;
}

describe("askContext", () => {
  it.each<[AskScope, string[], string[]]>([
    ["hunk", ["h1"], ["h2", "h3", "h4"]],
    ["file", ["h1", "h2"], ["h3", "h4"]],
    ["unit", ["h1", "h2", "h3", "h4"], []],
  ])("sends the %s and lists every other hunk", (scope, sent, listedOnly) => {
    const context = askContext(source, partOf("h1"), scope, true, ALL);
    expect(context?.scope).toBe(scope);
    expect(ids(context?.sent)).toEqual(sent);
    expect(ids(context?.listedOnly)).toEqual(listedOnly);
    expect(context?.chars).toBe(modelSourceChars(source, context!));
  });

  it("goes down from unit to file to hunk to nothing as the limit falls", () => {
    const [unit, file, hunk] = [charsOf("unit"), charsOf("file"), charsOf("hunk")];
    expect(unit).toBeGreaterThan(file);
    expect(file).toBeGreaterThan(hunk);
    const scopeAt = (limit: number) => askContext(source, partOf("h1"), "unit", true, limit)?.scope ?? null;
    expect([unit, unit - 1, file, file - 1, hunk, hunk - 1].map(scopeAt)).toEqual([
      "unit",
      "file",
      "file",
      "hunk",
      "hunk",
      null,
    ]);
  });

  it("never sends more than was asked for", () => {
    expect(askContext(source, partOf("h1"), "hunk", true, charsOf("hunk") - 1)).toBeNull();
  });

  it("sends at most the file of the anchor while the gate is closed", () => {
    const scopeOf = (wanted: AskScope) => askContext(source, partOf("h1"), wanted, false, ALL)?.scope;
    expect((["hunk", "file", "unit"] as const).map(scopeOf)).toEqual(["hunk", "file", "file"]);
    expect(ids(askContext(source, partOf("h1"), "unit", false, ALL)?.sent)).toEqual(["h1", "h2"]);
  });

  it("gives nothing for a part that is not in the unit", () => {
    const gone = { ...partOf("h1"), occurrence: 5 };
    expect(anchorHunk(source, gone)).toBeUndefined();
    expect(anchorHunk(source, partOf("h4"))?.id).toBe("h4");
    expect(askContext(source, gone, "hunk", true, ALL)).toBeNull();
  });
});
