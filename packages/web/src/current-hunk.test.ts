import { describe, expect, it } from "vitest";
import {
  currentHeld,
  goesOn,
  ignoresRepeat,
  markDecision,
  mayMark,
  pickCurrent,
  readingLine,
  SETTLE_MS,
  settling,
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

describe("mayMark", () => {
  const may = (regions: readonly Region[], id: string, free: Span = FREE) => mayMark({ regions, id, free });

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
    ["has no measured place", { id: "a", span: null }, false],
  ])("when the region %s: %s", (_name, each, expected) => {
    expect(may([each], "a")).toBe(expected);
  });

  it("refuses a hunk that is not on the page", () => {
    expect(may([region("b", 100, 400)], "a")).toBe(false);
  });

  it("takes the top of the dock as the bottom edge", () => {
    const behindDock = [region("a", 720, 800)];
    expect(may(behindDock, "a", { top: 44, bottom: 844 })).toBe(true);
    expect(may(behindDock, "a", { top: 44, bottom: 714 })).toBe(false);
  });

  it.each([
    ["no free height", { top: 44, bottom: 44 }],
    ["a dock above the top bar", { top: 44, bottom: 10 }],
  ])("refuses every hunk with %s", (_name, free) => {
    expect(may([region("a", -500, 2000)], "a", free)).toBe(false);
  });

  it("takes the first hunk of a fresh unit, which starts below the reading line", () => {
    expect(may([region("a", 416, 1500), region("b", 1512, 1900)], "a")).toBe(true);
  });

  it("does not take a hunk that covers half of the window while another one covers the reading line", () => {
    expect(may([region("a", 60, 400), region("b", 412, 1400)], "b")).toBe(false);
  });
});

describe("the mark guard and the scroll selection", () => {
  const frees: readonly Span[] = [FREE, { top: 44, bottom: 640 }, { top: 44, bottom: 250 }, { top: 0, bottom: 1200 }];
  const pages: readonly (readonly number[])[] = [
    [340, 988, 60, 200, 1400, 40],
    [1084, 388, 3, 500, 500],
    [36, 36, 36, 900, 36, 2400, 300],
    [428, 429, 427, 856, 240],
  ];

  function layout(heights: readonly number[], scrolled: number, gap: number): Region[] {
    let top = 416 - scrolled;
    return heights.map((height, index) => {
      const each = region(`h${index}`, top, top + height);
      top += height + gap;
      return each;
    });
  }

  function everyPosition(check: (regions: readonly Region[], free: Span) => void): void {
    for (const free of frees) {
      for (const heights of pages) {
        for (const gap of [0, 12, 90]) {
          for (let scrolled = -40; scrolled < 4600; scrolled += 7) check(layout(heights, scrolled, gap), free);
        }
      }
    }
  }

  it("never disagree: a hunk that may be marked is the one that stays current", () => {
    const wrong: string[] = [];
    everyPosition((regions, free) => {
      for (const { id } of regions) {
        if (!mayMark({ regions, id, free })) continue;
        const kept = pickCurrent({ regions, current: id, free, held: false });
        if (kept !== id) wrong.push(`${id} may be marked, ${kept} is current`);
      }
    });
    expect(wrong).toEqual([]);
  });

  it("let the hunk on the reading line win unless the current one is wholly in view", () => {
    const wrong: string[] = [];
    everyPosition((regions, free) => {
      const line = readingLine(free);
      const onLine = regions.find(({ span }) => span !== null && span.top <= line && span.bottom > line);
      if (!onLine) return;
      if (!mayMark({ regions, id: onLine.id, free })) wrong.push(`${onLine.id} on the line may not be marked`);
      for (const { id, span } of regions) {
        if (id === onLine.id || span === null) continue;
        const whole = span.top >= free.top && span.bottom <= free.bottom;
        if (mayMark({ regions, id, free }) !== whole) wrong.push(`${id} against ${onLine.id}`);
        const expected = whole ? id : onLine.id;
        if (pickCurrent({ regions, current: id, free, held: false }) !== expected) wrong.push(`${id} is not ${expected}`);
      }
    });
    expect(wrong).toEqual([]);
  });

  it("never let a hunk with 3 px in view get a mark", () => {
    for (const free of frees) {
      const above = [region("a", free.top - 500, free.top + 3), region("b", free.top + 15, free.bottom + 300)];
      const below = [region("a", free.top - 500, free.bottom - 15), region("b", free.bottom - 3, free.bottom + 300)];
      expect(mayMark({ regions: above, id: "a", free })).toBe(false);
      expect(mayMark({ regions: above.slice(0, 1), id: "a", free })).toBe(false);
      expect(mayMark({ regions: below, id: "b", free })).toBe(false);
      expect(mayMark({ regions: below.slice(1), id: "b", free })).toBe(false);
    }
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

  it("takes the region that starts on the line, not the one that ends there", () => {
    const free: Span = { top: 0, bottom: 1000 };
    const regions = [region("a", -300, 280), region("b", 280, 2000)];
    expect(pickCurrent({ regions, current: null, free, held: false })).toBe("b");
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
  const ready: MarkMoment = { locked: false, saving: false, allowed: true, settling: false, inPlace: true };
  it.each([
    ["in place", ready, "mark"],
    ["not in place", { ...ready, inPlace: false }, "bring_into_view"],
    ["just after the page moved on by itself", { ...ready, settling: true, inPlace: false }, "just_moved"],
    ["while a mark is saved", { ...ready, saving: true, inPlace: false }, "still_saving"],
    ["a mark that the hunk does not take", { ...ready, allowed: false }, "ignore"],
    ["an ended unit", { ...ready, locked: true, saving: true }, "ignore"],
  ] as const)("%s", (_name, moment, expected) => {
    expect(markDecision(moment)).toBe(expected);
  });
});

describe("goesOn", () => {
  it("goes on only for a reader who stayed and types nothing", () => {
    const stayed = { pressedOn: "a", now: "a", typing: false, covered: false };
    expect(goesOn(stayed)).toBe(true);
    expect(goesOn({ ...stayed, now: "c" })).toBe(false);
    expect(goesOn({ ...stayed, typing: true })).toBe(false);
  });

  it("does not go on behind an open outline or dialog", () => {
    expect(goesOn({ pressedOn: "a", now: "a", typing: false, covered: true })).toBe(false);
  });
});

describe("settling", () => {
  it("counts from the moment that the next hunk is shown", () => {
    expect(settling(null, 1000)).toBe(false);
    expect(settling(1000, 1000)).toBe(true);
    expect(settling(1000, 1000 + SETTLE_MS - 1)).toBe(true);
    expect(settling(1000, 1000 + SETTLE_MS)).toBe(false);
  });
});

describe("ignoresRepeat", () => {
  it("ignores a held mark or undo key only", () => {
    expect(["1", "2", "3", "4"].map((key) => ignoresRepeat(key, true))).toEqual([true, true, true, true]);
    expect(ignoresRepeat("u", true)).toBe(true);
    expect(["1", "2", "3", "4"].map((key) => ignoresRepeat(key, false))).toEqual([false, false, false, false]);
    expect(["j", "k", "n"].map((key) => ignoresRepeat(key, true))).toEqual([false, false, false]);
  });
});
