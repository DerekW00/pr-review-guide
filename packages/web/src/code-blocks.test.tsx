import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { codeBlocks } from "./code-blocks.js";
import { diffLines } from "./diff-lines.js";
import { DiffText } from "./diff-text.js";
import { codeLines } from "./layout.fixtures.js";

const TEXT = [
  "@@ -1,8 +1,9 @@",
  " function first(a) {",
  "   if (a) {",
  "-    return 1;",
  "+    log(a);",
  "+    return 2;",
  "   }",
  " ",
  "   return 3;",
  " }",
  " const after = 1;",
].join("\n");
const blocksOf = (text: string) => [...codeBlocks(diffLines(text)).values()].sort((a, b) => a.start - b.start);

describe("codeBlocks", () => {
  it("finds a function and the block inside it, and counts the changed lines", () => {
    expect(blocksOf(TEXT)).toEqual([
      { start: 1, end: 8, changed: 3 },
      { start: 2, end: 5, changed: 3 },
    ]);
  });

  it("knows blocks without braces, and leaves the empty line after them outside", () => {
    expect(blocksOf("+def a():\n+\tb()\n+\tc()\n+\n+d()")).toEqual([{ start: 0, end: 2, changed: 2 }]);
  });

  it("ends the block of a removed line where added lines start", () => {
    const text = " function a() {\n-  old();\n-}\n-function b() {\n-  x();\n-  y();\n+  one();\n+  two();\n }";
    expect(blocksOf(text)).toEqual([{ start: 3, end: 5, changed: 2 }]);
  });

  it("goes over no hunk header and offers no block of one line", () => {
    expect(blocksOf(" a {\n   b\n   c\n@@ -9 +9 @@\n   d\n }")).toEqual([{ start: 0, end: 2, changed: 0 }]);
    expect(blocksOf(" a {\n   b\n }")).toEqual([]);
  });

  it("keeps an inner context block foldable inside an outer removed line and treats tabs as 2 spaces", () => {
    const outerRemoved = [
      "-if (cond) {",
      "   if (inner) {",
      "     a();",
      "+    b();",
      "     c();",
      "   }",
      " }",
    ].join("\n");
    expect(blocksOf(outerRemoved)).toEqual([
      { start: 0, end: 5, changed: 1 },
      { start: 1, end: 4, changed: 1 },
    ]);

    const twoSpaceTab = [" function f() {", "  const a = 1;", "\tconst b = 2;", "  const c = 3;", " }"].join("\n");
    expect(blocksOf(twoSpaceTab)).toEqual([{ start: 0, end: 3, changed: 0 }]);
  });
});

describe("a block of code", () => {
  const view = (cited: { side: "new"; line: number } | null) => (
    <DiffText path="a.ts" text={TEXT} oldRange={{ start: 1, count: 8 }} newRange={{ start: 1, count: 9 }} cited={cited} />
  );

  it("hides its lines, says how many and how many changed, and shows them again", async () => {
    const user = userEvent.setup();
    render(view(null));
    await user.click(screen.getByRole("button", { name: "Hide block at line 2" }));
    expect(codeLines("+    log(a);")).toHaveLength(0);
    expect(codeLines("   return 3;")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "3 lines hidden, 3 changed" }));
    expect(codeLines("+    log(a);")).toHaveLength(1);
  });

  it("opens when a link goes to a line inside it", async () => {
    const user = userEvent.setup();
    const { rerender } = render(view(null));
    await user.click(screen.getByRole("button", { name: "Hide block at line 1" }));
    expect(codeLines("+    log(a);")).toHaveLength(0);
    rerender(view({ side: "new", line: 3 }));
    expect(codeLines("+    log(a);")).toHaveLength(1);
  });

  it("keeps the focus at its line when it opens", async () => {
    const user = userEvent.setup();
    render(view(null));
    await user.click(screen.getByRole("button", { name: "Hide block at line 2" }));
    screen.getByRole("button", { name: "3 lines hidden, 3 changed" }).focus();
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Hide block at line 2" }));
  });

  it("hides nothing in a text that has changed", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<DiffText path="a.ts" text={TEXT} />);
    await user.click(screen.getByRole("button", { name: "Hide block at line 2" }));
    expect(codeLines("+    log(a);")).toHaveLength(0);
    rerender(<DiffText path="a.ts" text={TEXT.replace(" function first", " // new\n function first")} />);
    expect(codeLines("+    log(a);")).toHaveLength(1);
  });
});
