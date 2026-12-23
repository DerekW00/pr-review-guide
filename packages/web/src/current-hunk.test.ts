import { describe, expect, it } from "vitest";
import {
  currentHeld,
  goesOn,
  holds,
  ignoresRepeat,
  markDecision,
  pickCurrent,
  readingLine,
  type MarkMoment,
  type Region,
  type Span,
} from "./current-hunk.js";

const FREE: Span = { top: 44, bottom: 900 };
const region = (id: string, top: number, bottom: number): Region => ({ id, span: { top, bottom } });

describe("readingLine", () => {
  it("stands at 28 percent of the free height", () => {
    expect(readingLine({ top: 0, bottom: 1000 })).toBe(280);
    expect(readingLine({ top: 100, bottom: 600 })).toBe(240);
  });
});

describe("holds", () => {
  it.each([
    ["covers the reading line and is longer than the window", region("a", -500, 2000), true],
    ["is wholly in view below the reading line", region("a", 700, 890), true],
    ["is wholly in view above the reading line", region("a", 44, 120), true],
    ["starts below the reading line and covers half of the free height", region("a", 472, 1300), true],
    ["starts below the reading line and covers a little less than half", region("a", 473, 1300), false],
    ["has 3 px left under the top bar", region("a", -300, 47), false],
    ["starts below the reading line and ends below the window", region("a", 700, 1200), false],
    ["is above the window", region("a", -300, 0), false],
    ["is below the window", region("a", 950, 1200), false],
    ["has no measured place", { id: "a", span: null }, true],
    ["is not on the page", null, false],
  ])("when the region %s: %s", (_name, each, expected) => {
    expect(holds(each, FREE)).toBe(expected);
  });

  it("takes the top of the dock as the bottom edge", () => {
    const behindDock = region("a", 720, 800);
    expect(holds(behindDock, { top: 44, bottom: 844 })).toBe(true);
    expect(holds(behindDock, { top: 44, bottom: 714 })).toBe(false);
  });
});

describe("pickCurrent", () => {
  const pick = (regions: readonly Region[], current: string | null, held = false) =>
    pickCurrent({ regions, current, free: FREE, held });

  it("keeps the current hunk while its region covers the line, whatever else is in view", () => {
    expect(pick([region("a", 60, 100), region("b", 110, 700)], "b")).toBe("b");
  });

  it("keeps a current hunk that is wholly in view although another region covers the line", () => {
    expect(pick([region("a", 60, 100), region("b", 110, 700)], "a")).toBe("a");
  });

  it("prefers the region on the line to a current one that only covers half of the window", () => {
    expect(pick([region("a", 60, 400), region("b", 412, 1400)], "b")).toBe("a");
  });

  it("leaves a hunk with 3 px under the top bar for the one on the line", () => {
    expect(pick([region("a", -300, 47), region("b", 59, 400), region("c", 412, 880)], "a")).toBe("b");
  });

  it("keeps the hunk whose answers fill the window", () => {
    expect(pick([region("a", -900, 1500), region("b", 1512, 1700)], "a")).toBe("a");
  });

  it("takes the nearer region when the line falls between two", () => {
    const line = readingLine(FREE);
    expect(pick([region("a", -300, line - 5), region("b", line + 40, 1200)], null)).toBe("a");
    expect(pick([region("a", -300, line - 40), region("b", line + 5, 1200)], null)).toBe("b");
  });

  it("changes nothing while a field or a draft holds the current hunk", () => {
    expect(pick([region("a", -900, -300), region("b", 60, 800)], "a", true)).toBe("a");
  });

  it("changes nothing when no region is on the page", () => {
    expect(pick([], "a")).toBe("a");
  });

  it("ignores regions without a measured place", () => {
    expect(pick([region("a", -900, -300), { id: "b", span: null }], "a")).toBe("a");
  });
});

describe("currentHeld", () => {
  const none = { inField: false, inText: false, atDraft: false };
  it("holds in a field and at a started draft, and lets go otherwise", () => {
    expect(currentHeld(none)).toBe(false);
    expect(currentHeld({ ...none, inField: true })).toBe(true);
    expect(currentHeld({ ...none, atDraft: true })).toBe(true);
  });
});

describe("markDecision", () => {
  const ready: MarkMoment = { locked: false, saving: false, allowed: true, inPlace: true };
  it.each([
    ["in place", ready, "mark"],
    ["not in place", { ...ready, inPlace: false }, "bring_into_view"],
    ["while a mark is saved", { ...ready, saving: true, inPlace: false }, "still_saving"],
    ["a mark that the hunk does not take", { ...ready, allowed: false }, "ignore"],
    ["an ended unit", { ...ready, locked: true, saving: true }, "ignore"],
  ] as const)("%s", (_name, moment, expected) => {
    expect(markDecision(moment)).toBe(expected);
  });
});

describe("goesOn", () => {
  it("goes on only for a reader who stayed and types nothing", () => {
    expect(goesOn({ pressedOn: "a", now: "a", typing: false })).toBe(true);
    expect(goesOn({ pressedOn: "a", now: "c", typing: false })).toBe(false);
    expect(goesOn({ pressedOn: "a", now: "a", typing: true })).toBe(false);
  });
});

describe("ignoresRepeat", () => {
  it("ignores a held mark key only", () => {
    expect(["1", "2", "3", "4"].map((key) => ignoresRepeat(key, true))).toEqual([true, true, true, true]);
    expect(["1", "2", "3", "4"].map((key) => ignoresRepeat(key, false))).toEqual([false, false, false, false]);
    expect(["j", "k", "n"].map((key) => ignoresRepeat(key, true))).toEqual([false, false, false]);
  });
});
