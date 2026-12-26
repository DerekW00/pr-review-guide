import { MODEL_LABEL, type GuideView, type PartKey, type UnitAction, type UnitView } from "@prg/core";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SETTLE_MS } from "./current-hunk.js";
import { guide, guidedView, session, use, util } from "./guide.fixtures.js";
import { setRect } from "./layout.fixtures.js";
import {
  currentPath,
  hunkEl,
  idle,
  media,
  MODEL,
  openApp,
  panel,
  regionOf,
  withStatus,
} from "./unit-harness.fixtures.js";
import { stackView } from "./views.fixtures.js";

type OpenGuide = Extract<GuideView, { state: "open" }>;

const [helper, callers, lifetime] = guide.stops;
if (!helper || !callers || !lifetime) throw new Error("three sections are expected");

const twoSections: OpenGuide = { ...guide, stops: [{ ...callers, hunks: [use.part, util.part] }, lifetime] };
const flow: UnitView = { ...stackView, guide: twoSections };
const CALLERS = "1. Start at the callers";
const LIFETIME = "2. Then the lifetime";
const NEXT = "Next: Then the lifetime";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const page = () => within(screen.getByRole("region", { name: "Guide" }));
const line = (name: string) => page().getByRole("button", { name });
const isOpen = (name: string) => line(name).getAttribute("aria-expanded") === "true";
const endOf = (section: number) => page().getByRole("group", { name: `End of section ${section}` });
const diff = (path: string) => screen.queryByLabelText(`Diff of ${path}`);
const frame = () => act(() => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))));
const marked = (parts: readonly PartKey[], view = flow) => withStatus(view, parts, "explained");

const threeSections: UnitView = {
  ...stackView,
  guide: {
    ...guide,
    stops: [
      { ...callers, hunks: [use.part] },
      { ...helper, kind: "core", hunks: [util.part] },
      { ...lifetime, hunks: [session.part] },
    ],
  },
};
const HELPER = "2. Rename in the helper";

function clock() {
  const time = { at: 10_000 };
  return { time, now: () => time.at };
}

function currentIsOpen(): boolean {
  const current = document.querySelector('[data-current="true"]');
  return current?.closest(".guide-stop")?.querySelector('.stop-toggle[aria-expanded="true"]') != null;
}

