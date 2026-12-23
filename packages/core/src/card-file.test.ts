import { describe, expect, it } from "vitest";
import authz from "../../../fixtures/cards/authz-which-rows.md?raw";
import errors from "../../../fixtures/cards/errors-swallowed-failure.md?raw";
import race from "../../../fixtures/cards/race-check-then-write.md?raw";
import timeout from "../../../fixtures/cards/timeout-on-outbound-call.md?raw";
import { parseCardFile } from "./card-file.js";
import { CardTextError, parseCardMarkdown, refuseHtml } from "./card-markdown.js";

const text = (value: string) => ({ kind: "text", text: value });
const code = (value: string) => ({ kind: "code", text: value });

function changed(from: string, to: string): string {
  expect(errors).toContain(from);
  return errors.replace(from, () => to);
}

function refusal(source: string): string {
  try {
    parseCardFile(source);
  } catch (error) {
    if (error instanceof CardTextError) return error.message;
    throw error;
  }
  throw new Error("the card was accepted");
}

const PROBLEM = "## Problem and solution";
const NOT_WHEN = "## Does not apply when";
const CHECK = "## Check in this diff";
const GLANCE = "glance: A catch that only logs or returns a default makes a failed action look like a success.";
const POINT_C = "  - id: c\n    text: The signal that reaches a person, or none.\n";

