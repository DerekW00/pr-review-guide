import { describe, expect, it } from "vitest";
import { END_STATE_LABELS, WAYS_OUT } from "./labels.js";
import { renderRecordPage } from "./record-page.js";
import * as fixtures from "./record.fixtures.js";
import { RecordEvent } from "./record.js";
import { plainLine } from "./text.js";
import { END_STATES } from "./types.js";

const { base, closed, gap, overridden, questionAsked, selfMarked, shown, skipped, withdrawn } = fixtures;

function page(...events: object[]): string {
  return renderRecordPage(events.map((event) => RecordEvent.parse(event)));
}

function partLines(text: string): string[] {
  return text.split("\n").filter((line) => line.includes("lines "));
}

describe("renderRecordPage", () => {
  it("says what was read, explained, skipped and closed", () => {
    const other = { path: "src/other.ts", range: { start: 3, count: 1 } };
    const text = page(
      { ...base, type: "unit_opened", prs: [7] },
      shown,
      skipped,
      selfMarked,
      { ...gap, ...other },
      overridden,
      closed,
    );
    expect(text).toContain("octo/widgets#7");
    expect(text).toContain("explained on 2026-12-22 at commit aaa111");
    expect(text).toContain("I can explain this");
    expect(text).toContain("generated file");
    expect(partLines(text)).toEqual([
      "- #7 `src/retry.ts` lines 10-13: skipped on 2026-12-22 at commit aaa111; explained on 2026-12-22 at commit aaa111",
      "- #7 `src/other.ts` lines 3-3: gap on 2026-12-22 at commit aaa111",
    ]);
  });

  it.each([
    ["gap", [shown, gap], "gap on"],
    ["only shown", [shown], "shown, no mark on"],
  ])("never says explained for a part that is %s", (_, events, words) => {
    const text = page(...events);
    expect(text).toContain(words);
    expect(text).not.toContain("explained");
  });

  it.each([
    ["gap", [gap, selfMarked, gap], "gap on 2026-12-22 at commit aaa111"],
    ["explained", [selfMarked, gap, selfMarked], "explained on 2026-12-22 at commit aaa111"],
  ])("ends on %s when a mark returns to an earlier word", (_, events, last) => {
    expect(partLines(page(...events))[0]?.endsWith(`; ${last}`)).toBe(true);
    expect(partLines(page(...events))[0]?.split("; ")).toHaveLength(3);
  });

  it("writes a mark repeated in a row once", () => {
    expect(partLines(page(gap, gap))).toEqual(["- #7 `src/retry.ts` lines 10-13: gap on 2026-12-22 at commit aaa111"]);
  });

  it("says that a mark was taken back, after the marks that stand", () => {
    const later = { ...withdrawn, at: "2026-12-23T10:00:00Z", commit: "bbb222" };
    expect(partLines(page(gap, selfMarked, later))).toEqual([
      '- #7 `src/retry.ts` lines 10-13: gap on 2026-12-22 at commit aaa111; mark "explained" taken back on 2026-12-23 at commit bbb222',
    ]);
    expect(partLines(page(shown, skipped, later))).toEqual([
      '- #7 `src/retry.ts` lines 10-13: shown, no mark on 2026-12-22 at commit aaa111; mark "skipped" taken back on 2026-12-23 at commit bbb222',
    ]);
  });

  it("gives the lines of the last mark, not of a later view", () => {
    const moved = { ...shown, commit: "bbb222", range: { start: 90, count: 4 } };
    expect(partLines(page(selfMarked, moved))).toEqual([
      "- #7 `src/retry.ts` lines 10-13: explained on 2026-12-22 at commit aaa111",
    ]);
  });

  it("keeps a hostile path inside one code span", () => {
    const text = page({ ...shown, path: "a``b<b>\nc`" });
    expect(partLines(text)).toEqual([
      "- #7 ``` a``b<b>\uFFFDc` ``` lines 10-13: shown, no mark on 2026-12-22 at commit aaa111",
    ]);
  });

  it("lists a question apart from the marks, and has no section without one", () => {
    const text = page(questionAsked);
    expect(text).toContain(
      "## Questions\n\n- Asked a model about #7 `src/retry.ts` lines 10-13 (scope file, turn 2) on 2026-12-22 at commit aaa111\n",
    );
    expect(text).not.toContain("no mark");
    expect(page(selfMarked, questionAsked)).toContain(partLines(page(selfMarked))[0]);
    expect(page(shown)).not.toContain("## Questions");
  });

  it("escapes the override reason", () => {
    const text = page({ ...overridden, reason: "<img src=x> [a](b)" });
    expect(text).toContain("\\<img src=x\\> \\[a\\]\\(b\\)");
  });
});

describe("labels", () => {
  it("has the owner's words for every end state and way out", () => {
    expect(END_STATES.map((state) => END_STATE_LABELS[state])).toEqual([
      "I can explain this",
      "I have open gaps",
      "I need another person",
      "shipped, not read closely",
    ]);
    expect(WAYS_OUT).toEqual(["later", "ask another person", 'end it as "shipped, not read closely"']);
  });
});

describe("plainLine", () => {
  it("replaces every control character and escapes every bidirectional one", () => {
    expect(plainLine("a\u0000\n\u001b\u007f\u009f\u061c\u200e\u202e\u2066\u2069b é")).toBe(
      `a${"\uFFFD".repeat(5)}\\u061C\\u200E\\u202E\\u2066\\u2069b é`,
    );
  });
});