describe("the marks at the end of a section", () => {
  it("lands on the section end after the last mark, and no later key marks anything there", async () => {
    const { time, now } = clock();
    const app = await openApp(flow, { now });
    await app.user.keyboard("1");
    await waitFor(() => expect(currentPath()).toBe("src/util.ts"));
    await idle();
    await frame();
    time.at += SETTLE_MS;
    await app.user.keyboard("1");
    await idle();
    expect(document.activeElement).toBe(endOf(1));
    await frame();
    await app.user.keyboard("1");
    time.at += SETTLE_MS * 10;
    await app.user.keyboard("12");
    fireEvent.click(panel().getByRole("button", { name: "I have a gap" }), { detail: 1 });
    expect(app.marks().map((each) => "part" in each && each.part)).toEqual([use.part, util.part]);
    expect(document.activeElement).toBe(endOf(1));
    expect(panel().getByText(/^This section is marked\./)).toBeDefined();
  });

  it.each([true, false])("gives one mark for a double press on the last hunk (slow save: %s)", async (slow) => {
    const { time, now } = clock();
    const app = await openApp(marked([use.part]), { now, slow: slow ? ["mark"] : [] });
    await frame();
    time.at += SETTLE_MS;
    fireEvent.keyDown(document.body, { key: "1" });
    fireEvent.keyDown(document.body, { key: "1" });
    await waitFor(() => expect(app.marks()).toHaveLength(1));
    if (slow) await app.next();
    await idle();
    fireEvent.keyDown(document.body, { key: "1" });
    expect(app.marks()).toEqual([{ action: "mark", part: util.part, mark: "explained" }]);
    expect(isOpen(LIFETIME)).toBe(false);
  });

  it("stays on the end when the page scrolls to it past a hunk of another open section", async () => {
    const app = await openApp(marked([use.part]));
    vi.stubGlobal("innerHeight", 900);
    await app.user.click(line(LIFETIME));
    await app.user.click(hunkEl(util));
    await app.user.keyboard("1");
    await idle();
    setRect(endOf(1), 60, 180);
    setRect(regionOf(use), -400, -300);
    setRect(regionOf(util), -200, 50);
    setRect(regionOf(session), 200, 800);
    fireEvent.scroll(window);
    await app.user.keyboard("1");
    expect(app.marks()).toHaveLength(1);
    setRect(endOf(1), -300, -180);
    fireEvent.scroll(window);
    expect(currentPath()).toBe("src/session.ts");
    await app.user.keyboard("1");
    expect(app.marks()[1]).toEqual({ action: "mark", part: session.part, mark: "explained" });
  });

  it("takes a new mark for the last hunk after k went back to it", async () => {
    const app = await openApp(marked([use.part]));
    await app.user.keyboard("1");
    await idle();
    await app.user.keyboard("1k");
    expect(currentPath()).toBe("src/util.ts");
    expect(panel().queryByText(/^This section is marked\./)).toBeNull();
    await app.user.keyboard("2");
    expect(app.marks()).toHaveLength(2);
    expect(app.marks()[1]).toEqual({ action: "mark", part: util.part, mark: "gap" });
  });

  it("marks nothing in another open section after the button of a section took the reader to its end", async () => {
    const app = await openApp(threeSections);
    await app.user.click(line("3. Then the lifetime"));
    await app.user.click(line(HELPER));
    await app.user.click(hunkEl(use));
    const region = within(page().getByRole("region", { name: HELPER }));
    await app.user.click(region.getByRole("button", { name: "I can explain this section" }));
    await idle();
    expect(document.activeElement).toBe(endOf(2));
    expect(currentPath()).toBe("src/util.ts");
    await app.user.keyboard("12");
    expect(app.marks()).toEqual([{ action: "mark_parts", parts: [util.part], mark: "explained" }]);
  });

  it("stands at the last hunk after the button of a section, so j goes on to the next section", async () => {
    const app = await openApp(flow);
    await app.user.click(page().getByRole("button", { name: "I can explain this section" }));
    await idle();
    expect(currentPath()).toBe("src/util.ts");
    expect(panel().getByText("Section 1 of 2 · hunk 2 of 2")).toBeDefined();
    await app.user.keyboard("j");
    expect(currentPath()).toBe("src/session.ts");
  });

  it("writes no second mark from the form that ends the unit, until the reader goes back to a hunk", async () => {
    const app = await openApp(marked([use.part, util.part]));
    await app.user.keyboard("1");
    await idle();
    await app.user.click(within(endOf(2)).getByRole("button", { name: "End this unit" }));
    fireEvent.scroll(window);
    await app.user.keyboard("112");
    expect(app.marks()).toHaveLength(1);
    expect(panel().getByText("This hunk has a mark. Click the hunk to change it.")).toBeDefined();
    await app.user.click(hunkEl(session));
    await app.user.keyboard("2");
    expect(app.marks()[1]).toEqual({ action: "mark", part: session.part, mark: "gap" });
  });

  it("still takes the first mark of the current hunk from the form that ends the unit", async () => {
    const app = await openApp(marked([use.part, util.part]));
    act(() => screen.getByRole("form", { name: "End this unit" }).focus());
    await app.user.keyboard("1");
    expect(app.marks()).toEqual([{ action: "mark", part: session.part, mark: "explained" }]);
  });

  it("does not take the reader to the end when the reader went elsewhere during the save", async () => {
    const app = await openApp(marked([use.part]), { slow: ["mark"] });
    await app.user.keyboard("1j");
    expect(currentPath()).toBe("src/session.ts");
    await app.next();
    expect(currentPath()).toBe("src/session.ts");
    expect(document.activeElement).toBe(hunkEl(session));
  });
});

