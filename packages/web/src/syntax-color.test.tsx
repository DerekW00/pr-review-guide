import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DiffText } from "./diff-text.js";
import { colorDiff } from "./syntax-color.js";

const colorsOf = (path: string, text: string, line: number) =>
  Object.fromEntries((colorDiff(path, text).get(line) ?? []).map((token) => [token.text.trim(), token.color]));

describe("colorDiff", () => {
  it("colors the parts of a line", () => {
    expect(colorsOf("src/a.ts", '@@ -1 +1 @@\n+const port = "a" + 42; // why', 1)).toMatchObject({
      const: "keyword",
      '"a"': "string",
      42: "value",
      "// why": "comment",
    });
  });

  it("reads the old and the new side apart, so an opened string on one side does not color the other", () => {
    const text = "@@ -1,3 +1,3 @@\n-/* open\n+const a = 1;\n const b = 2;\n const c = 3; /* */";
    expect(colorsOf("a.ts", text, 1)).toEqual({ "/* open": "comment" });
    expect(colorsOf("a.ts", text, 3)).toMatchObject({ const: "keyword", 2: "value" });
  });

  it("knows a hunk that starts inside a block comment", () => {
    const text = "@@ -5,3 +5,3 @@\n  * don't stop\n  */\n const a = 1;";
    expect(colorsOf("a.ts", text, 1)).toEqual({ "* don't stop": "comment" });
    expect(colorsOf("a.ts", text, 3)).toMatchObject({ const: "keyword" });
  });

  it.each([
    ["a.py", '     the end of a text\n     """\n+    delete_all(user)\n+    return None', 2],
    ["a.ts", " the end of a text`;\n+const a = 1;", 1],
    ["a.tsx", "+<p>Matches /api/* only</p>\n+const a = 1;\n+const b = 2;", 1],
  ])("does not show live code of %s as text when the hunk starts inside a text", (path, text, line) => {
    const shown = Object.values(colorsOf(path, text, line));
    expect(shown).not.toContain("string");
    expect(shown).not.toContain("comment");
  });

  it.each([
    ["a.css", "+* { margin: 0; } /* reset */\n+a { color: red; }"],
    ["b.css", "+* { box-sizing: border-box; }"],
    ["a.ts", "+  * height\n+  + depth;"],
  ])("does not take a first line with a star for a comment in %s", (path, text) => {
    expect(colorDiff(path, text).get(0)?.[0]?.color).not.toBe("comment");
  });

  it.each([
    ["a very long line", "a.ts", `+const a = "${"x".repeat(1_000)}";`],
    ["a very long diff", "a.ts", "+const a = 1;\n".repeat(8_000)],
    ["code that is nested too deep", "a.ts", `+${"`${".repeat(500)}\n`.repeat(20)],
  ])("leaves %s plain and does not fail", (_, path, text) => {
    expect([...colorDiff(path, text).values()].flat().every(({ color }) => color === null)).toBe(true);
  });

  it.each(["LICENSE", "a.unknown", "constructor"])("leaves %s plain", (path) => {
    expect(colorDiff(path, "+const a = 1;").size).toBe(0);
  });

  it("knows a file by its whole name", () => {
    expect(colorDiff("tools/Makefile", "+# note").get(0)).toEqual([{ text: "# note", color: "comment" }]);
  });
});

describe("a colored diff", () => {
  it.each([
    ["a.tsx", "@@ -1,3 +1,4 @@\n <b title='x'>{a < b && `v${n}`}</b>\n-\told()\n+\n+/* open\n\\ No newline at end of file"],
    ["a.md", "+# Title\n+* item\n+```ts\n+const a = 1"],
    ["a.json", '+{"a": [1, true, null]}'],
    ["a.yml", "+a: &b\n+  - 'c'"],
    ["a.ts", "+const \u202Ename\u202C = '\u2066';"],
  ])("keeps every character of %s", (path, text) => {
    const { rerender } = render(<DiffText path={path} text={text} />);
    const shown = () => [...screen.getByLabelText(/^Diff of/).querySelectorAll(".diff-code")].map((line) => line.textContent);
    const colored = shown();
    expect(screen.getByLabelText(/^Diff of/).querySelector("[class^='code-']")).not.toBeNull();
    rerender(<DiffText path="plain" text={text} />);
    expect(colored).toEqual(shown());
    rerender(<DiffText path="a.ts" text="+const other = 1;" />);
    expect(shown()).toEqual(["+const other = 1;"]);
  });
});

describe("the code colors", () => {
  const css = readFileSync(resolve(import.meta.dirname, "tokens.css"), "utf8");
  const [light = "", dark = ""] = css.split("@media (prefers-color-scheme: dark)");
  const valueOf = (theme: string, name: string) => new RegExp(`--${name}: #([0-9a-f]{6});`).exec(theme)?.[1] ?? "";
  const luminance = (hex: string) => {
    const [r = 0, g = 0, b = 0] = [0, 2, 4].map((at) => {
      const part = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  it.each(["keyword", "string", "value", "name", "type", "comment"])("%s is readable on every diff line", (color) => {
    expect(css).toContain(`.code-${color} {\n  color: var(--code-${color});`);
    for (const theme of [light, dark]) {
      for (const back of ["surface", "diff-add-bg", "diff-del-bg"]) {
        const pair = [luminance(valueOf(theme, `code-${color}`)), luminance(valueOf(theme, back))].sort((a, b) => b - a);
        expect(((pair[0] ?? 0) + 0.05) / ((pair[1] ?? 0) + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
