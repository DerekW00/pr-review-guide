import { describe, expect, it } from "vitest";
import { hunkKey, hunkTexts, parseFile } from "./diff.js";
import { contentHash } from "./hash.js";
import {
  CRLF,
  DELETED_FILE,
  HEADER_LOOKALIKES,
  NEW_FILE,
  NO_NEWLINE,
  REPEATED_HUNKS,
  TWO_HUNKS,
} from "./patches.fixtures.js";
import type { ChangedFile } from "./types.js";

function file(patch: string | null): ChangedFile {
  return { path: "src/a.ts", previousPath: null, status: "modified", patch, additions: 0, deletions: 0 };
}

describe("parseFile", () => {
  it("returns one hunk per header with its ranges and changed lines", () => {
    const hunks = parseFile(file(TWO_HUNKS));

    expect(hunks).toEqual([
      {
        path: "src/a.ts",
        oldRange: { start: 1, count: 3 },
        newRange: { start: 1, count: 4 },
        added: ['import b from "b";'],
        removed: [],
        contentHash: contentHash("src/a.ts", ['import b from "b";'], []),
        occurrence: 0,
      },
      {
        path: "src/a.ts",
        oldRange: { start: 10, count: 2 },
        newRange: { start: 11, count: 2 },
        added: ["  return 2;"],
        removed: ["  return 1;"],
        contentHash: contentHash("src/a.ts", ["  return 2;"], ["  return 1;"]),
        occurrence: 0,
      },
    ]);
  });

  it("numbers hunks with the same changed lines in patch order", () => {
    const hunks = parseFile(file(REPEATED_HUNKS));

    expect(hunks.map((hunk) => hunk.occurrence)).toEqual([0, 0, 1]);
    expect(hunks.map(hunkKey)).toEqual(
      hunks.map(({ path, contentHash, occurrence }) => ({
        path,
        contentHash,
        occurrence,
      })),
    );
    expect(hunks[2]?.contentHash).toBe(hunks[0]?.contentHash);
  });

  it("returns no hunks for a file without patch text", () => {
    expect(parseFile(file(null))).toEqual([]);
  });

  it("reads a range without a count as one line and skips the no-newline marker", () => {
    expect(parseFile(file(NO_NEWLINE))).toMatchObject([
      {
        oldRange: { start: 1, count: 1 },
        newRange: { start: 1, count: 1 },
        added: ["new"],
        removed: ["old"],
      },
    ]);
  });

  it("reads a new file", () => {
    expect(parseFile(file(NEW_FILE))).toMatchObject([
      {
        oldRange: { start: 0, count: 0 },
        newRange: { start: 1, count: 2 },
        added: ["one", "two"],
        removed: [],
      },
    ]);
  });

  it("reads a deleted file", () => {
    expect(parseFile(file(DELETED_FILE))).toMatchObject([
      {
        oldRange: { start: 1, count: 2 },
        newRange: { start: 0, count: 0 },
        added: [],
        removed: ["one", "two"],
      },
    ]);
  });

  it("drops carriage returns from CRLF line endings", () => {
    expect(parseFile(file(CRLF))).toMatchObject([
      { added: ["new"], removed: ["old"] },
    ]);
  });

  it("keeps changed lines that look like file headers", () => {
    expect(parseFile(file(HEADER_LOOKALIKES))).toMatchObject([
      { added: ["++counter;"], removed: ["-- a comment marker"] },
    ]);
  });
});

describe("hunkTexts", () => {
  it.each([TWO_HUNKS, REPEATED_HUNKS, NO_NEWLINE, CRLF, HEADER_LOOKALIKES])(
    "cuts the patch at its headers and keeps every line",
    (patch) => {
      expect(hunkTexts(file(patch)).join("\n")).toBe(patch);
      expect(hunkTexts(file(patch))).toHaveLength(parseFile(file(patch)).length);
    },
  );

  it("gives nothing for a file without patch text", () => {
    expect(hunkTexts(file(null))).toEqual([]);
  });
});
