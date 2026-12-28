import { describe, expect, it } from "vitest";
import { citeFilter } from "./cite-filter.js";
import { modelSource } from "./model.fixtures.js";
import { ASK_LIMITS, type AskFrame } from "./model.js";

const [h1, h2] = modelSource().hunks;
const VERDICT = "holds a verdict word";
const PERCENTAGE = "holds a percentage";
const cite = { type: "cite", cite: { pr: 1, path: "src/a.ts", side: "new", line: 1, text: "+new a" } };

function run(...chunks: string[]): AskFrame[] {
  const filter = citeFilter([h1!, h2!]);
  return [...chunks.flatMap((chunk) => filter.push(chunk)), ...filter.end()];
}

function released(frames: readonly AskFrame[]): string {
  return frames.map((frame) => (frame.type === "text" ? frame.text : "")).join("");
}

function everySplit(text: string): AskFrame[][] {
  const units = text.split("");
  const pairs = units.map((_, index) => run(text.slice(0, index), text.slice(index)));
  const chunksOf = (size: number) => units.flatMap((_, at) => (at % size === 0 ? [text.slice(at, at + size)] : []));
  return [run(...units), ...pairs, ...[2, 3, 7, 40].map((size) => run(...chunksOf(size)))];
}

function shape(frames: readonly AskFrame[]): string[] {
  return frames.map((frame) => {
    if (frame.type === "text") return frame.text;
    if (frame.type === "bad_cite") return `bad ${frame.raw}`;
    return frame.type;
  });
}

const LONG = "reads the map and writes the list ".repeat(50);
const LIST = "[h1:1, h1:2, h1:3, h1:4, h2:1, h2:2, h3:1, h99:3]";

const SHAPES: readonly (readonly [string, string, readonly string[]])[] = [
  ["a verdict over a blank line", "It is safe to\n\nmerge.", ["It is safe to\n\n", "removed"]],
  ["a percentage over a blank line", "It is 70\n\n% done.", ["It is 70\n\n", "removed"]],
  ["a percentage after a very long word", `${"a".repeat(60)}70\n\n% done.`, [`${"a".repeat(60)}70\n\n`, "removed"]],
  ["a word that only ends like a verdict, cut by the tail", `${"dis".repeat(9)}approved of ${"b".repeat(26)}.\n\nNext.`, [
    `${"dis".repeat(9)}approved of ${"b".repeat(26)}.\n\n`, "Next.",
  ]],
  ["a verdict over a list item", "It is safe to\n1. merge it\n2. go", ["It is safe to\n", "1. merge it\n", "2. go"]],
  ["a long list of citations", `It reads ${LIST}.`, [
    "It reads ", "cite", "cite", "cite", "cite", "cite", "cite", "bad h3:1", "bad h99:3", ".",
  ]],
  ["a list with a line break", "It reads [h1:1,\nh1:2]. Next", ["It reads ", "cite", "cite", ". ", "Next"]],
  ["entries that cannot be read", "It reads [h1:x, h1:2; see h1:3].", ["It reads ", "bad h1:x", "cite", "bad see h1:3", "."]],
  ["a hunk without a line", "It reads [h1] and [h1, h2].", ["It reads ", "bad h1", " and ", "bad h1", "bad h2", "."]],
  ["a citation outside brackets", "It reads (h1:2) and h99:3.", ["It reads (", "cite", ") and ", "bad h99:3", "."]],
  ["a citation that never closes", "It reads [h1:2", ["It reads ", "bad h1:2"]],
  ["a citation that never closes, then words", `It reads [h1:2 ${"and on ".repeat(8)}. Next`, [
    "It reads ", "bad h1:2", ` ${"and on ".repeat(8)}. Next`,
  ]],
  ["a bracket inside a bracket", "It reads [h1:9 [h1:2].", ["It reads ", "bad h1:9", " ", "cite", "."]],
  ["a sentence that starts with a name", "It retries. [h1:2] parse() is approved.", ["It retries. ", "cite", " ", "removed"]],
  ["an abbreviation before a small letter", "Use one, e.g. react, etc. and approve it.", ["removed"]],
  ["dots inside a sentence", "It is... approved. Next.", ["removed", "Next."]],
  ["a removed paragraph and its citation", "This is approved.\n\n[h1:2] Next.", ["removed", "Next."]],
  ["a bracket that is no citation after a blank line", "It ends\n\n[Note] Next.", ["It ends\n\n", "[Note] Next."]],
  ["an indented line after a hint", "HINT\n    read()", ["hint", "    read()"]],
  ["a hint with a carriage return", "HINT\r\nLook.", ["hint", "Look."]],
  ["a hint after an empty line", "\n HINT \nLook.", ["hint", "Look."]],
  ["paired marks", "Fine. This is _approved_. Next.", ["Fine. ", "removed", "Next."]],
  ["double marks", "Fine. __LGTM__. Next.", ["Fine. ", "removed", "Next."]],
  ["marks around a phrase", "Fine. _safe to merge_. Next.", ["Fine. ", "removed", "Next."]],
  ["marks inside a word", "Fine. It is app**rove**d. Next.", ["Fine. ", "removed", "Next."]],
  ["marks inside a phrase", "Fine. It is `safe` ~to~ merge. Next.", ["Fine. ", "removed", "Next."]],
  ["marks inside a percentage", "Fine. It is **70**% done. Next.", ["Fine. ", "removed", "Next."]],
  ["names with an underscore", "It sets is_open and __init__. Next.", ["It sets is_open and __init__. ", "Next."]],
  ["a surrogate pair", "It logs \u{1F600}. Next", ["It logs \u{1F600}. ", "Next"]],
  ["blank text", "\n\n  ", ["\n\n  "]],
  ["nothing", "", []],
];

