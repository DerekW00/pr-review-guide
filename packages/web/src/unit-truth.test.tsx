import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type CardAction, type HunkView, type PartKey, type UnitAction, type UnitView } from "@prg/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Api } from "./api.js";
import { App } from "./app.js";
import { areaQuestion, compareCard, glanceCard, withCards } from "./cards.fixtures.js";
import { measureRegions, setRect, unhurriedClock } from "./layout.fixtures.js";
import { hunkId } from "./parts.js";
import { stackView, thread, unitView } from "./views.fixtures.js";

function fixtureHunk(path: string): HunkView {
  const found = stackView.layers
    .flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks))
    .find((hunk) => hunk.part.path === path);
  if (!found) throw new Error(`no hunk of ${path}`);
  return found;
}

const sessionHunk = fixtureHunk("src/session.ts");
const utilHunk = fixtureHunk("src/util.ts");
const useHunk = fixtureHunk("src/use.ts");

const WIDE = "none";
const DRAWER = "1179px";
const PHONE = "899px";

function stubWidth(width: string): void {
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    matches: width === PHONE || (width === DRAWER && query.includes(DRAWER)),
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function marked(view: UnitView, parts: readonly PartKey[], status: HunkView["status"]): UnitView {
  const ids = new Set(parts.map(hunkId));
  return {
    ...view,
    layers: view.layers.map((layer) => ({
      ...layer,
      stops: layer.stops.map((stop) => ({
        ...stop,
        hunks: stop.hunks.map((hunk) => (ids.has(hunkId(hunk.part)) ? { ...hunk, status } : hunk)),
      })),
    })),
  };
}

type Settle = { readonly accept: () => void; readonly refuse: (message: string) => void };

async function open(initial: UnitView, { width = WIDE, slow = false } = {}) {
  stubWidth(width);
  let current = initial;
  const actions: UnitAction[] = [];
  const cardActions: CardAction[] = [];
  const waiting: Settle[] = [];
  function apply(action: UnitAction): UnitView {
    if (action.action === "mark") current = marked(current, [action.part], "gap");
    if (action.action === "mark_parts") current = marked(current, action.parts, "gap");
    if (action.action === "close") current = { ...current, endState: action.endState };
    return current;
  }
  const api: Api = {
    queue: () => Promise.reject(new Error("not used")),
    hide: () => Promise.reject(new Error("not used")),
    unit: async () => current,
    act: (_id, action) => {
      actions.push(action);
      if (!slow || (action.action !== "mark" && action.action !== "mark_parts")) return Promise.resolve(apply(action));
      return new Promise<UnitView>((resolve, reject) => {
        waiting.push({ accept: () => resolve(apply(action)), refuse: (message) => reject(new Error(message)) });
      });
    },
    cardAct: async (_id, action) => {
      cardActions.push(action);
      return current;
    },
    time: async () => null,
    readingTime: async () => {},
    recordPage: async () => "",
  };
  window.history.replaceState(null, "", "/#unit=octo%2Fwidgets%237");
  measureRegions();
  render(<App api={api} now={unhurriedClock()} />);
  await screen.findByRole("button", { name: "Show the record page" });
  await idle();
  return {
    actions,
    cardActions,
    marks: () => actions.filter((action) => action.action === "mark" || action.action === "mark_parts"),
    settle: () => {
      const next = waiting.shift();
      if (!next) throw new Error("no mark is waiting");
      return next;
    },
    user: userEvent.setup(),
  };
}

const idle = () =>
  waitFor(() =>
    expect(screen.getByRole("button", { name: "Show the record page" }).getAttribute("aria-disabled")).toBeNull(),
  );
const hunkEl = (hunk: HunkView): HTMLElement => {
  const element = document.getElementById(hunkId(hunk.part));
  if (!element) throw new Error("the hunk is not on the page");
  return element;
};
const regionOf = (hunk: HunkView): HTMLElement => {
  const region = hunkEl(hunk).closest<HTMLElement>(".hunk-wrap");
  if (!region) throw new Error("the hunk has no region");
  return region;
};
const isCurrent = (hunk: HunkView) => hunkEl(hunk).getAttribute("data-current") === "true";
const status = () => document.querySelector('[role="status"][aria-live="polite"]')?.textContent;
const button = (name: string) => screen.getByRole("button", { name });
const companion = () => screen.getByRole("complementary", { name: "Current hunk companion" });
const AREA = "auth: what is this part for?";

describe("a save belongs to its hunk", () => {
  it("does not pull back a reader who moved on, and marks nothing there", async () => {
    const { user, settle, marks } = await open(stackView, { slow: true });
    await user.keyboard("2");
    expect(within(companion()).getByText("Saving…")).toBeDefined();
    await user.keyboard("jj");
    expect(isCurrent(useHunk)).toBe(true);
    expect(within(hunkEl(sessionHunk)).getByText("Saving…")).toBeDefined();
    expect(within(companion()).queryByText("Saving…")).toBeNull();

    await user.keyboard("1");
    await waitFor(() => expect(status()).toBe("Still saving"));
    settle().accept();
    await idle();
    expect(isCurrent(useHunk)).toBe(true);
    expect(document.activeElement).toBe(hunkEl(useHunk));
    expect(marks()).toEqual([{ action: "mark", part: sessionHunk.part, mark: "gap" }]);
    expect(within(companion()).getByText("Marked line 12 in session.ts (gap)")).toBeDefined();
  });

  it("shows a refusal at the hunk it belongs to and the way back", async () => {
    const { user, settle } = await open(stackView, { slow: true });
    await user.keyboard("2");
    await user.keyboard("j");
    settle().refuse("Mark refused");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Mark refused");
    expect(hunkEl(sessionHunk).contains(alert)).toBe(true);
    expect(isCurrent(utilHunk)).toBe(true);
    expect(within(companion()).getByText("Mark not saved: line 12 in session.ts")).toBeDefined();
    await user.click(within(companion()).getByRole("button", { name: "Go to this hunk" }));
    expect(isCurrent(sessionHunk)).toBe(true);
    expect(companion().contains(screen.getByRole("alert"))).toBe(true);
  });

  it("keeps n and ? working while the mark is saved", async () => {
    const { user, settle } = await open(stackView, { slow: true });
    await user.keyboard("2");
    await user.keyboard("j");
    await user.keyboard("n");
    expect(isCurrent(useHunk)).toBe(true);
    await user.keyboard("?");
    expect(screen.getByRole("dialog")).toBeDefined();
    settle().accept();
    await idle();
  });

  it("goes on when the reader stayed", async () => {
    const { user, settle } = await open(stackView, { slow: true });
    await user.keyboard("2");
    settle().accept();
    await idle();
    expect(isCurrent(utilHunk)).toBe(true);
  });

  it("leaves a reader who types where he is", async () => {
    const view = withCards({ area: { ...areaQuestion, part: sessionHunk.part } }, stackView);
    const { user, settle } = await open(view, { slow: true });
    await user.keyboard("2");
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your answer" });
    await user.type(field, "sign in");
    settle().accept();
    await idle();
    await user.keyboard(" and 1 out");
    expect(field.value).toBe("sign in and 1 out");
    expect(document.activeElement).toBe(field);
    expect(isCurrent(sessionHunk)).toBe(true);
  });
});

describe("scrolling", () => {
  it("keeps the field and the hunk of a reader who types, and lets the letters reach the field", async () => {
    const view = withCards({ area: { ...areaQuestion, part: sessionHunk.part } }, stackView);
    const { user, marks } = await open(view);
    await user.click(screen.getAllByRole("button", { name: /^Not placed by a rule/ })[0]!);
    await user.click(hunkEl(sessionHunk));
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your answer" });
    await user.type(field, "part ");
    setRect(regionOf(sessionHunk), -900, -400);
    setRect(regionOf(utilHunk), 60, 600);
    fireEvent.scroll(window);
    await user.keyboard("1");
    expect(field.value).toBe("part 1");
    expect(field.isConnected).toBe(true);
    expect(marks()).toEqual([]);

    field.blur();
    fireEvent.scroll(window);
    expect(isCurrent(utilHunk)).toBe(true);
  });

  it("marks the hunk whose panel fills the window, not the next one", async () => {
    const { user, marks } = await open(stackView);
    setRect(hunkEl(sessionHunk), -900, -700);
    setRect(regionOf(sessionHunk), -900, 2000);
    fireEvent.scroll(window);
    await user.keyboard("2");
    expect(marks()).toEqual([{ action: "mark", part: sessionHunk.part, mark: "gap" }]);
  });
});

describe("a mark that is not taken", () => {
  it("says so where the reader looks, until he moves on", async () => {
    const { user, marks } = await open(stackView);
    vi.stubGlobal("innerHeight", 900);
    setRect(regionOf(sessionHunk), 700, 2000);
    await user.keyboard("1");
    expect(marks()).toEqual([]);
    expect(within(companion()).getByText("Brought hunk into view. Press again to mark.")).toBeDefined();
    await user.keyboard("j");
    expect(within(companion()).queryByText("Brought hunk into view. Press again to mark.")).toBeNull();
  });

  it("says Still saving at the hunk that waits for another one", async () => {
    const { user, settle } = await open(stackView, { slow: true });
    await user.keyboard("1");
    await user.keyboard("j1");
    expect(within(companion()).getByText("Still saving")).toBeDefined();
    settle().accept();
    await idle();
    expect(within(companion()).queryByText("Still saving")).toBeNull();
  });
});

describe("the last mark", () => {
  const twoInFile: UnitView = {
    ...unitView,
    layers: unitView.layers.map((layer) => ({
      ...layer,
      stops: layer.stops.map((stop) => ({
        ...stop,
        hunks: [0, 1].map((occurrence) => ({
          ...stop.hunks[0]!,
          part: { ...stop.hunks[0]!.part, occurrence },
          status: "open" as const,
        })),
      })),
    })),
  };

  it("names the file and the number after a file mark and goes back to the first of its hunks", async () => {
    const { user } = await open(twoInFile);
    await user.click(button("Mark whole file"));
    await user.click(within(screen.getByRole("group", { name: "src/session.ts, whole file" })).getByRole("button", { name: "I have a gap" }));
    await idle();
    expect(screen.getByText("Marked 2 hunks in session.ts")).toBeDefined();
    await user.click(button("Go back"));
    expect(isCurrent(twoInFile.layers[0]!.stops[0]!.hunks[0]!)).toBe(true);
  });
});

describe("skip with typed text", () => {
  it.each([
    ["the tool's question", withCards({ area: areaQuestion }), "Your answer", "skip_area"],
    ["a card's question", withCards({ open: compareCard }), compareCard.question, "skip_card"],
  ] as const)("asks once for %s and clears the draft after the skip", async (_name, view, label, action) => {
    const { user, cardActions } = await open(view);
    const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: label });
    await user.type(field(), "half an answer");
    await user.click(button("Skip the question"));
    expect(screen.getByText("Skip and discard your text?")).toBeDefined();
    expect(cardActions).toEqual([]);

    await user.click(button("Keep my text"));
    expect(field().value).toBe("half an answer");
    expect(document.activeElement).toBe(button("Skip the question"));

    await user.click(button("Skip the question"));
    await user.click(button("Skip and discard"));
    await waitFor(() => expect(cardActions.map((each) => each.action)).toEqual([action]));
    await waitFor(() => expect(field().value).toBe(""));
  });
});

