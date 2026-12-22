import { describe, expect, it } from "vitest";
import { parseFile } from "./diff.js";
import { TWO_HUNKS } from "./patches.fixtures.js";
import { placeThreads, type ReviewThread } from "./threads.js";

const hunks = parseFile({
  path: "src/a.ts",
  previousPath: null,
  status: "modified",
  patch: TWO_HUNKS,
  additions: 2,
  deletions: 1,
});

function thread(overrides: Partial<ReviewThread> = {}): ReviewThread {
  return { path: "src/a.ts", line: 1, side: "new", outdated: false, comments: [], ...overrides };
}

describe("placeThreads", () => {
  it("puts a thread on the new side into the hunk whose new range holds its line", () => {
    const last = thread({ line: 4 });
    const second = thread({ line: 12 });

    expect(placeThreads(hunks, [last, second])).toEqual({ byHunk: [[last], [second]], other: [] });
  });

  it("puts a thread on the old side into the hunk whose old range holds its line", () => {
    const first = thread({ line: 3, side: "old" });
    const second = thread({ line: 10, side: "old" });

    expect(placeThreads(hunks, [first, second])).toEqual({ byHunk: [[first], [second]], other: [] });
  });

  it.each([
    ["is outdated", thread({ outdated: true })],
    ["is on a whole file", thread({ side: "file", line: null })],
    ["is one line past a range", thread({ line: 4, side: "old" })],
    ["is on a file without this hunk", thread({ path: "src/b.ts" })],
  ])("keeps a thread that %s under other", (_, loose) => {
    expect(placeThreads(hunks, [loose])).toEqual({ byHunk: [[], []], other: [loose] });
  });
});
