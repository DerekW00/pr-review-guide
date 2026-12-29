import type { PartKey, ReadingView } from "@prg/core";
import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Api } from "./api.js";
import { guide, session, use, util } from "./guide.fixtures.js";
import { partsOf, sectionId, sectionNextId, type GuidePart, type OpenSections } from "./guide-parts.js";
import { setRect } from "./layout.fixtures.js";
import { SEND_EVERY_MS, useReadingClock } from "./use-reading-clock.js";

const reading: ReadingView = {
  keptIn: { host: "my-server", folder: "~/pr-records/widgets" },
  resume: null,
  flagged: [],
  readStops: [],
  explained: [],
};

const parts = partsOf(guide);
const bothOpen: OpenSections = { stops: new Set(["g2", "g3"]), supporting: false };

const place = { at: 0, visible: true, focused: true, covered: false };
const frames: FrameRequestCallback[] = [];

function section(stopId: string): HTMLElement {
  const found = document.getElementById(sectionId(stopId));
  if (!found) throw new Error(`no section ${stopId}`);
  return found;
}

function lay(callers: readonly [number, number], lifetime: readonly [number, number]): void {
  setRect(section("g2"), ...callers);
  setRect(section("g3"), ...lifetime);
}

beforeEach(() => {
  Object.assign(place, { at: 0, visible: true, focused: true, covered: false });
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  vi.stubGlobal("innerHeight", 1000);
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => frames.push(run));
  vi.stubGlobal("cancelAnimationFrame", () => frames.splice(0));
  vi.spyOn(document, "hasFocus").mockImplementation(() => place.focused);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (place.visible ? "visible" : "hidden"));
  for (const { stop } of parts) {
    const element = document.createElement("section");
    element.id = sectionId(stop.id);
    document.body.append(element);
  }
  lay([100, 2000], [2000, 4000]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

interface Given {
  readonly id: string;
  readonly isOn: boolean;
  readonly parts: readonly GuidePart[];
  readonly sections: OpenSections;
  readonly hidesCode: () => boolean;
}

function start(given: Partial<Given> = {}, answer: () => Promise<ReadingView | null> = async () => reading) {
  const sent: { id: string; sections: { first: PartKey | null; seconds: number; endSeen: boolean }[]; keepalive: boolean }[] = [];
  const unused = () => Promise.reject(new Error("not used"));
  const api: Api = {
    queue: unused,
    hide: unused,
    unit: unused,
    act: unused,
    cardAct: unused,
    recordPage: unused,
    readingTime: unused,
    time: (id, sections, keepalive) => {
      sent.push({ id, sections, keepalive });
      return answer();
    },
  };
  const onAnswer = vi.fn<(reading: ReadingView | null) => void>();
  const onFailure = vi.fn<() => void>();
  let renders = 0;
  const all = { id: "octo/widgets#7", isOn: true, parts, sections: bothOpen, hidesCode: () => false, ...given };
  const hook = renderHook(
    (props: Given) => {
      renders += 1;
      return useReadingClock({
        ...props,
        api,
        linesOf: () => 29,
        now: () => place.at * 1000,
        isCovered: () => place.covered,
        onAnswer,
        onFailure,
      });
    },
    { initialProps: all, wrapper: StrictMode },
  );
  return {
    ...hook,
    sent,
    onAnswer,
    onFailure,
    renders: () => renders,
    set: (next: Partial<Given>) => hook.rerender({ ...all, ...next }),
    seconds: () => sent.flatMap(({ sections }) => sections.map(({ first, seconds }) => [first?.path ?? "top", seconds])),
  };
}

function nextFrame(): void {
  for (const run of frames.splice(0)) run(0);
}

function input(at: number, type = "scroll"): void {
  place.at = at;
  window.dispatchEvent(new Event(type));
  while (frames.length > 0) nextFrame();
}

function hide(at: number): void {
  place.at = at;
  place.visible = false;
  document.dispatchEvent(new Event("visibilitychange"));
}

const settled = () => act(async () => {});

describe("useReadingClock", () => {
  it.each(["scroll", "keydown", "click", "pointermove"])("counts from the opening to the next %s", (type) => {
    const page = start();
    input(8, type);
    hide(8);
    expect(page.seconds()).toEqual([["src/use.ts", 8]]);
  });

  it("does not render the page for an input", () => {
    const page = start();
    const before = page.renders();
    for (let at = 1; at < 50; at += 1) input(at, "pointermove");
    expect(page.renders()).toBe(before);
  });

  it("sends when the section on the reading line changes, and gives each its own seconds", () => {
    const page = start();
    input(10);
    expect(page.sent).toEqual([]);
    lay([-1900, 200], [200, 2200]);
    input(15);
    expect(page.seconds()).toEqual([["src/use.ts", 15]]);
    hide(22);
    expect(page.seconds().slice(1)).toEqual([["src/session.ts", 7]]);
  });

  it("counts the part above the first section as no section", () => {
    lay([600, 2000], [2000, 4000]);
    const page = start();
    hide(9);
    expect(page.sent[0]?.sections).toEqual([{ first: null, seconds: 9, endSeen: false }]);
  });

  it("counts nothing below the last section or while every section is closed", () => {
    const page = start();
    lay([-4000, -2000], [-2000, 50]);
    input(5);
    input(50);
    hide(60);
    expect(page.seconds()).toEqual([["src/use.ts", 5]]);

    const closed = start({ sections: { stops: new Set(), supporting: false } });
    place.visible = true;
    input(70);
    hide(90);
    expect(closed.sent).toEqual([]);
  });

  it("counts nothing while the outline or a dialog covers the code", () => {
    const page = start();
    place.covered = true;
    input(5, "click");
    input(50);
    place.covered = false;
    input(60, "click");
    hide(63);
    expect(page.seconds()).toEqual([["src/use.ts", 5], ["src/use.ts", 3]]);
  });

  it("takes an end as seen when the Next button is in view, also when the edge of the section is not", () => {
    const next = document.createElement("button");
    next.id = sectionNextId("g2");
    document.body.append(next);
    lay([-500, 1040], [1040, 3000]);
    setRect(next, 960, 1010);
    const page = start();
    input(5);
    expect(page.sent).toEqual([]);
    setRect(next, 940, 990);
    input(6);
    expect(page.sent.map(({ sections }) => sections)).toEqual([[{ first: use.part, seconds: 6, endSeen: true }]]);
  });

  it("sends each minute what is counted", () => {
    const page = start();
    input(50);
    act(() => vi.advanceTimersByTime(SEND_EVERY_MS));
    expect(page.sent).toEqual([
      {
        id: "octo/widgets#7",
        sections: [{ first: use.part, seconds: 50, endSeen: false }],
        keepalive: false,
      },
    ]);
    act(() => vi.advanceTimersByTime(SEND_EVERY_MS));
    expect(page.sent).toHaveLength(1);
  });

  it("sends with keepalive when the page is hidden, and counts nothing until it is seen", () => {
    const page = start();
    hide(12);
    expect(page.sent.map(({ keepalive }) => keepalive)).toEqual([true]);
    input(40, "pointermove");
    input(70);
    place.at = 100;
    place.visible = true;
    document.dispatchEvent(new Event("visibilitychange"));
    hide(103);
    expect(page.seconds()).toEqual([["src/use.ts", 12], ["src/use.ts", 3]]);
  });

  it("sends with keepalive when the page goes away", () => {
    const page = start();
    place.at = 12;
    window.dispatchEvent(new Event("pagehide"));
    expect(page.sent).toMatchObject([{ keepalive: true, sections: [{ seconds: 12 }] }]);
  });

  it("counts nothing while another window has the focus", () => {
    const page = start();
    place.at = 10;
    place.focused = false;
    window.dispatchEvent(new Event("blur"));
    input(60, "pointermove");
    place.at = 100;
    place.focused = true;
    window.dispatchEvent(new Event("focus"));
    hide(104);
    expect(page.seconds().reduce((sum, [, seconds]) => sum + Number(seconds), 0)).toBe(14);
  });

  it("says that the end was seen when the bottom of a section is in the free part of the screen", () => {
    const dock = document.createElement("div");
    dock.className = "unit-dock";
    setRect(dock, 900, 1000);
    document.body.append(dock);
    const page = start();
    lay([-1000, 950], [950, 3000]);
    input(10);
    expect(page.sent).toEqual([]);
    lay([-1100, 890], [890, 3000]);
    input(20);
    expect(page.sent.map(({ sections }) => sections)).toEqual([[{ first: use.part, seconds: 20, endSeen: true }]]);
  });

  it("does not take an end as seen while code of the section is hidden", () => {
    const page = start({ hidesCode: () => true });
    lay([-1100, 890], [890, 3000]);
    input(10);
    page.set({ hidesCode: () => false });
    lay([-1100, 1200], [1200, 3000]);
    input(20);
    page.unmount();
    expect(page.sent.flatMap(({ sections }) => sections).some(({ endSeen }) => endSeen)).toBe(false);
  });

  it("does not take an end as seen that a growing dock covers one frame later", () => {
    const dock = document.createElement("div");
    dock.className = "unit-dock";
    setRect(dock, 950, 1000);
    document.body.append(dock);
    const page = start();
    lay([-1000, 940], [940, 3000]);
    place.at = 10;
    window.dispatchEvent(new Event("scroll"));
    nextFrame();
    setRect(dock, 890, 1000);
    nextFrame();
    hide(20);
    expect(page.sent.map(({ sections }) => sections)).toEqual([[{ first: use.part, seconds: 20, endSeen: false }]]);
  });

  it("sends the end with the seconds when one step shows the end and leaves the section", () => {
    const page = start();
    lay([-1900, 200], [200, 2200]);
    input(15);
    expect(page.sent.map(({ sections }) => sections)).toEqual([[{ first: use.part, seconds: 15, endSeen: true }]]);
  });

  it("sends once more when a section with its end seen has its seconds", () => {
    const page = start();
    lay([-1000, 500], [500, 3000]);
    input(4);
    for (const at of [10, 20, 28]) input(at, "pointermove");
    expect(page.seconds()).toEqual([["src/use.ts", 4]]);
    input(29, "pointermove");
    expect(page.seconds()).toEqual([["src/use.ts", 4], ["src/use.ts", 25]]);
    input(40, "pointermove");
    expect(page.sent).toHaveLength(2);
  });

  it("does not take a section that was jumped over as seen to its end", () => {
    const page = start();
    lay([-3000, -100], [-100, 3000]);
    input(10);
    expect(page.sent[0]?.sections).toEqual([{ first: use.part, seconds: 10, endSeen: false }]);
  });

  it("does not say that the end was seen of a section that has other hunks now", () => {
    const page = start({ sections: { stops: new Set(["g2"]), supporting: false } });
    lay([-1000, 500], [0, 0]);
    input(0.5);
    const regrouped = parts.map((part) =>
      part.stop.id === "g2" ? { ...part, stop: { ...part.stop, hunks: [use.part, util.part] } } : part,
    );
    place.at = 30;
    page.set({ parts: regrouped, sections: { stops: new Set(), supporting: false } });
    hide(30);
    expect(page.sent.at(-1)?.sections).toEqual([{ first: use.part, seconds: 30, endSeen: false }]);
  });

  it("sends a failed part again with the next one and tells the page", async () => {
    let fails = true;
    const page = start({}, async () => {
      if (fails) throw new Error("no server");
      return reading;
    });
    input(10);
    act(() => vi.advanceTimersByTime(SEND_EVERY_MS));
    await settled();
    expect(page.onFailure).toHaveBeenCalledTimes(1);
    expect(page.onAnswer).not.toHaveBeenCalled();
    fails = false;
    input(15);
    act(() => vi.advanceTimersByTime(SEND_EVERY_MS));
    await settled();
    expect(page.seconds()).toEqual([["src/use.ts", 10], ["src/use.ts", 15]]);
    expect(page.onAnswer).toHaveBeenCalledWith(reading);
  });

  it("drops an answer that is older than the last one", async () => {
    const answers: ((reading: ReadingView) => void)[] = [];
    const page = start({}, () => new Promise((resolve) => answers.push(resolve)));
    input(10);
    act(() => vi.advanceTimersByTime(SEND_EVERY_MS));
    input(20);
    act(() => vi.advanceTimersByTime(SEND_EVERY_MS));
    const newer = { ...reading, readStops: ["g2"] };
    answers[1]?.(newer);
    await settled();
    answers[0]?.(reading);
    await settled();
    expect(page.onAnswer.mock.calls).toEqual([[newer]]);
  });

  it("measures and sends nothing while it is off", () => {
    const page = start({ isOn: false });
    input(30);
    act(() => vi.advanceTimersByTime(SEND_EVERY_MS));
    hide(40);
    expect(page.sent).toEqual([]);
  });

  it("sends the rest under its own unit when the unit changes, and takes no answer for it", async () => {
    const page = start();
    place.at = 25;
    page.set({ id: "octo/widgets#9" });
    expect(page.sent.map(({ id }) => id)).toEqual(["octo/widgets#7"]);
    await settled();
    expect(page.onAnswer).not.toHaveBeenCalled();
    hide(31);
    expect(page.sent.map(({ id, sections }) => [id, sections[0]?.seconds])).toEqual([
      ["octo/widgets#7", 25],
      ["octo/widgets#9", 6],
    ]);
  });

  it("stops for good when the page leaves", () => {
    const page = start();
    place.at = 5;
    page.unmount();
    expect(page.seconds()).toEqual([["src/use.ts", 5]]);
    input(50);
    act(() => vi.advanceTimersByTime(SEND_EVERY_MS * 3));
    hide(90);
    expect(page.sent).toHaveLength(1);
  });

  it("waits for each send in flight when it is told to stop", async () => {
    let finish: (reading: ReadingView) => void = () => {};
    const page = start({}, () => new Promise((resolve) => (finish = resolve)));
    place.at = 5;
    let stopped = false;
    const stopping = page.result.current().then(() => (stopped = true));
    expect(page.sent).toHaveLength(1);
    await settled();
    expect(stopped).toBe(false);
    finish(reading);
    await stopping;
    input(60);
    hide(80);
    expect(page.sent).toHaveLength(1);
  });

  it("names a section by its first hunk", () => {
    lay([-4000, -2000], [100, 3000]);
    const page = start();
    hide(4);
    expect(page.sent[0]?.sections[0]?.first).toEqual(session.part);
  });

  it("retries immediately on the next input when a newlyRead send fails after sub-second endSeen", async () => {
    let fails = true;
    const page = start({}, async () => {
      if (fails) throw new Error("offline");
      return reading;
    });
    lay([-1000, 500], [500, 3000]);
    input(0.4);
    expect(page.sent).toEqual([]);
    for (const at of [10, 20, 29]) input(at, "pointermove");
    expect(page.sent).toHaveLength(1);
    expect(page.sent[0]?.sections).toEqual([{ first: use.part, seconds: 29, endSeen: true }]);
    await settled();
    fails = false;
    input(30, "pointermove");
    await settled();
    expect(page.sent).toHaveLength(2);
    expect(page.sent[1]?.sections).toEqual([{ first: use.part, seconds: 30, endSeen: true }]);
  });
});