describe("one section at a time", () => {
  it("opens only the section that holds the first hunk with no mark", async () => {
    await openApp(marked([use.part, util.part]));
    expect(isOpen(CALLERS)).toBe(false);
    expect(isOpen(LIFETIME)).toBe(true);
    expect(diff("src/use.ts")).toBeNull();
    expect(currentPath()).toBe("src/session.ts");
  });

  it("shows a closed section as one line with its state, for the eye and for a screen reader", async () => {
    await openApp(withStatus(marked([use.part, util.part]), [util.part], "gap"));
    const row = line(CALLERS).closest(".guide-stop");
    expect(row?.querySelector(".section-state")?.textContent).toBe("!");
    const description = document.getElementById(line(CALLERS).getAttribute("aria-describedby") ?? "");
    expect(description?.textContent).toBe("2 hunks from #7, #8, 0 with no mark, 1 gap");
    expect(page().queryByText("They show what the keys are for")).toBeNull();
  });

  it("opens another section by hand and leaves the first one open", async () => {
    const { user } = await openApp(flow);
    await user.click(line(LIFETIME));
    expect([isOpen(CALLERS), isOpen(LIFETIME)]).toEqual([true, true]);
    expect(currentPath()).toBe("src/session.ts");
  });

  it("opens the closed section of a hunk that j, n or the outline goes to", async () => {
    for (const go of ["jj", "n", "outline"]) {
      const app = await openApp(go === "n" ? marked([util.part]) : flow);
      if (go === "outline") {
        const rail = within(screen.getByRole("complementary", { name: "Unit outline" }));
        await app.user.click(rail.getByRole("button", { name: LIFETIME }));
      } else await app.user.keyboard(go);
      expect(currentPath()).toBe("src/session.ts");
      expect(isOpen(LIFETIME)).toBe(true);
      app.unmount();
    }
  });

  it("has no current hunk while every section is closed, marks nothing then, and j, n and k go back to it", async () => {
    const app = await openApp(flow);
    await app.user.keyboard("j");
    await app.user.click(line(CALLERS));
    expect(currentPath()).toBeNull();
    expect(panel().queryByRole("group", { name: /^Marks for/ })).toBeNull();
    expect(panel().getByText("No section is open.")).toBeDefined();
    await app.user.keyboard("1");
    expect(app.marks()).toEqual([]);
    await app.user.keyboard("k");
    expect(currentPath()).toBe("src/util.ts");
    expect(currentIsOpen()).toBe(true);
    for (const key of ["j", "n"]) {
      await app.user.click(line(CALLERS));
      await app.user.keyboard(key);
      expect(currentPath()).toBe("src/util.ts");
      expect(currentIsOpen()).toBe(true);
    }
    await app.user.keyboard("j");
    expect(currentPath()).toBe("src/session.ts");
  });

  it.each([1440, 390])("keeps a failed mark, Undo and the way back while every section is closed, at %i px", async (width) => {
    media(width);
    let full = false;
    const app = await openApp(flow, {
      take: (view, action) => {
        if (action.action !== "mark") return view;
        if (full) throw new Error("Disk is full");
        return withStatus(view, [action.part], "explained");
      },
    });
    await app.user.keyboard("1");
    await idle();
    full = true;
    await app.user.keyboard("1");
    await idle();
    await app.user.click(line(CALLERS));
    expect(currentPath()).toBeNull();
    expect(panel().getByText(/^Mark not saved: .* in util\.ts$/)).toBeDefined();
    expect(panel().getByRole("button", { name: "Undo" })).toBeDefined();
    await app.user.click(panel().getByRole("button", { name: "Go to this hunk" }));
    expect(currentPath()).toBe("src/util.ts");
    expect(currentIsOpen()).toBe(true);
  });

  it("keeps the way to a text that is not saved in the phone dock while every section is closed", async () => {
    media(390);
    const app = await openApp(
      { ...flow, model: MODEL },
      { slow: ["mark"], take: (view, { action }) => (action === "mark" ? flow : view) },
    );
    await app.user.keyboard("1");
    await app.user.keyboard("a");
    await app.user.keyboard("why");
    await app.next();
    await app.user.click(line(CALLERS));
    expect(currentPath()).toBeNull();
    expect(panel().getByText("1 text is not saved")).toBeDefined();
  });

  it.each([
    ["skipped", "–", ", 2 skipped"],
    ["not_applicable", "·", ""],
  ] as const)("does not show a section whose hunks are all %s as explained", async (status, sign, said) => {
    await openApp(withStatus(flow, [use.part, util.part], status));
    expect(line(CALLERS).closest(".guide-stop")?.querySelector(".section-state")?.textContent).toBe(sign);
    const description = document.getElementById(line(CALLERS).getAttribute("aria-describedby") ?? "");
    expect(description?.textContent).toBe(`2 hunks from #7, #8, 0 with no mark${said}`);
  });

  it("moves the current hunk to an open section when its own section closes", async () => {
    const { user } = await openApp(flow);
    await user.click(line(LIFETIME));
    await user.click(line(LIFETIME));
    expect(currentPath()).toBe("src/use.ts");
    expect(currentIsOpen()).toBe(true);
  });

  it("shows the lines of the supporting group on one press, each closed", async () => {
    const { user } = await openApp(guidedView);
    await user.click(page().getByRole("button", { name: /^Supporting changes/ }));
    expect(isOpen("3. Rename in the helper")).toBe(false);
    expect(diff("src/util.ts")).toBeNull();
    await user.click(line("3. Rename in the helper"));
    expect(currentPath()).toBe("src/util.ts");
  });
});