describe("after the unit is ended", () => {
  it("puts the focus on the end state, with the link to the queue beside it", async () => {
    const { user } = await open(unitView);
    await user.click(screen.getByRole("radio", { name: "I can explain this" }));
    await user.click(button("End the unit"));
    await waitFor(() => expect(document.activeElement?.textContent).toContain("Ended as: I can explain this"));
    const banner = document.activeElement;
    if (!(banner instanceof HTMLElement)) throw new Error("the banner has the focus");
    expect(within(banner).getByRole("link", { name: "Back to queue" })).toBeDefined();
  });
});

describe("opening a partly marked unit", () => {
  const scrolled = () => {
    const ids: string[] = [];
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
      ids.push(this.id);
    });
    return ids;
  };

  it("scrolls once to the first hunk with no mark", async () => {
    const ids = scrolled();
    await open(marked(stackView, [sessionHunk.part], "explained"));
    expect(ids).toEqual([hunkId(utilHunk.part)]);
  });

  it("stays at the top when that is the first hunk", async () => {
    const ids = scrolled();
    await open(stackView);
    expect(ids).toEqual([]);
  });
});

describe("the drawer", () => {
  it("takes the focus, keeps Tab inside, switches the keys off and gives the focus back", async () => {
    const { user, marks } = await open(stackView, { width: DRAWER });
    const toggle = button("Outline");
    await user.click(toggle);
    const drawer = screen.getByRole("complementary", { name: "Unit outline" });
    expect(drawer.contains(document.activeElement)).toBe(true);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(within(drawer).getByRole("link", { name: "Record page" }));
    await user.tab();
    expect(document.activeElement).toBe(within(drawer).getByRole("button", { name: "Close" }));
    await user.keyboard("1j");
    expect(marks()).toEqual([]);
    expect(isCurrent(sessionHunk)).toBe(true);
    await user.click(within(drawer).getByRole("button", { name: "Close" }));
    expect(document.activeElement).toBe(toggle);

    await user.click(toggle);
    await user.click(within(drawer).getAllByRole("button", { name: /L12/ })[1]!);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(hunkEl(utilHunk));
  });

  it("is not needed for the counts and the way to the next hunk with no mark", async () => {
    const { user } = await open(marked(stackView, [useHunk.part], "gap"), { width: DRAWER });
    expect(within(companion()).getByText("Hunk 1 of 3")).toBeDefined();
    await user.click(within(companion()).getByRole("link", { name: "Next unmarked" }));
    expect(isCurrent(utilHunk)).toBe(true);
  });
});

