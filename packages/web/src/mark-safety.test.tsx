import type { HunkView, UnitView } from "@prg/core";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api.js";
import { SETTLE_MS } from "./current-hunk.js";
import { guidedView } from "./guide.fixtures.js";
import { setRect } from "./layout.fixtures.js";
import {
  currentPath,
  doneFrame,
  fixtureHunk,
  hunkEl,
  idle,
  media,
  MODEL,
  openApp,
  panel,
  regionOf,
  sentFrame,
  withStatus,
} from "./unit-harness.fixtures.js";
import { stackView } from "./views.fixtures.js";

const session = fixtureHunk("src/session.ts");
const util = fixtureHunk("src/util.ts");
const use = fixtureHunk("src/use.ts");
const live: UnitView = { ...stackView, model: MODEL };
const EXPLAIN = "I can explain this";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function cite(hunk: HunkView, line = 12) {
  const { pr, path } = hunk.part;
  return { type: "cite", cite: { pr, path, side: "new", line, text: "+new" } } as const;
}

async function askWithCites(page: Awaited<ReturnType<typeof openApp>>, ...cites: ReturnType<typeof cite>[]) {
  await page.user.keyboard("a");
  await page.user.keyboard("Why?{Enter}");
  await waitFor(() => expect(page.asks).toHaveLength(1));
  await page.asks[0]!.send(sentFrame("unit"), { type: "text", text: "See " }, ...cites, doneFrame());
}

describe("a citation", () => {
  it("makes the cited hunk current, so that a mark after it names that hunk", async () => {
    const page = await openApp(live);
    await page.user.keyboard("j");
    await askWithCites(page, cite(session));
    await page.user.click(screen.getByRole("button", { name: "session.ts:12" }));
    expect(currentPath()).toBe("src/session.ts");
    await page.user.keyboard("1");
    expect(page.marks()).toEqual([{ action: "mark", part: session.part, mark: "explained" }]);
  });

  it("goes to the pull request that it names, not to the same path and line of the asked one", async () => {
    const twin: HunkView = { ...use, part: { ...use.part, path: session.part.path } };
    const [bottom, top] = live.layers;
    const view: UnitView = {
      ...live,
      layers: [bottom!, { ...top!, stops: top!.stops.map((stop) => ({ ...stop, hunks: [twin] })) }],
    };
    const page = await openApp(view);
    await askWithCites(page, cite(twin));
    await page.user.click(screen.getByRole("button", { name: "session.ts:12" }));
    expect(hunkEl(twin).getAttribute("data-current")).toBe("true");
  });

  it("is plain text when no hunk of the unit has that pull request, path, side and line", async () => {
    const page = await openApp(live);
    await askWithCites(page, cite({ ...session, part: { ...session.part, pr: 8 } }), cite(util, 99));
    expect(screen.getByText("session.ts:12").tagName).toBe("SPAN");
    expect(screen.getByText("util.ts:99").tagName).toBe("SPAN");
  });

  it("opens the code of a cited hunk that is folded", async () => {
    const page = await openApp(withStatus(live, [session.part], "gap"));
    await askWithCites(page, cite(session));
    await page.user.click(screen.getByRole("button", { name: "session.ts:12" }));
    expect(hunkEl(session).classList.contains("is-folded")).toBe(false);
  });
});

describe("hidden code", () => {
  const code = () => screen.queryByLabelText("Diff of src/session.ts");
  const bar = () => hunkEl(session).querySelector(".hunk-bar")!;

  it("hides and shows a hunk with no mark by its bar, its button and the key", async () => {
    const page = await openApp(live);
    await page.user.click(bar());
    expect(code()).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Show code" }));
    expect(code()).not.toBeNull();
    await page.user.keyboard("f");
    expect(code()).toBeNull();
    await page.user.keyboard("f");
    expect(code()).not.toBeNull();
    expect(page.marks()).toEqual([]);
  });

  it("shows itself again before a mark is taken", async () => {
    const { time, now } = clock();
    const page = await openApp(live, { now });
    await page.user.keyboard("f1");
    expect(code()).not.toBeNull();
    expect(page.marks()).toEqual([]);
    expect(panel().getByText("This code was hidden. It shows now. Press again to mark.")).toBeDefined();
    await act(() => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))));
    time.at += SETTLE_MS;
    await page.user.keyboard("1");
    expect(page.marks()).toHaveLength(1);
  });

  it("is shown first when a whole section is marked", async () => {
    const page = await openApp(guidedView);
    await page.user.keyboard("f");
    await page.user.click(screen.getByRole("button", { name: "I can explain this section" }));
    expect(screen.getByLabelText("Diff of src/use.ts")).toBeDefined();
    expect(page.marks()).toEqual([]);
    expect(page.actions.filter(({ action }) => action === "mark_parts")).toEqual([]);
  });

  it("opens again on a second click of the same citation", async () => {
    const range = { start: 10, count: 4 };
    const text = "@@ -10,4 +10,4 @@\n if (a) {\n   one();\n   two();\n }";
    const long = { ...session, text, oldRange: range, newRange: range };
    const layers = live.layers.map((layer) => ({
      ...layer,
      stops: layer.stops.map((stop) => ({ ...stop, hunks: stop.hunks.map((hunk) => (hunk === session ? long : hunk)) })),
    }));
    const page = await openApp({ ...live, layers });
    await askWithCites(page, cite(session));
    for (let click = 0; click < 2; click++) {
      await page.user.click(screen.getByRole("button", { name: "session.ts:12" }));
      expect(document.querySelectorAll(".is-cited")).toHaveLength(1);
      await page.user.click(screen.getByRole("button", { name: "Hide block at line 10" }));
      expect(document.querySelectorAll(".is-cited")).toHaveLength(0);
    }
  });

  it("does not move the page when it is shown", async () => {
    const page = await openApp(guidedView);
    setRect(hunkEl(use), -4000, 3000);
    const scrolled = vi.spyOn(hunkEl(use), "scrollIntoView");
    await page.user.keyboard("f");
    expect(scrolled).toHaveBeenCalledTimes(1);
    await page.user.keyboard("f");
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it("keeps the bar of a long hunk in view when it is hidden from its middle", async () => {
    const page = await openApp(live);
    setRect(hunkEl(session), -4000, 3000);
    const scrolled = vi.spyOn(hunkEl(session), "scrollIntoView");
    await page.user.click(bar());
    expect(scrolled).toHaveBeenCalledWith({ block: "start" });
  });
});