describe("the end of a section", () => {
  it("shows the closed concept, one line and one main button, and says it to a screen reader", async () => {
    const app = await openApp(marked([session.part, use.part]));
    await app.user.keyboard("1");
    await idle();
    const end = within(endOf(1));
    expect(end.getByText("Section 1 of 2 is marked. Your marks are saved.")).toBeDefined();
    expect(end.getAllByRole("button").map((each) => each.textContent)).toEqual(["End this unit"]);
    expect(
      screen.getAllByRole("status").some((each) => each.textContent?.includes("Section 1 of 2 is marked.")),
    ).toBe(true);
    app.unmount();

    const other = await openApp(marked([util.part]));
    await other.user.keyboard("n1");
    await idle();
    const names = within(endOf(2)).getAllByRole("button").map((each) => each.textContent);
    expect(names).toEqual(["Show the answer", "Next: Start at the callers"]);
    expect(within(endOf(2)).getByRole("button", { name: "Show the answer" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("says how many hunks of the section have no mark after a mark", async () => {
    const app = await openApp(flow);
    await app.user.keyboard("2");
    await idle();
    expect(
      screen.getAllByRole("status").some((each) => each.textContent === "Marked: gap. 1 with no mark in section 1."),
    ).toBe(true);
  });

  it("closes the section and opens the next one only on its button", async () => {
    const app = await openApp(marked([use.part]));
    await app.user.keyboard("1");
    await idle();
    expect([isOpen(CALLERS), isOpen(LIFETIME)]).toEqual([true, false]);
    await app.user.keyboard("{Enter} ");
    expect(isOpen(LIFETIME)).toBe(false);
    await app.user.click(within(endOf(1)).getByRole("button", { name: NEXT }));
    expect([isOpen(CALLERS), isOpen(LIFETIME)]).toEqual([false, true]);
    expect(currentPath()).toBe("src/session.ts");
    expect(document.activeElement).toBe(page().getByRole("region", { name: LIFETIME }));
    expect(app.marks()).toHaveLength(1);
  });

  it("goes to the first hunk with no mark when the next section is partly marked", async () => {
    const partly = { ...twoSections, stops: [{ ...lifetime, hunks: [session.part] }, { ...callers, hunks: [use.part, util.part] }] };
    const app = await openApp(withStatus({ ...stackView, guide: partly }, [use.part], "gap"));
    await app.user.keyboard("1");
    await idle();
    await app.user.click(within(endOf(1)).getByRole("button", { name: "Next: Start at the callers" }));
    expect(currentPath()).toBe("src/util.ts");
    expect(document.activeElement).toBe(hunkEl(util));
  });

  it("scrolls to the hunk it goes to, not to the line for a reader who comes back", async () => {
    const twice = [0, 1].map((occurrence) => ({ ...session, threads: [], part: { ...session.part, occurrence } }));
    const layers = stackView.layers.map((layer, index) =>
      index > 0 ? layer : { ...layer, stops: layer.stops.map((stop, at) => (at > 0 ? stop : { ...stop, hunks: twice })) },
    );
    const [first, second] = twice;
    if (!first || !second) throw new Error("two hunks are expected");
    const stops = [
      { ...callers, hunks: [use.part] },
      { ...helper, kind: "core" as const, hunks: [util.part] },
      { ...lifetime, hunks: [first.part, second.part] },
    ];
    const view = { ...stackView, layers, guide: { ...guide, stops, concepts: [] } };
    const app = await openApp(marked([util.part, first.part], view));
    expect(page().getByText(/^You are back at section 1,/)).toBeDefined();
    await app.user.click(line(HELPER));
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    await app.user.click(within(endOf(2)).getByRole("button", { name: NEXT }));
    expect(document.activeElement).toBe(hunkEl(second));
    expect(scrolled.mock.contexts.at(-1)).toBe(hunkEl(second));
  });

  it("ends the last section with the way to the form that ends the unit", async () => {
    const app = await openApp(marked([use.part, util.part]));
    await app.user.keyboard("1");
    await idle();
    expect(document.activeElement).toBe(endOf(2));
    expect(panel().queryByRole("button", { name: "End this unit" })).toBeNull();
    await app.user.keyboard("k");
    expect(panel().getByRole("button", { name: "End this unit" })).toBeDefined();
    await app.user.click(within(endOf(2)).getByRole("button", { name: "End this unit" }));
    expect(document.activeElement).toBe(screen.getByRole("form", { name: "End this unit" }));
    expect(app.server.view.endState).toBeNull();
  });

  it("asks the question of the guide again where the unit ends, and only when there is a guide", async () => {
    const form = () => within(screen.getByRole("form", { name: "End this unit" }));
    const app = await openApp(flow);
    expect(form().getByText(guide.question).closest("[data-model-text]")?.textContent).toContain(MODEL_LABEL);
    app.unmount();
    await openApp(stackView);
    expect(form().queryByText("Can you answer this?")).toBeNull();
  });

  it("leaves only Undo and the way back in the phone dock", async () => {
    media(390);
    const app = await openApp(marked([use.part]));
    await app.user.keyboard("1");
    await idle();
    expect(panel().queryByRole("button", { name: "Take back this mark" })).toBeNull();
    expect(panel().queryByText(/^Skip is only available/)).toBeNull();
    expect(panel().getByRole("button", { name: "Undo" })).toBeDefined();
    await app.user.keyboard("k");
    expect(panel().getByRole("button", { name: "Take back this mark" })).toBeDefined();
  });

  it("shows no end in a unit that has ended or in a section with a hunk to mark", async () => {
    const app = await openApp({ ...marked([use.part, util.part, session.part]), endState: "can_explain" });
    expect(page().queryByText(/Your marks are saved/)).toBeNull();
    app.unmount();
    await openApp(marked([use.part]));
    expect(page().queryByText(/Your marks are saved/)).toBeNull();
  });

  it.each([1440, 390])("goes back to the hunk with Undo, with its section open, at %i px", async (width) => {
    media(width);
    const app = await openApp(marked([use.part]));
    await app.user.keyboard("1");
    await idle();
    await app.user.click(panel().getByRole("button", { name: "Undo" }));
    await idle();
    expect(document.activeElement).toBe(hunkEl(util));
    expect(currentPath()).toBe("src/util.ts");
    expect(page().queryByText(/Your marks are saved/)).toBeNull();
    await app.user.keyboard("1");
    await idle();
    await app.user.click(within(endOf(1)).getByRole("button", { name: NEXT }));
    await app.user.keyboard("u");
    await idle();
    expect(isOpen(CALLERS)).toBe(true);
    expect(currentPath()).toBe("src/util.ts");
    expect(document.activeElement).toBe(hunkEl(util));
  });
});

describe("a guide that changes while the reader works", () => {
  const rewritten: OpenGuide = {
    ...twoSections,
    stops: [
      { ...lifetime, id: "n1" },
      { ...callers, id: "n2", hunks: [util.part, use.part] },
    ],
    concepts: [],
  };

  const refreshed = {
    take: (view: UnitView, action: UnitAction) => {
      if (action.action === "refresh") return { ...view, guide: rewritten };
      return action.action === "mark" ? withStatus(view, [action.part], "explained") : view;
    },
  };

  async function writeAgain(app: Awaited<ReturnType<typeof openApp>>) {
    await app.user.click(page().getByRole("button", { name: "Write it again" }));
    await app.guides[0]!.send({
      type: "done",
      cached: false,
      model: MODEL.model,
      usage: { input: 10, cacheRead: 0, cacheWrite: 0, output: 5 },
      today: { tokens: 1100, limit: 1_000_000 },
    });
    await app.guides[0]!.end();
    await idle();
  }

  it("leaves a reader at the end of a section at the end, where no key marks", async () => {
    const app = await openApp({ ...marked([use.part]), model: MODEL }, refreshed);
    await app.user.keyboard("1");
    await idle();
    await writeAgain(app);
    expect(endOf(2)).toBeDefined();
    expect([isOpen("1. Then the lifetime"), isOpen("2. Start at the callers")]).toEqual([false, true]);
    await app.user.keyboard("2");
    expect(app.marks()).toHaveLength(1);
  });

  it("keeps the hunk of the reader, opens only its section and marks nothing at once", async () => {
    let at = 0;
    const app = await openApp(
      { ...flow, model: MODEL },
      { ...refreshed, now: () => at },
    );
    at = 5000;
    await app.user.keyboard("j");
    vi.spyOn(window, "scrollY", "get").mockReturnValue(800);
    vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    await writeAgain(app);
    expect(currentPath()).toBe("src/util.ts");
    expect([isOpen("1. Then the lifetime"), isOpen("2. Start at the callers")]).toEqual([false, true]);
    await app.user.keyboard("1");
    expect(app.marks()).toEqual([]);
  });
});

describe("the line for a reader who comes back", () => {
  const BACK = "You are back at section 2, Then the lifetime. Section 1 is marked.";

  it("says where the reader is, and goes away at the next mark", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const app = await openApp(marked([use.part, util.part]));
    expect(page().getByText(BACK)).toBeDefined();
    expect(screen.getAllByRole("status").some((each) => each.textContent === BACK)).toBe(true);
    await app.user.keyboard("k");
    expect(page().getByText(BACK)).toBeDefined();
    await app.user.keyboard("j1");
    await idle();
    expect(page().queryByText(/^You are back/)).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("is not there on a first visit, in a unit that has ended or without a guide", async () => {
    for (const view of [
      flow,
      { ...marked([use.part]), endState: "can_explain" as const },
      withStatus(stackView, [session.part], "gap"),
    ]) {
      const app = await openApp(view);
      expect(screen.queryByText(/^You are back/)).toBeNull();
      app.unmount();
    }
  });

  it("names the sections that are marked, not the ones before the reader", async () => {
    await openApp(marked([session.part]));
    expect(page().getByText("You are back at section 1, Start at the callers. Section 2 is marked.")).toBeDefined();
  });

  it("names no marked section when there is none", async () => {
    await openApp(marked([use.part]));
    expect(page().getByText("You are back at section 1, Start at the callers.")).toBeDefined();
  });
});

describe("the reason of a hunk on a phone", () => {
  it("shows once for a file when it is the same", async () => {
    media(390);
    const hunks = [0, 1].map((occurrence) => ({ ...session, threads: [], part: { ...session.part, occurrence } }));
    const layers = stackView.layers.map((layer, index) =>
      index > 0 ? layer : { ...layer, stops: layer.stops.map((stop, at) => (at > 0 ? stop : { ...stop, hunks })) },
    );
    const stops = [{ ...lifetime, hunks: hunks.map(({ part }) => part) }];
    await openApp({ ...stackView, layers, guide: { ...guide, stops, concepts: [] } });
    expect(document.querySelectorAll(".guide .companion-reasons")).toHaveLength(1);
  });
});