describe("parseCardFile", () => {
  it.each([
    { id: "errors-swallowed-failure", source: errors, wave: 1, status: "draft", points: ["a", "b", "c"] },
    { id: "timeout-on-outbound-call", source: timeout, wave: 1, status: "draft", points: ["a", "b", "c"] },
    { id: "authz-which-rows", source: authz, wave: 1, status: "approved", points: ["a", "b", "c"] },
    { id: "race-check-then-write", source: race, wave: 2, status: "draft", points: ["a", "b"] },
  ])("reads the fixture $id", ({ id, source, wave, status, points }) => {
    const card = parseCardFile(source);

    expect(card).toMatchObject({ id, wave, status, version: 1, license: "CC-BY-4.0" });
    expect(card.points.map((point) => point.id)).toEqual(points);
    expect(card.sources.length).toBeGreaterThan(0);
    for (const section of [card.problem, card.notWhen, card.check]) expect(section.length).toBeGreaterThan(0);
    expect(card.problem[0]).toMatchObject({ kind: "paragraph", content: [{ text: expect.stringMatching(/^Test card\./) }] });
  });

  it("keeps the front matter strings and puts each section in its field", () => {
    const card = parseCardFile(errors);

    expect(card.title).toBe("When this fails, who finds out?");
    expect(card.points[0]).toEqual({ id: "a", text: "What the caller receives after the catch." });
    expect(card.notWhen).toEqual([
      { kind: "list", ordered: false, items: [[text("The failure is expected and has a designed fallback, such as a cache miss.")]] },
    ]);
    expect(card.check).toEqual([
      { kind: "list", ordered: false, items: [[text("What the caller gets after the catch.")], [text("Which error kinds land in it.")]] },
    ]);
  });

  it("accepts CRLF line ends and a byte order mark", () => {
    expect(parseCardFile(`\uFEFF${errors.replaceAll("\n", "\r\n")}`)).toEqual(parseCardFile(errors));
  });

  it("accepts a less-than sign in text and a generic type in code", () => {
    const card = parseCardFile(changed("- Which error kinds land in it.", "- a < b holds for `Array<string>`."));

    expect(card.check).toMatchObject([{ items: [expect.anything(), [text("a < b holds for "), code("Array<string>"), text(".")]] }]);
    expect(parseCardFile(changed(GLANCE, "glance: 'Is a < b, or `Map<K, V>`?'")).glance).toBe("Is a < b, or `Map<K, V>`?");
  });

  it("does not take a heading inside a fence for a section", () => {
    const card = parseCardFile(changed("- Which error kinds land in it.", "~~~md\n## Not a section\n<div>\n~~~"));

    expect(card.check.at(-1)).toEqual({ kind: "code", text: "## Not a section\n<div>" });
  });

  it.each([
    ["an unknown front-matter key", changed("wave: 1", "wave: 1\nauthor: someone"), "author"],
    ["a missing glance", changed(`${GLANCE}\n`, ""), "glance"],
    ["an unknown status", changed("status: draft", "status: ready"), "status"],
    ["a third wave", changed("wave: 1", "wave: 3"), "wave"],
    ["another license", changed("license: CC-BY-4.0", "license: MIT"), "license"],
    ["a version of zero", changed("version: 1", "version: 0"), "version"],
    ["one point", errors.replace(/  - id: b\n[\s\S]*?(?=sources:)/, ""), "points"],
    ["five points", changed(POINT_C, `${POINT_C}  - {id: d, text: Four.}\n  - {id: e, text: Five.}\n`), "points"],
    ["two points with one id", changed("  - id: b", "  - id: a"), "points"],
    ["an unknown key in a point", changed(POINT_C, `${POINT_C}    weight: 2\n`), "points.2"],
    ["no source", errors.replace(/sources:\n[\s\S]*?(?=\n---)/, "sources: []"), "sources"],
    ["a script link", changed("url: https://www.usenix.org/conference/osdi14/technical-sessions/presentation/yuan", 'url: "javascript:alert(1)"'), "sources.0.url"],
    ["a blank title", changed("title: When this fails, who finds out?", 'title: "  "'), "title"],
    ["a title of two lines", changed("title: When this fails, who finds out?", 'title: "a\\nb"'), "title"],
    ["a repeated key", changed("wave: 1", "wave: 1\nwave: 1"), "front matter"],
    ["an alias", errors.replace("title: When this fails, who finds out?", "title: &t When?").replace(/^glance: .*$/m, "glance: *t"), "Alias"],
    ["a tag", changed("apply: This", "apply: !!js/function This"), "front matter"],
    ["no front matter", errors.slice(errors.indexOf(PROBLEM)), "front matter"],
    ["two sections swapped", errors.replace(NOT_WHEN, "## Held").replace(CHECK, NOT_WHEN).replace("## Held", CHECK), NOT_WHEN],
    ["a missing section", errors.slice(0, errors.indexOf(CHECK)), CHECK],
    ["a fourth section", `${errors}\n## More\n\nText.\n`, "## More"],
    ["a deeper heading", changed("- Which error kinds land in it.", "### Detail"), "### Detail"],
    ["an underlined heading", changed("- Which error kinds land in it.", "Detail\n---"), CHECK.slice(3)],
    ["text before the first section", changed(PROBLEM, `Intro.\n\n${PROBLEM}`), "before"],
    ["an empty section", `${errors.slice(0, errors.indexOf(CHECK))}${CHECK}\n\n`, CHECK],
    ["HTML in a section", changed("Test card.", "Test card. <img src=x onerror=alert(1)>"), PROBLEM.slice(3)],
    ["HTML in a list item", changed("- Which error kinds land in it.", "- <!-- hidden -->"), CHECK.slice(3)],
    ["HTML in the glance", changed(GLANCE, "glance: <img src=x onerror=alert(1)>"), "glance"],
    ["HTML in a point", changed("text: The signal that reaches a person, or none.", "text: </p>"), "points.2.text"],
    ["HTML in a source title", changed("title: Yuan et al., OSDI 2014", "title: <b>Yuan</b>"), "sources.0.title"],
    ["an unclosed fence", changed("- The failure is expected", "```\n- The failure is expected"), NOT_WHEN.slice(3)],
  ])("refuses %s and names it on one line", (_name, source, named) => {
    const message = refusal(source);

    expect(message).toContain(named);
    expect(message).not.toMatch(/[\r\n]/);
  });

  it("keeps a control character of the file out of the message", () => {
    expect(refusal(`${errors}\n## \u202E\u001B[2J\n\nText.\n`)).not.toMatch(/[\p{Cc}\p{Bidi_Control}]/u);
  });
});