describe("the guard of a mark", () => {
  it("does not mark a hunk that a focused radio button holds while another hunk covers the reading line", async () => {
    const page = await openApp(live);
    vi.stubGlobal("innerHeight", 900);
    await page.user.keyboard("j");
    await page.user.keyboard("a");
    screen.getByRole("radio", { name: "This hunk" }).focus();
    setRect(regionOf(session), 60, 230);
    setRect(regionOf(util), 240, 1400);
    fireEvent.scroll(window);
    setRect(regionOf(session), 60, 400);
    setRect(regionOf(util), 412, 1400);
    fireEvent.scroll(window);
    await page.user.keyboard("1");
    expect(page.marks()).toEqual([]);
    expect(panel().getByText("Brought hunk into view. Press again to mark.")).toBeDefined();
  });

  it("marks nothing when the place of the hunk is not known", async () => {
    const page = await openApp(live);
    vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue(new DOMRect(0, 0, 0, 0));
    await page.user.keyboard("1");
    expect(page.marks()).toEqual([]);
  });
});

function clock() {
  const time = { at: 10_000 };
  return { time, now: () => time.at };
}

describe("after a key brought the hunk into view", () => {
  it("refuses a second press for a moment and takes it after that", async () => {
    const { time, now } = clock();
    const page = await openApp(live, { now });
    vi.stubGlobal("innerHeight", 900);
    setRect(regionOf(session), 2000, 2300);
    await page.user.keyboard("1");
    setRect(regionOf(session), 100, 400);
    await act(() => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))));
    time.at += SETTLE_MS - 1;
    await page.user.keyboard("1");
    expect(page.marks()).toEqual([]);
    time.at += 1;
    await page.user.keyboard("1");
    expect(page.marks()).toHaveLength(1);
  });
});

describe("after the page moved to the next hunk by itself", () => {

  it("refuses a second press for a moment, says why, and takes it after that", async () => {
    const { time, now } = clock();
    const page = await openApp(live, { now });
    await page.user.keyboard("1");
    await waitFor(() => expect(currentPath()).toBe("src/util.ts"));
    await idle();
    await act(() => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))));
    time.at += SETTLE_MS - 1;
    await page.user.keyboard("1");
    expect(page.marks()).toHaveLength(1);
    expect(panel().getByText("Moved to the next hunk")).toBeDefined();
    time.at += 1;
    await page.user.keyboard("1");
    expect(page.marks()).toHaveLength(2);
  });

  it("refuses the buttons too", async () => {
    const { now } = clock();
    const page = await openApp(live, { now });
    await page.user.click(panel().getByRole("button", { name: EXPLAIN }));
    await waitFor(() => expect(currentPath()).toBe("src/util.ts"));
    await idle();
    fireEvent.click(panel().getByRole("button", { name: EXPLAIN }), { detail: 1 });
    expect(page.marks()).toHaveLength(1);
  });

  it.each(["j", "k", "n"])("does not delay a mark after the reader pressed %s", async (key) => {
    const { now } = clock();
    const page = await openApp(live, { now });
    await page.user.keyboard("1");
    await waitFor(() => expect(currentPath()).toBe("src/util.ts"));
    await idle();
    await page.user.keyboard(`${key}2`);
    expect(page.marks()).toHaveLength(2);
  });

  it("does not delay a mark after a click in a hunk or in the outline", async () => {
    const { now } = clock();
    const page = await openApp(live, { now });
    await page.user.keyboard("1");
    await waitFor(() => expect(currentPath()).toBe("src/util.ts"));
    await idle();
    await page.user.click(hunkEl(util));
    await page.user.keyboard("2");
    expect(page.marks()).toHaveLength(2);
  });

  it.each([1440, 390])("takes no mark from the later clicks of a double click at %i px", async (width) => {
    media(width);
    const page = await openApp(live);
    fireEvent.click(panel().getByRole("button", { name: EXPLAIN }), { detail: 2 });
    expect(page.marks()).toEqual([]);
  });
});

