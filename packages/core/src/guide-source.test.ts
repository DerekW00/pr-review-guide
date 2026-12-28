import { describe, expect, it } from "vitest";
import { hunkTexts, parseFile } from "./diff.js";
import { DESCRIPTION_CHARS, guideSource, hunkLines, renderGuideExport } from "./guide-source.js";
import { CRLF, NO_NEWLINE, TWO_HUNKS } from "./patches.fixtures.js";
import type { ChangedFile, PrInfo } from "./types.js";
import { A } from "./units.fixtures.js";

function file(patch: string): ChangedFile {
  return { path: "src/a.ts", previousPath: null, status: "modified", patch, additions: 0, deletions: 0 };
}

function linesOf(patch: string, index: number) {
  const hunk = parseFile(file(patch))[index]!;
  return hunkLines(hunk, hunkTexts(file(patch))[index]!);
}

describe("hunkLines", () => {
  it("numbers the changed and context lines with their side and file line", () => {
    expect(linesOf(TWO_HUNKS, 1)).toEqual([
      { line: 1, side: "old", fileLine: 10, text: "-  return 1;" },
      { line: 2, side: "new", fileLine: 11, text: "+  return 2;" },
      { line: 3, side: "new", fileLine: 12, text: " }" },
    ]);
  });

  it("does not count the no-newline marker", () => {
    expect(linesOf(NO_NEWLINE, 0)).toHaveLength(2);
  });

  it("drops carriage returns from CRLF line endings", () => {
    expect(linesOf(CRLF, 0).map((line) => line.text)).toEqual([" context", "-old", "+new"]);
  });
});

describe("the descriptions of a guide source", () => {
  const described = (body: string | null) =>
    guideSource("me/tool#1", "Skim", [{ pr: { ...A, body }, hits: [], notChecked: [] }]).descriptions;

  it("cuts a long one and says so", () => {
    expect(described("a".repeat(DESCRIPTION_CHARS + 1))).toEqual([{ pr: 1, text: "a".repeat(DESCRIPTION_CHARS), cut: true }]);
    expect(described("a".repeat(DESCRIPTION_CHARS))[0]?.cut).toBe(false);
  });

  it.each([null, "", " \n", "<!-- fill this in -->", "<!-- never closed"])("leaves out %j", (body) => {
    expect(described(body)).toEqual([]);
  });
});

describe("renderGuideExport", () => {
  it("writes control and bidirectional characters as escapes of the same JSON", () => {
    const line = "+a\u001b[2J b\u009b c\u007f d\u202e";
    const pr: PrInfo = {
      ref: { owner: "o", repo: "r", number: 1 },
      title: "t",
      author: null,
      body: null,
      headOwner: "o",
      headBranch: "feature",
      baseBranch: "main",
      headSha: "abc",
      state: "open",
      createdAt: "2026-01-01T00:00:00Z",
      mergedAt: null,
      files: [file(`@@ -0,0 +1 @@\n${line}`)],
    };

    const output = renderGuideExport(guideSource("o/r#1", "Skim", [{ pr, hits: [], notChecked: [] }]));

    expect(output).not.toMatch(/(?!\n)[\p{Cc}\p{Bidi_Control}]/u);
    for (const escape of ["\\u001b[2J", "\\u009b", "\\u007f", "\\u202E"]) expect(output).toContain(escape);
    expect(JSON.parse(output).hunks[0].lines).toEqual([{ line: 1, text: line }]);
  });
});