describe("parseCardMarkdown", () => {
  it("reads two paragraphs", () => {
    expect(parseCardMarkdown("One\ntwo.\n\nThree.\n")).toEqual([
      { kind: "paragraph", content: [text("One two.")] },
      { kind: "paragraph", content: [text("Three.")] },
    ]);
  });

  it("reads a list of three with inline code", () => {
    expect(parseCardMarkdown("- `a` first\n- second `` b`c ``\n- third")).toEqual([
      { kind: "list", ordered: false, items: [[code("a"), text(" first")], [text("second "), code("b`c")], [text("third")]] },
    ]);
  });

  it("reads an ordered list", () => {
    expect(parseCardMarkdown("1. one\n2. two\n\n3) three")).toEqual([
      { kind: "list", ordered: true, items: [[text("one")], [text("two")], [text("three")]] },
    ]);
  });

  it("keeps a fence as it is", () => {
    expect(parseCardMarkdown("Before.\n```html\n<div>\n\n  ## x\n```\nAfter.")).toEqual([
      { kind: "paragraph", content: [text("Before.")] },
      { kind: "code", text: "<div>\n\n  ## x" },
      { kind: "paragraph", content: [text("After.")] },
    ]);
  });

  it("joins indented items and wrapped lines to their list", () => {
    expect(parseCardMarkdown("- one\n  more\n  1. under\n- two\n\nAfter.")).toEqual([
      { kind: "list", ordered: false, items: [[text("one more")], [text("under")], [text("two")]] },
      { kind: "paragraph", content: [text("After.")] },
    ]);
  });

  it("starts a new list when the kind changes at the margin", () => {
    expect(parseCardMarkdown("- one\n1. two").map((block) => block.kind === "list" && block.ordered)).toEqual([false, true]);
  });

  it("does not start a list at a number that only wrapped to the next line", () => {
    expect(parseCardMarkdown("Shown in\n2014. Still true.")).toEqual([
      { kind: "paragraph", content: [text("Shown in 2014. Still true.")] },
    ]);
  });

  it.each([
    ["an indented line under an unordered item", "- Published in\n  2014. Still true.\n- two", false],
    ["an unindented line under an unordered item", "- Published in\n2014. Still true.\n- two", false],
    ["an indented line under an ordered item", "1. Published in\n   2014. Still true.\n2. two", true],
  ])("keeps a wrapped number in %s", (_name, source, ordered) => {
    expect(parseCardMarkdown(source)).toEqual([
      { kind: "list", ordered, items: [[text("Published in 2014. Still true.")], [text("two")]] },
    ]);
  });

  it("keeps the numbered items under an unordered item", () => {
    expect(parseCardMarkdown("- a\n  1. x\n  2. y")).toEqual([
      { kind: "list", ordered: false, items: [[text("a")], [text("x")], [text("y")]] },
    ]);
  });

  it("keeps the items of a list whose numbers are right-aligned", () => {
    expect(parseCardMarkdown(" 9. a\n10. b")).toEqual([{ kind: "list", ordered: true, items: [[text("a")], [text("b")]] }]);
  });

  it("leaves Markdown outside the subset as text", () => {
    expect(parseCardMarkdown("**bold** [a](javascript:alert(1)) and a lone ` tick")).toEqual([
      { kind: "paragraph", content: [text("**bold** [a](javascript:alert(1)) and a lone ` tick")] },
    ]);
  });

  it("refuses a fence that never closes", () => {
    expect(() => parseCardMarkdown("~~~\ncode\n```")).toThrow(CardTextError);
  });
});

describe("refuseHtml", () => {
  it.each(["<div>", "</div>", "<!-- x -->", "<?php", "- item <br/>", "a `b` <i>", "`open <b>"])("refuses %s", (value) => {
    expect(() => refuseHtml(value)).toThrow(CardTextError);
  });

  it.each(["a < b", "a <= b", "<", "`<div>`", "```\n<div>\n```"])("accepts %s", (value) => {
    expect(() => refuseHtml(value)).not.toThrow();
  });
});
