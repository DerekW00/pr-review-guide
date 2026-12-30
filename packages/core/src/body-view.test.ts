import { describe, expect, it } from "vitest";
import { bodyPreview, bodyView, CONTEXT_LIMITS, type BodyView } from "./context.js";

const none = { comments: 0, images: 0, html: 0 };

function viewOf(body: string): BodyView {
  const view = bodyView(body);
  if (view === null) throw new Error("no view");
  return view;
}

const textOf = (body: string) => viewOf(body).blocks.map((block) => block.text);

describe("bodyView", () => {
  it.each([null, "", " \n\t\r\n "])("gives nothing for %j", (body) => {
    expect(bodyView(body)).toBeNull();
  });

  it("keeps headings, list items with depth, paragraphs and fenced code as blocks", () => {
    const body = [
      "## Why ##",
      "First line",
      "second line",
      "",
      "- one",
      "  - two",
      "    1. three",
      "      * four",
      "- [ ] five",
      "  continued",
      "",
      "```ts",
      "const a = 1;",
      "",
      "# not a heading",
      "```",
      "After",
    ].join("\r\n");

    expect(viewOf(body)).toEqual({
      left: none,
      cut: false,
      blocks: [
        { kind: "heading", text: "Why" },
        { kind: "text", text: "First line\nsecond line" },
        { kind: "item", text: "one", depth: 0 },
        { kind: "item", text: "two", depth: 1 },
        { kind: "item", text: "1. three", depth: 2 },
        { kind: "item", text: "four", depth: 2 },
        { kind: "item", text: "[ ] five\ncontinued", depth: 0 },
        { kind: "code", text: "const a = 1;\n\n# not a heading" },
        { kind: "text", text: "After" },
      ],
    });
  });

  it("reads a fence that opens on the line of a list marker", () => {
    const view = viewOf("- ```js\n  run()\n    deeper\n  ```\n\n## Why\nBecause <!-- hidden --> it broke.");

    expect(view.left.comments).toBe(1);
    expect(view.blocks).toEqual([
      { kind: "code", text: "run()\n  deeper" },
      { kind: "heading", text: "Why" },
      { kind: "text", text: "Because  it broke." },
    ]);
  });

  it("ends an open fence of a list item where the item ends", () => {
    expect(viewOf("1. ~~~\n   make\n\nAfter").blocks).toEqual([
      { kind: "item", text: "1.", depth: 0 },
      { kind: "code", text: "make" },
      { kind: "text", text: "After" },
    ]);
  });

  it.each([
    "This has been broken since\n2023. Users saw stale sessions.",
    "See section\n4) of the runbook.",
  ])("keeps a number that starts a line inside a paragraph: %j", (body) => {
    expect(viewOf(body).blocks).toEqual([{ kind: "text", text: body }]);
  });

  it("keeps the numbers of an ordered list, and lets one that starts at 1 end a paragraph", () => {
    expect(viewOf("Steps\n1. build\n2) check\n\n2023.").blocks).toEqual([
      { kind: "text", text: "Steps" },
      { kind: "item", text: "1. build", depth: 0 },
      { kind: "item", text: "2) check", depth: 0 },
      { kind: "item", text: "2023.", depth: 0 },
    ]);
  });

  it("removes comments, images and HTML tags and counts them", () => {
    const view = viewOf(
      [
        "<!-- template: say why",
        "``` -->",
        "Intro ![shot](https://example.com/a_(1).png) and ![ref][one]",
        "<details><summary>More</summary>",
        '<img src="https://example.com/b.png" width="10">',
        "Body<br/>next",
        "</details>",
      ].join("\n"),
    );

    expect(view.left).toEqual({ comments: 1, images: 3, html: 5 });
    expect(view.blocks).toEqual([
      { kind: "text", text: "Intro  and\nMore" },
      { kind: "text", text: "Body\nnext" },
    ]);
  });

  it.each([
    "Returns Promise<void> and Map<string, Array<T>>",
    "Renders <Button> in Vec<u8>, a < b > c",
    "See <https://example.com> and <someone@example.com>",
    "An unclosed <!-- stays",
    "Use `<div>` and ``a ` <!-- b --> ![c](d)`` here",
  ])("leaves %j as typed", (body) => {
    expect(viewOf(body)).toEqual({ blocks: [{ kind: "text", text: body }], left: none, cut: false });
  });

  it("leaves markup inside a fence as typed", () => {
    const view = viewOf("~~~\n<div><!-- a --> Promise<void>\n~~~");
    expect(view).toEqual({
      blocks: [{ kind: "code", text: "<div><!-- a --> Promise<void>" }],
      left: none,
      cut: false,
    });
  });

  it("does not let a lone backtick protect markup in a later paragraph", () => {
    expect(viewOf("a ` b\n\n<div>c</div> `").left.html).toBe(2);
  });

  it("escapes bidi controls in text and code", () => {
    expect(textOf("a\u202Eb\n\n```\nc\u2066d\n```")).toEqual(["a\\u202Eb", "c\\u2066d"]);
  });

  it("holds at most the limit and says that text was dropped", () => {
    const view = viewOf(`${"a".repeat(CONTEXT_LIMITS.body - 1)}\n\nbcd\n\nefg`);

    expect(view.cut).toBe(true);
    expect(view.blocks.map((block) => block.text.length)).toEqual([CONTEXT_LIMITS.body - 1, 1]);
  });

  it("gives no blocks but the count for a body of images only", () => {
    expect(viewOf("![a](b.png)")).toEqual({ blocks: [], left: { ...none, images: 1 }, cut: false });
  });

  it.each(["<!--", "`x ``y ", "![![", '<a x="', "<a ", "- ", "#"])("handles a long run of %j quickly", (piece) => {
    const started = Date.now();
    bodyView(piece.repeat(100_000 / piece.length));
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("bodyPreview", () => {
  it("stops before the second heading", () => {
    const preview = bodyPreview(viewOf("## A\none\n## B\ntwo"), 600);

    expect(preview.blocks.map((block) => block.text)).toEqual(["A", "one"]);
    expect(preview.cut).toBe(true);
  });

  it("cuts on a block edge when the next block does not fit", () => {
    const preview = bodyPreview(viewOf("12345\n\n67890"), 8);

    expect(preview.blocks.map((block) => block.text)).toEqual(["12345"]);
    expect(preview.cut).toBe(true);
  });

  it("cuts inside the first block when only headings are before it", () => {
    const preview = bodyPreview(viewOf("## Why\n1234567890"), 8);

    expect(preview.blocks.map((block) => block.text)).toEqual(["Why", "12345"]);
    expect(preview.cut).toBe(true);
  });

  it("does not stop at a second heading that has no text before it", () => {
    const preview = bodyPreview(viewOf("# Summary\n## Why\nText\n## How\nmore"), 600);

    expect(preview.blocks.map((block) => block.text)).toEqual(["Summary", "Why", "Text"]);
    expect(preview.cut).toBe(true);
  });

  it.each([
    ["is longer than the limit", "## 1234567890\n## Why\nabcdefghij", ["12345678", "Why", "abcdefgh"]],
    ["fills the limit", "## 12345678\nabcdefghij", ["12345678", "abcdefgh"]],
  ])("is not a heading alone when the heading %s", (_name, body, texts) => {
    expect(bodyPreview(viewOf(body), 8).blocks.map((block) => block.text)).toEqual(texts);
  });

  it("is the whole view when it fits", () => {
    const view = viewOf("## A\none ![x](y)");

    expect(bodyPreview(view, 600)).toEqual(view);
  });

  it("strips and counts uppercase HTML tags in PR bodies", () => {
    const view = viewOf('Before<BR><IMG src="https://example.com/a.png"><DIV>After</DIV>');
    expect(view.left).toEqual({ comments: 0, images: 1, html: 3 });
    expect(view.blocks.map((block) => block.text)).toEqual(["Before\nAfter"]);
  });
});