describe("the place of the mark buttons", () => {
  it("has nothing that comes and goes under it in the dock", async () => {
    media(390);
    const page = await openApp(withStatus(live, [use.part], "gap"), { slow: ["mark"] });
    const lastInDock = () => document.querySelector(".dock-inner")?.lastElementChild?.className;
    expect(lastInDock()).toBe("dock-marks");
    await page.user.keyboard("1");
    expect(panel().getByText("Saving…")).toBeDefined();
    expect(lastInDock()).toBe("dock-marks");
    await page.next(({ fail }) => fail(new ApiError("Mark refused")));
    expect(panel().getByRole("alert")).toBeDefined();
    expect(lastInDock()).toBe("dock-marks");
    await page.user.keyboard("1");
    await page.next();
    expect(panel().getByText(/^Marked line 12 in session\.ts/)).toBeDefined();
    expect(lastInDock()).toBe("dock-marks");
    await page.user.keyboard("j");
    expect(panel().getByText("Skip is only available before a hunk is marked.")).toBeDefined();
    expect(lastInDock()).toBe("dock-marks");
  });

  it.each([1440, 1024])("has nothing that comes and goes above it in the companion at %i px", async (width) => {
    media(width);
    const page = await openApp(withStatus(live, [util.part, use.part], "gap"));
    const above = () => {
      const sticky = document.querySelector(".companion-sticky");
      const names = [...(sticky?.children ?? [])].map((child) => child.className);
      const stack = document.querySelector(".mark-stack");
      return [names.slice(0, names.indexOf("companion-marks-pinned")), stack?.previousElementSibling ?? null];
    };
    const before = above();
    await page.user.keyboard("1");
    await idle();
    expect(panel().getByText("Every hunk has a mark.")).toBeDefined();
    expect(above()).toEqual(before);
  });
});

describe("a mark without an answer from the server", () => {
  it("does not say that the mark was not saved", async () => {
    const page = await openApp(live, { slow: ["mark"] });
    await page.user.keyboard("1");
    await page.user.keyboard("j");
    await page.next(({ fail }) => fail(new TypeError("Failed to fetch")));
    expect(hunkEl(session).textContent).toContain("No reply. The mark may be saved. Reload to check.");
    expect(panel().getByText(/^No reply\. The mark may be saved\. Reload to check: line 12 in session\.ts$/)).toBeDefined();
    expect(panel().queryByText(/Mark not saved/)).toBeNull();
  });

  it("keeps Mark not saved for a refusal", async () => {
    const page = await openApp(live, { slow: ["mark"] });
    await page.user.keyboard("1");
    await page.user.keyboard("j");
    await page.next(({ fail }) => fail(new ApiError("Mark refused")));
    expect(panel().getByText("Mark not saved: line 12 in session.ts")).toBeDefined();
  });
});

describe("the note Still saving", () => {
  it("goes away with the save that it waited for", async () => {
    const page = await openApp(live, { slow: ["override"] });
    await page.user.click(screen.getByRole("button", { name: "Change the depth" }));
    await page.user.click(screen.getByRole("radio", { name: "Deep" }));
    await page.user.type(screen.getByRole("textbox", { name: "Reason" }), "small");
    await page.user.click(screen.getByRole("button", { name: "Change the depth" }));
    await page.user.click(panel().getByRole("button", { name: EXPLAIN }));
    expect(panel().getByText("Still saving")).toBeDefined();
    await page.next();
    expect(panel().queryByText("Still saving")).toBeNull();
    expect(page.marks()).toEqual([]);
  });
});

describe("a save that ends behind something open", () => {
  it("moves neither the focus nor the current hunk behind the open outline", async () => {
    media(1024);
    const page = await openApp(live, { slow: ["mark"] });
    await page.user.keyboard("1");
    await page.user.click(screen.getByRole("button", { name: "Outline" }));
    const focused = document.activeElement;
    await page.next();
    expect(document.activeElement).toBe(focused);
    expect(currentPath()).toBe("src/session.ts");
  });

  it("leaves the focus in the open list of keys", async () => {
    const page = await openApp(live, { slow: ["mark"] });
    await page.user.keyboard("1");
    await page.user.keyboard("?");
    const focused = document.activeElement;
    await page.next();
    expect(document.activeElement).toBe(focused);
    expect(currentPath()).toBe("src/session.ts");
  });

  it("leaves the focus in the outline when the unit ends behind it", async () => {
    media(1024);
    const page = await openApp(live, { slow: ["close"] });
    await page.user.click(screen.getByRole("radio", { name: "I can explain this" }));
    await page.user.click(screen.getByRole("button", { name: "End the unit" }));
    await page.user.click(screen.getByRole("button", { name: "Outline" }));
    const focused = document.activeElement;
    await page.next();
    expect(document.activeElement).toBe(focused);
  });
});