describe("below 900 px", () => {
  it("puts reason, threads, the tool's question and the closed card under their own hunk", async () => {
    const [bottom, top] = stackView.layers;
    const view = withCards(
      {
        area: { ...areaQuestion, part: sessionHunk.part },
        open: { ...glanceCard, part: sessionHunk.part },
      },
      {
        ...stackView,
        layers: [
          {
            ...bottom!,
            stops: bottom!.stops.map((stop) => ({
              ...stop,
              hunks: stop.hunks.map((hunk) => ({ ...hunk, threads: [thread(hunk.part.path, "octo", "why 30?")] })),
            })),
          },
          top!,
        ],
      },
    );
    const { user } = await open(view, { width: PHONE });
    expect(screen.queryByRole("complementary", { name: "Current hunk companion" })).toBeNull();
    const region = within(regionOf(sessionHunk));
    expect(region.getByText("Reason")).toBeDefined();
    expect(region.getByText("why 30?")).toBeDefined();
    expect(region.getByRole("region", { name: AREA })).toBeDefined();
    expect(region.getByRole("region", { name: glanceCard.title })).toBeDefined();
    await user.keyboard("j");
    expect(region.getByRole("region", { name: AREA })).toBeDefined();
  });
});

describe("a radio button with the focus", () => {
  it("leaves the page keys on, also the list of keys", async () => {
    const { user, marks } = await open(stackView);
    screen.getByRole("radio", { name: "I can explain this" }).focus();
    await user.keyboard("?");
    expect(screen.getByRole("dialog")).toBeDefined();
    await user.keyboard("{Escape}");
    screen.getByRole("radio", { name: "I can explain this" }).focus();
    await user.keyboard("2");
    await idle();
    expect(marks()).toEqual([{ action: "mark", part: sessionHunk.part, mark: "gap" }]);
  });
});