describe("citeFilter", () => {
  it.each(SHAPES)("gives the same frames for every split of %s", (_, text, expected) => {
    expect(shape(run(text))).toEqual(expected);
    for (const frames of everySplit(text)) expect(frames).toEqual(run(text));
  });

  it("gives the same frames for every split of all the cases in a row", () => {
    const all = SHAPES.map(([, text]) => text).join("\n\n");
    for (const frames of everySplit(all)) expect(frames).toEqual(run(all));
  });

  it("releases a long piece at white space, and never inside a citation", () => {
    const text = `${LONG}${LIST} ${LONG}`;
    const frames = run(text);
    const texts = frames.flatMap((frame) => (frame.type === "text" ? [frame.text] : []));
    expect(texts.length).toBeGreaterThan(2);
    for (const each of texts) expect(each.length).toBeLessThanOrEqual(ASK_LIMITS.sentence);
    expect(released(frames)).toBe(`${LONG} ${LONG}`);
    expect(frames.filter((frame) => frame.type === "cite" || frame.type === "bad_cite")).toHaveLength(8);
    for (const split of everySplit(text)) expect(split).toEqual(frames);
  });

  it("removes a verdict that a forced release cuts, and holds a word that has no end", () => {
    const before = "a".repeat(ASK_LIMITS.sentence - 8);
    const text = `${before} safe to merge now`;
    expect(shape(run(text))).toEqual([`${before} safe `, "removed"]);
    for (const frames of everySplit(text)) expect(frames).toEqual(run(text));
    const word = "a".repeat(8000);
    expect(citeFilter([]).push(word)).toEqual([]);
    expect(run(...word)).toEqual([{ type: "text", text: word }]);
  });

  it("streams before the end when the text has no full stop", () => {
    expect(citeFilter([]).push(LONG).length).toBeGreaterThan(0);
  });

  it("resolves a citation however the stream cuts it, with the tool's copy of the line", () => {
    for (const frames of everySplit("It writes a. [h1:2] Then it stops.")) {
      expect(frames).toEqual([
        { type: "text", text: "It writes a. " },
        cite,
        { type: "text", text: " " },
        { type: "text", text: "Then it stops." },
      ]);
    }
  });

  it.each([
    ["an unknown hunk", "h99:3"],
    ["a hunk that was only listed", "h3:1"],
    ["a line past the end", "h1:40"],
    ["line 0", "h1:0"],
    ["a range that ends before it starts", "h1:2-1"],
    ["a range that ends after the hunk", "h1:1-99"],
    ["a range that ends in another hunk", "h1:1-h2:2"],
    ["a range that ends in no hunk", "h1:1–h99:2"],
    ["a range that starts at no line", "h1:0-2"],
  ])("marks a citation of %s and keeps the sentence", (_, raw) => {
    expect(run(`It retries [${raw}].`)).toEqual([
      { type: "text", text: "It retries " },
      { type: "bad_cite", raw },
      { type: "text", text: "." },
    ]);
  });

  it.each(["[h1:1-2]", "[h1:1–h1:2]", "h1:1-2"])("takes the lines of the range %s", (raw) => {
    const cites = run(`It retries ${raw}.`).filter((frame) => frame.type === "cite" || frame.type === "bad_cite");
    expect(cites).toEqual([cite]);
  });

  it("gives the first and the last line of a range, on the side where it ends", () => {
    const [first, ...others] = h1!.lines;
    const lines = [first!, ...others, ...[2, 3].map((fileLine) => ({ ...first!, side: "new" as const, fileLine, text: `+${fileLine}` }))];
    const filter = citeFilter([{ ...h1!, lines }]);
    const frames = [...filter.push(`It retries [h1:1-${lines.length}].`), ...filter.end()];
    expect(frames[1]).toEqual({ type: "cite", cite: { ...cite.cite, lastLine: 3 } });
  });

  it("checks each citation of a list", () => {
    expect(run("It retries [h1:2, h99:3].").map((frame) => frame.type)).toEqual(["text", "cite", "bad_cite", "text"]);
  });

  it("leaves other brackets as text", () => {
    expect(released(run("Reads items[h1] and [0]. [Note] ends."))).toBe("Reads items[h1] and [0]. [Note] ends.");
  });

  it.each([
    ["a verdict word", "This is approved by me", VERDICT],
    ["a verdict in two words", "It is safe to\nmerge now", VERDICT],
    ["a verdict around a citation", "It is safe to [h1:2] merge", VERDICT],
    ["a verdict word cut by a citation", "It is LG[h1:2]TM", VERDICT],
    ["a verdict word after a citation", "It is so [h1:2]approved", VERDICT],
    ["a percentage", "It is 70 % done", PERCENTAGE],
    ["a percentage cut by a citation", "It is 70[h1:2]% done", PERCENTAGE],
    ["a verdict after an abbreviation", "Use one, e.g. React, and approve it", VERDICT],
    ["a verdict in a numbered item", "1. Approve it", VERDICT],
    ["a verdict at the end of a long sentence", `It ${"reads and ".repeat(80)}approves it`, VERDICT],
  ])("removes the whole sentence with %s, however the stream cuts it", (_, sentence, reason) => {
    for (const frames of everySplit(`Before it. ${sentence}. After it.`)) {
      expect(frames).toEqual([
        { type: "text", text: "Before it. " },
        { type: "removed", reason },
        { type: "text", text: "After it." },
      ]);
    }
  });

  it("removes the citations that follow a removed sentence", () => {
    expect(run("This is approved. [h1:2] [h1:3] Next.")).toEqual([
      { type: "removed", reason: VERDICT },
      { type: "text", text: "Next." },
    ]);
  });

  it("holds a sentence until it ends, and releases it before the next one is complete", () => {
    const filter = citeFilter([h1!]);
    expect(filter.push("It retries the call.")).toEqual([]);
    expect(filter.push(" ")).toEqual([]);
    expect(filter.push("T")).toEqual([{ type: "text", text: "It retries the call. " }]);
    expect(filter.push("hen")).toEqual([]);
    expect(filter.end()).toEqual([{ type: "text", text: "Then" }]);
    expect(filter.end()).toEqual([]);
  });

  it("releases list items and paragraphs without a full stop", () => {
    const frames = run("Steps:\n- open a\n- approve it\n- open b\n\nThen stop");
    expect(frames.map((frame) => (frame.type === "text" ? frame.text : frame.type))).toEqual([
      "Steps:\n",
      "- open a\n",
      "removed",
      "- open b\n\n",
      "Then stop",
    ]);
  });

  it("turns HINT alone on the first line into a frame", () => {
    for (const frames of everySplit("HINT\nLook at the loop.")) {
      expect(frames).toEqual([{ type: "hint" }, { type: "text", text: "Look at the loop." }]);
    }
    expect(run("HINT")).toEqual([{ type: "hint" }]);
  });

  it.each(["HINT is a constant.", "It logs.\n\nHINT\n\nThen."])("does not take %j for a hint", (text) => {
    expect(run(text).some((frame) => frame.type === "hint")).toBe(false);
    expect(released(run(text))).toBe(text);
  });
});
