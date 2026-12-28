import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { diffLines, hunkContext } from "./diff-lines.js";
import { DiffText } from "./diff-text.js";
import { codeLines } from "./layout.fixtures.js";

describe("diffLines", () => {
  it("numbers header, context, removed and added lines from old and new ranges", () => {
    const text = "@@ -10,3 +20,4 @@ function f()\n keep\n-old\n+new1\n+new2\n tail";
    const ranges = { oldRange: { start: 10, count: 3 }, newRange: { start: 20, count: 4 } };
    expect(diffLines(text, ranges)).toEqual([
      { kind: "header", oldNumber: null, newNumber: null, text: "@@ -10,3 +20,4 @@ function f()" },
      { kind: "context", oldNumber: 10, newNumber: 20, text: " keep" },
      { kind: "removed", oldNumber: 11, newNumber: null, text: "-old" },
      { kind: "added", oldNumber: null, newNumber: 21, text: "+new1" },
      { kind: "added", oldNumber: null, newNumber: 22, text: "+new2" },
      { kind: "context", oldNumber: 12, newNumber: 23, text: " tail" },
    ]);
  });

  it("handles a hunk without a header when ranges are given", () => {
    const text = " before\n-old\n+new";
    const ranges = { oldRange: { start: 5, count: 2 }, newRange: { start: 8, count: 2 } };
    expect(diffLines(text, ranges)).toEqual([
      { kind: "context", oldNumber: 5, newNumber: 8, text: " before" },
      { kind: "removed", oldNumber: 6, newNumber: null, text: "-old" },
      { kind: "added", oldNumber: null, newNumber: 9, text: "+new" },
    ]);
  });

  it("does not advance line numbers on no-newline markers", () => {
    const text = "@@ -1,2 +1,2 @@\n a\n-b\n\\ No newline at end of file\n+c\n\\ No newline at end of file";
    const ranges = { oldRange: { start: 1, count: 2 }, newRange: { start: 1, count: 2 } };
    expect(diffLines(text, ranges)).toEqual([
      { kind: "header", oldNumber: null, newNumber: null, text: "@@ -1,2 +1,2 @@" },
      { kind: "context", oldNumber: 1, newNumber: 1, text: " a" },
      { kind: "removed", oldNumber: 2, newNumber: null, text: "-b" },
      { kind: "header", oldNumber: null, newNumber: null, text: "\\ No newline at end of file" },
      { kind: "added", oldNumber: null, newNumber: 2, text: "+c" },
      { kind: "header", oldNumber: null, newNumber: null, text: "\\ No newline at end of file" },
    ]);
  });

  it("parses header ranges when ranges are omitted and leaves numbers null without a header", () => {
    expect(diffLines("@@ -3 +7 @@\n-old\n+new")).toEqual([
      { kind: "header", oldNumber: null, newNumber: null, text: "@@ -3 +7 @@" },
      { kind: "removed", oldNumber: 3, newNumber: null, text: "-old" },
      { kind: "added", oldNumber: null, newNumber: 7, text: "+new" },
    ]);
    expect(diffLines(" keep\n-old\n+new")).toEqual([
      { kind: "context", oldNumber: null, newNumber: null, text: " keep" },
      { kind: "removed", oldNumber: null, newNumber: null, text: "-old" },
      { kind: "added", oldNumber: null, newNumber: null, text: "+new" },
    ]);
  });

  it("returns no lines for empty text", () => {
    expect(diffLines("")).toEqual([]);
  });
});

describe("DiffText", () => {
  it("shows both line numbers in an aria-hidden gutter and keeps plus and minus signs as text", () => {
    render(
      <DiffText
        path="src/a.ts"
        text={"@@ -4,2 +8,2 @@\n ctx\n-old\n+new"}
        oldRange={{ start: 4, count: 2 }}
        newRange={{ start: 8, count: 2 }}
      />,
    );
    const diff = screen.getByLabelText("Diff of src/a.ts");
    const gutters = [...diff.querySelectorAll(".diff-gutter")];
    expect(gutters).toHaveLength(4);
    expect(gutters.every((gutter) => gutter.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(gutters.map((gutter) => [...gutter.children].map((cell) => cell.textContent))).toEqual([
      ["", ""],
      ["4", "8"],
      ["5", ""],
      ["", "9"],
    ]);
    expect(codeLines("-old")).toHaveLength(1);
    expect(codeLines("+new")).toHaveLength(1);
  });

  it("works when only text without numbers is known", () => {
    render(<DiffText path="src/case.ts" text={"-old\n+new"} />);
    const diff = screen.getByLabelText("Diff of src/case.ts");
    expect(diff.querySelectorAll(".diff-gutter")).toHaveLength(0);
    expect(codeLines("-old")).toHaveLength(1);
    expect(codeLines("+new")).toHaveLength(1);
  });

  it("never scrolls vertically and makes the gutter unselectable in tokens.css", () => {
    const css = readFileSync(resolve(import.meta.dirname, "tokens.css"), "utf8");
    const diffRule = /\n\.diff \{([^}]*)\}/.exec(css)?.[1];
    expect(diffRule).toContain("max-height: none;");
    expect(diffRule).toContain("overflow-x: auto;");
    expect(diffRule).toContain("overflow-y: hidden;");
    const gutterRule = /\n\.diff-gutter \{([^}]*)\}/.exec(css)?.[1];
    expect(gutterRule).toContain("user-select: none;");
  });
});

describe("hunkContext", () => {
  it.each([
    ["@@ -10,3 +20,4 @@ function f()\n keep", "function f()"],
    ["@@ -10,3 +20,4 @@\n keep", ""],
    ["@@ -1 +1 @@ class A {\r\n keep", "class A {"],
    [" keep", ""],
    ["", ""],
  ])("takes the text after the line numbers of %j", (text, context) => {
    expect(hunkContext(text)).toBe(context);
  });
});
