import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  END_STATE_LABELS,
  isOpen,
  type CardAction,
  type ContentHash,
  type GuideView,
  type HunkView,
  type PartStatus,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Api } from "./api.js";
import { App } from "./app.js";
import { areaQuestion, cardText, compareCard, glanceCard, linkView, withCards } from "./cards.fixtures.js";
import { DraftsProvider } from "./drafts.js";
import { hunkId } from "./parts.js";
import { measureRegions, setRect, unhurriedClock } from "./layout.fixtures.js";
import { UnitScreen } from "./unit-screen.js";
import { stackView, unitView } from "./views.fixtures.js";

const ID = "octo/widgets#7";

const [sessionHunk, utilHunk, useHunk] = stackView.layers.flatMap((layer) =>
  layer.stops.flatMap((stop) => stop.hunks),
) as [HunkView, HunkView, HunkView];

function withMark(view: UnitView, action: Extract<UnitAction, { action: "mark" }>): UnitView {
  const status: PartStatus = action.mark === "skip" ? "skipped" : action.mark;
  const layers = view.layers.map((layer) => ({
    ...layer,
    stops: layer.stops.map((stop) => ({
      ...stop,
      hunks: stop.hunks.map((hunk) => (hunkId(hunk.part) === hunkId(action.part) ? { ...hunk, status } : hunk)),
    })),
  }));
  const openHunks = layers
    .flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks))
    .filter((hunk) => isOpen(hunk.status)).length;
  return { ...view, layers, openHunks };
}

function stubMedia(matchesFor: (query: string) => boolean) {
  const original = window.matchMedia;
  const listeners = new Map<string, Set<(event: MediaQueryListEvent) => void>>();
  window.matchMedia = (query: string): MediaQueryList => {
    const set = listeners.get(query) ?? new Set<(event: MediaQueryListEvent) => void>();
    listeners.set(query, set);
    return {
      matches: matchesFor(query),
      media: query,
      onchange: null,
      addEventListener(_type: string, cb: EventListenerOrEventListenerObject) {
        if (typeof cb === "function") set.add(cb);
      },
      removeEventListener(_type: string, cb: EventListenerOrEventListenerObject) {
        if (typeof cb === "function") set.delete(cb);
      },
      addListener() {},
      removeListener() {},
      dispatchEvent() {
        return false;
      },
    };
  };
  return () => {
    window.matchMedia = original;
  };
}

const cleanups: (() => void)[] = [];

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
  vi.restoreAllMocks();
});

async function open(
  initial: UnitView,
  handlers: {
    unit?: () => Promise<UnitView>;
    act?: (action: UnitAction, current: UnitView) => Promise<UnitView>;
    cardAct?: (action: CardAction, current: UnitView) => Promise<UnitView>;
    recordPage?: () => Promise<string>;
  } = {},
) {
  let current = initial;
  const unitActions: UnitAction[] = [];
  const cardActions: CardAction[] = [];
  const api: Api = {
    queue: () => Promise.reject(new Error("not used")),
    hide: () => Promise.reject(new Error("not used")),
    unit: async () => (handlers.unit ? handlers.unit() : current),
    act: async (_id, action) => {
      unitActions.push(action);
      if (handlers.act) {
        current = await handlers.act(action, current);
      } else if (action.action === "mark") {
        current = withMark(current, action);
      } else if (action.action === "override") {
        current = { ...current, depth: action.depth, override: { depth: action.depth, reason: action.reason } };
      } else if (action.action === "close") {
        current = { ...current, endState: action.endState };
      }
      return current;
    },
    cardAct: async (_id, action) => {
      cardActions.push(action);
      if (handlers.cardAct) {
        current = await handlers.cardAct(action, current);
      }
      return current;
    },
    time: async () => null,
    readingTime: async () => {},
    recordPage: async () => (handlers.recordPage ? handlers.recordPage() : "record text"),
  };
  measureRegions();
  render(
    <DraftsProvider>
      <UnitScreen id={ID} api={api} now={unhurriedClock()} />
    </DraftsProvider>,
  );
  await screen.findByRole("button", { name: "Show the record page" });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Show the record page" }).getAttribute("aria-disabled")).toBeNull(),
  );
  return { unitActions, cardActions, user: userEvent.setup() };
}

const idle = () =>
  waitFor(() =>
    expect(screen.getByRole("button", { name: "Show the record page" }).getAttribute("aria-disabled")).toBeNull(),
  );

describe("read, mark, advance and off-screen rules", () => {
  it("never visits gap or skipped hunks again on n or auto-advance, and omits zero parts in counts", async () => {
    const { user } = await open(stackView);
    await user.keyboard("2");
    await idle();
    expect(screen.getByText("2 with no mark, 1 gap")).toBeDefined();
    expect(document.getElementById(hunkId(utilHunk.part))?.getAttribute("data-current")).toBe("true");

    await user.keyboard("3");
    await idle();
    expect(screen.getByText("1 with no mark, 1 gap, 1 skipped")).toBeDefined();
    expect(document.getElementById(hunkId(useHunk.part))?.getAttribute("data-current")).toBe("true");

    await user.keyboard("n");
    expect(document.getElementById(hunkId(useHunk.part))?.getAttribute("data-current")).toBe("true");

    await user.keyboard("1");
    await idle();
    expect(screen.getByText("1 gap, 1 skipped")).toBeDefined();
    expect(screen.queryByRole("link", { name: "Next unmarked" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("form", { name: "End this unit" }));
  });

  it("makes the hunk on the reading line current when the current one has a few pixels left under the top bar", async () => {
    const { user } = await open(stackView);
    const [restBtn] = screen.getAllByRole("button", { name: "Not placed by a rule (1 hunk, 1 with no mark)" });
    await user.click(restBtn!);
    await user.click(document.getElementById(hunkId(sessionHunk.part))!);
    expect(document.getElementById(hunkId(sessionHunk.part))?.getAttribute("data-current")).toBe("true");

    const sessionEl = document.getElementById(hunkId(sessionHunk.part))!;
    const utilEl = document.getElementById(hunkId(utilHunk.part))!;
    setRect(sessionEl.closest(".hunk-wrap")!, -400, 3);
    setRect(utilEl.closest(".hunk-wrap")!, 60, 260);
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });

    fireEvent.scroll(window);

    expect(utilEl.getAttribute("data-current")).toBe("true");
    expect(sessionEl.getAttribute("data-current")).toBeNull();
  });

  it("brings an off-screen hunk into view instead of marking when 1 to 4 is pressed", async () => {
    const { unitActions, user } = await open(stackView);
    const sessionEl = document.getElementById(hunkId(sessionHunk.part))!;
    const scrollSpy = vi.spyOn(sessionEl, "scrollIntoView");
    setRect(sessionEl.closest(".hunk-wrap")!, -350, 3);
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });

    const beforeMarks = unitActions.filter((a) => a.action === "mark").length;
    await user.keyboard("1");
    expect(unitActions.filter((a) => a.action === "mark")).toHaveLength(beforeMarks);
    expect(scrollSpy).toHaveBeenCalledWith({ block: "start" });
    expect(document.activeElement).toBe(sessionEl);
  });

  it("offers Go back to the last hunk below the marks without using Undo, unfolds it, and allows re-marking", async () => {
    const { unitActions, user } = await open(stackView);
    await user.keyboard("1");
    await idle();

    expect(document.body.textContent).not.toMatch(/\bUndo\b/);
    const goBack = screen.getByRole("button", { name: "Go back to the last hunk" });
    const markGroup = screen.getByRole("group", { name: /^Marks for / });
    expect(markGroup.compareDocumentPosition(goBack) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);

    await user.click(goBack);
    const sessionEl = document.getElementById(hunkId(sessionHunk.part))!;
    expect(sessionEl.getAttribute("data-current")).toBe("true");
    expect(document.activeElement).toBe(sessionEl);
    expect(screen.getByLabelText("Diff of src/session.ts")).toBeDefined();

    await user.click(screen.getByRole("button", { name: "I have a gap" }));
    await idle();
    expect(unitActions.filter((a) => a.action === "mark").at(-1)).toEqual({
      action: "mark",
      part: sessionHunk.part,
      mark: "gap",
    });
  });

  it("makes skip unavailable with a reason on a hunk that already has another mark", async () => {
    const marked = withMark(unitView, { action: "mark", part: unitView.layers[0]!.stops[0]!.hunks[0]!.part, mark: "explained" });
    const { unitActions, user } = await open(marked);
    const skipBtn = screen.getByRole("button", { name: "skip" });
    expect(skipBtn.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Skip is only available before a hunk is marked.")).toBeDefined();
    expect(skipBtn.getAttribute("aria-describedby")).toBeTruthy();

    const before = unitActions.length;
    await user.click(skipBtn);
    await user.keyboard("3");
    expect(unitActions).toHaveLength(before);
  });

  it("announces mark results in an always-present role=status live region", async () => {
    const { user } = await open(stackView);
    const status = document.querySelector('[role="status"][aria-live="polite"]');
    expect(status).not.toBeNull();
    await user.keyboard("2");
    await idle();
    expect(status?.textContent).toBe("Marked: gap. 2 with no mark.");
  });
});

describe("three columns, rail, companion and wide opened card", () => {
  it("shows stops, folder once, file names, line ranges and cues in the rail and jumps when clicked", async () => {
    const view = withCards(
      {
        open: { ...glanceCard, part: sessionHunk.part },
        area: { ...areaQuestion, part: sessionHunk.part },
      },
      stackView,
    );
    const { user } = await open(view);
    const rail = within(screen.getByRole("complementary", { name: "Unit outline" }));
    expect(rail.getByText("auth")).toBeDefined();
    expect(rail.getAllByText("src").length).toBeGreaterThanOrEqual(1);
    expect(rail.getByText("session.ts")).toBeDefined();
    expect(rail.getAllByText("L12")).toHaveLength(3);
    expect(rail.getByText("question, card, thread")).toBeDefined();

    await user.click(rail.getAllByRole("button", { name: /L12/ })[1]!);
    expect(document.getElementById(hunkId(utilHunk.part))?.getAttribute("data-current")).toBe("true");
    expect(document.activeElement).toBe(document.getElementById(hunkId(utilHunk.part)));
  });

  it("shows a shared long folder once shortened from the left in the rail and file name only in companion head", async () => {
    const deepDir = "packages/better-auth/src/plugins/jwt";
    const longPath =
      "internal-packages/database/prisma/migrations/20260812140000_add_personal_access_token_user_id_index/migration.sql";
    const [layer] = unitView.layers;
    const [stop] = layer!.stops;
    const [base] = stop!.hunks;
    const hunks: HunkView[] = [
      { ...base!, part: { ...base!.part, path: `${deepDir}/adapter.ts`, contentHash: sessionHunk.part.contentHash } },
      { ...base!, part: { ...base!.part, path: `${deepDir}/sign.ts`, contentHash: utilHunk.part.contentHash } },
      { ...base!, part: { ...base!.part, path: longPath, contentHash: useHunk.part.contentHash } },
    ];
    const { user } = await open({
      ...unitView,
      openHunks: 3,
      layers: [{ ...layer!, stops: [{ ...stop!, hunks }] }],
    });
    const rail = within(screen.getByRole("complementary", { name: "Unit outline" }));
    const shortDirs = rail.getAllByText("…/src/plugins/jwt");
    expect(shortDirs).toHaveLength(1);
    expect(shortDirs[0]?.getAttribute("title")).toBe(deepDir);
    expect(shortDirs[0]?.getAttribute("aria-label")).toBe(deepDir);
    expect(rail.getByText("adapter.ts")).toBeDefined();
    expect(rail.getByText("sign.ts")).toBeDefined();
    for (const hunkBtn of rail.getAllByRole("button", { name: /L1/ })) {
      expect(hunkBtn.textContent).not.toContain(deepDir);
      expect(hunkBtn.textContent).not.toContain("adapter.ts");
    }

    await user.click(rail.getAllByRole("button", { name: /L1/ })[2]!);
    const companion = screen.getByRole("complementary", { name: "Current hunk companion" });
    const fileHead = companion.querySelector(".companion-file");
    expect(fileHead?.textContent).toBe("migration.sql");
    expect(fileHead?.getAttribute("title")).toBe(longPath);
    expect(fileHead?.getAttribute("aria-label")).toBe(longPath);
  });

  it("names all PRs of a stack in the unit header", async () => {
    await open(stackView);
    const stackList = within(screen.getByRole("list", { name: "Pull requests in this stack" }));
    expect(stackList.getByText(/#7/)).toBeDefined();
    expect(stackList.getByText(/#8/)).toBeDefined();
    expect(within(document.querySelector<HTMLElement>(".code-pane")!).getAllByText("Rotate session keys")).toHaveLength(1);
  });

  it("opens the card as a wide two-column panel (60/40) under its hunk with Sources on the right and no nested card-text", async () => {
    const view = withCards({ open: { ...glanceCard, draft: true, full: cardText } });
    await open(view);
    const spread = document.querySelector(".teaching-spread");
    expect(spread).not.toBeNull();
    const left = spread?.querySelector(".card-col--left");
    const right = spread?.querySelector(".card-col--right");
    expect(left?.classList.contains("card-text")).toBe(false);
    expect(right?.classList.contains("card-text")).toBe(false);
    expect(left?.textContent).toContain("Problem and solution");
    expect(left?.textContent).toContain("Does not apply when");
    expect(left?.textContent).toContain("Check in this diff");
    expect(right?.textContent).toContain("Question to apply");
    expect(right?.textContent).toContain("Points");
    expect(right?.textContent).toContain(glanceCard.cause);
    expect(right?.textContent).toContain("Draft: not yet read and approved by you");
    expect(right?.textContent).toContain("Sources");

    const companion = within(screen.getByRole("complementary", { name: "Current hunk companion" }));
    expect(companion.getByRole("button", { name: "I can explain this" })).toBeDefined();
    expect(companion.getByText("Card open below the hunk.")).toBeDefined();
  });

  it("shows meetings 2 and 3 recall panel wide under the hunk and keeps marks plus location note in the companion", async () => {
    await open(withCards({ open: compareCard }));
    const codePane = document.querySelector(".code-pane");
    const companionEl = screen.getByRole("complementary", { name: "Current hunk companion" });
    const panel = screen.getByRole("region", { name: compareCard.title });
    expect(codePane?.contains(panel)).toBe(true);
    expect(companionEl.contains(panel)).toBe(false);
    expect(within(companionEl).getByRole("button", { name: "I can explain this" })).toBeDefined();
    expect(within(companionEl).getByText("Card below the hunk.")).toBeDefined();
    expect(panel.textContent).not.toContain(compareCard.glance);

    const text = panel.textContent ?? "";
    const positions = [
      compareCard.question,
      "Save the answer",
      "Skip the question",
      "If you open the card before you answer, this meeting does not count.",
      "Open the card",
    ].map((snippet) => text.indexOf(snippet));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));

    const openBtn = within(panel).getByRole("button", { name: "Open the card" });
    expect(openBtn.className).toContain("btn-quiet");
  });

  it("moves focus to the heading or result when a control disappears", async () => {
    const view = withCards({ open: glanceCard, area: areaQuestion });
    const { user } = await open(view, {
      cardAct: async (action, current) => {
        if (action.action === "open_card" && current.cards?.open) {
          return { ...current, cards: { ...current.cards, open: { ...current.cards.open, full: cardText } } };
        }
        if (action.action === "skip_area" && current.cards?.area) {
          return { ...current, cards: { ...current.cards, area: { ...current.cards.area, state: "skipped" } } };
        }
        return current;
      },
    });

    await user.click(screen.getByRole("button", { name: "Skip the question" }));
    await idle();
    expect(document.activeElement?.textContent).toBe("Skip recorded.");

    await user.click(screen.getByRole("button", { name: "Open the card" }));
    await idle();
    expect(document.activeElement?.textContent).toBe(glanceCard.title);

    await user.click(screen.getByRole("button", { name: "Close the card" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open the card" }));
  });

  it("opens a card link and moves focus to its heading", async () => {
    const view = withCards({ links: [linkView] });
    const { user } = await open(view, {
      cardAct: async (action, current) => {
        if (action.action === "open_card" && current.cards) {
          return { ...current, cards: { ...current.cards, links: [{ ...linkView, full: cardText }] } };
        }
        return current;
      },
    });
    await user.click(screen.getByRole("button", { name: "Other cards that match (1)" }));
    await user.click(screen.getByRole("button", { name: "Open the card" }));
    await idle();
    expect(document.activeElement?.textContent).toBe(linkView.title);
  });
});

describe("one counter, for the current section", () => {
  const stopOf = (id: string, title: string, hunks: readonly HunkView[]) => ({
    id,
    kind: "core" as const,
    title,
    reason: `Reason of ${title}`,
    look: `Question of ${title}`,
    cite: { pr: 7, path: "src/session.ts", side: "new" as const, line: 12, text: "+const ttl = 30;" },
    hunks: hunks.map(({ part }) => part),
  });
  const guided: UnitView = {
    ...stackView,
    guide: {
      state: "open",
      summary: null,
      concepts: [],
      stops: [stopOf("g1", "Both ends", [sessionHunk, useHunk]), stopOf("g2", "Helper", [utilHunk])],
      context: [],
      question: "Check ttl?",
      raised: null,
    },
  };
  const companion = () => within(screen.getByRole("complementary", { name: "Current hunk companion" }));
  const rail = () => within(screen.getByRole("complementary", { name: "Unit outline" }));

  it("counts the hunks of the current section, and lists the files of that section only", async () => {
    const { user } = await open(guided);
    expect(companion().getByText("Section 1 of 2 · hunk 1 of 2")).toBeDefined();
    expect(companion().getByText("Question of Both ends")).toBeDefined();
    expect(companion().getByText("Find out")).toBeDefined();
    expect(companion().queryByText("Reason of Both ends")).toBeNull();
    expect(rail().getByText("session.ts")).toBeDefined();
    expect(rail().queryByText("util.ts")).toBeNull();
    expect(rail().queryByText(/with no mark/)).toBeNull();

    await user.keyboard("j");
    expect(companion().getByText("Section 1 of 2 · hunk 2 of 2")).toBeDefined();
    await user.keyboard("j");
    expect(companion().getByText("Section 2 of 2 · hunk 1 of 1")).toBeDefined();
    expect(rail().getByText("util.ts")).toBeDefined();
    expect(rail().queryByText("session.ts")).toBeNull();
    expect(rail().getByRole("button", { name: "1. Both ends" })).toBeDefined();
  });

  it("counts the hunks of the unit when there is no guide, with no progress bar", async () => {
    const { user } = await open(stackView);
    expect(companion().getByText("Hunk 1 of 3")).toBeDefined();
    expect(companion().queryByText(/with no mark/)).toBeNull();
    expect(rail().getByText("3 with no mark")).toBeDefined();
    expect(document.querySelector(".rail-track")).toBeNull();
    await user.keyboard("j");
    expect(companion().getByText("Hunk 2 of 3")).toBeDefined();
  });
});

describe("responsive widths: 1024 px drawer and 390 px bottom dock", () => {
  it("shows Outline drawer toggle at 1024 px and closes drawer on Escape", async () => {
    cleanups.push(stubMedia((q) => q.includes("1179px")));
    const { user } = await open(stackView);
    const toggle = screen.getByRole("button", { name: "Outline" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await user.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("complementary", { name: "Unit outline" }).className).toContain("is-open");

    await user.keyboard("{Escape}");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle);
  });

  it("moves marks, place and counts to the compact bottom dock below 900 px and toggles Wrap lines via topbar", async () => {
    cleanups.push(stubMedia((q) => q.includes("1179px") || q.includes("899px")));
    window.history.replaceState(null, "", "/#unit=octo%2Fwidgets%237");
    const api: Api = {
      queue: () => Promise.reject(new Error("not used")),
      hide: () => Promise.reject(new Error("not used")),
      unit: async () => stackView,
      act: async () => stackView,
      cardAct: async () => stackView,
      time: async () => null,
      readingTime: async () => {},
      recordPage: async () => "",
    };
    const user = userEvent.setup();
    render(<App api={api} />);
    await screen.findByRole("button", { name: "Show the record page" });

    const dock = screen.getByRole("region", { name: "Current hunk actions" });
    expect(within(dock).getByText("Hunk 1 of 3")).toBeDefined();
    expect(within(dock).getByText("session.ts · L12")).toBeDefined();
    expect(within(dock).getByRole("button", { name: "I can explain this" })).toBeDefined();
    expect(screen.getAllByRole("button", { name: "I can explain this" })).toHaveLength(1);
    expect(dock.querySelector(".dock-after-marks")).toBeNull();

    const wrapSwitch = screen.getByRole("switch", { name: "Wrap lines" });
    expect(wrapSwitch.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByLabelText("Diff of src/session.ts").className).toContain("diff-wrap");
    await user.click(wrapSwitch);
    expect(wrapSwitch.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByLabelText("Diff of src/session.ts").className).not.toContain("diff-wrap");
  });
});

describe("remaining must.md behaviours", () => {
  it("resumes at the first hunk with no mark and opens its stop", async () => {
    const markedFirst = withMark(stackView, { action: "mark", part: sessionHunk.part, mark: "explained" });
    await open(markedFirst);
    expect(document.getElementById(hunkId(utilHunk.part))?.getAttribute("data-current")).toBe("true");
    expect(screen.getByLabelText("Diff of src/util.ts")).toBeDefined();
  });

  it("shows ended banner at top with queue link and hides controls behind Change this record", async () => {
    const { user } = await open({ ...stackView, endState: "open_gaps" });
    expect(screen.getByText(`Ended as: ${END_STATE_LABELS.open_gaps}`)).toBeDefined();
    expect(screen.getByRole("link", { name: "Back to queue" }).getAttribute("href")).toBe("#");
    expect(screen.queryByRole("form", { name: "End this unit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "I can explain this" })).toBeNull();

    const changeBtn = screen.getByRole("button", { name: "Change this record" });
    await user.click(changeBtn);
    expect(screen.getByRole("form", { name: "End this unit" })).toBeDefined();
    expect(screen.getByRole("button", { name: "I can explain this" })).toBeDefined();
  });

  it("names a stopped server on failed load and retries with Try again", async () => {
    let attempts = 0;
    const api: Api = {
      queue: () => Promise.reject(new Error("not used")),
      hide: () => Promise.reject(new Error("not used")),
      unit: async () => {
        attempts++;
        if (attempts === 1) throw new TypeError("Failed to fetch");
        return unitView;
      },
      act: async () => unitView,
      cardAct: async () => unitView,
      time: async () => null,
      readingTime: async () => {},
      recordPage: async () => "",
    };
    const user = userEvent.setup();
    render(
    <DraftsProvider>
      <UnitScreen id={ID} api={api} />
    </DraftsProvider>,
  );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "The prg server does not answer. Start it again with prg open.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("form", { name: "End this unit" })).toBeDefined();
  });

  it("keeps Change the depth closed until opened by its button or rail link, keeps reason readOnly while saving, and confirms", async () => {
    let finish: ((v: UnitView) => void) | null = null;
    const { user } = await open(unitView, {
      act: (action, current) =>
        action.action === "override"
          ? new Promise<UnitView>((resolve) => {
              finish = resolve;
            })
          : Promise.resolve(current),
    });
    expect(screen.queryByRole("form", { name: "Change the depth" })).toBeNull();

    const rail = within(screen.getByRole("complementary", { name: "Unit outline" }));
    await user.click(rail.getByRole("link", { name: "Change the depth" }));
    const openedForm = screen.getByRole("form", { name: "Change the depth" });
    expect(document.activeElement).toBe(openedForm);
    await user.click(within(openedForm).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("form", { name: "Change the depth" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Change the depth" }));
    const form = within(screen.getByRole("form", { name: "Change the depth" }));
    expect(form.getByText("Now: Deep")).toBeDefined();
    await user.click(form.getByRole("radio", { name: "Skim" }));
    const input = form.getByRole<HTMLInputElement>("textbox", { name: "Reason" });
    await user.type(input, "rename only");
    await user.click(form.getByRole("button", { name: "Change the depth" }));
    expect(input.readOnly).toBe(true);
    expect(form.getByText("Saving…")).toBeDefined();

    finish!({ ...unitView, depth: "Skim", override: { depth: "Skim", reason: "rename only" } });
    expect(await form.findByText("Depth changed to Skim.")).toBeDefined();
    expect(form.getByText("Now: Skim")).toBeDefined();
  });

  it("shows unexplained count and First unexplained hunk button in End form, and dismissible refusal beside End the unit", async () => {
    const { user } = await open(stackView, {
      act: async (action, current) => {
        if (action.action === "close") throw new Error("Cannot close yet");
        return current;
      },
    });
    const form = within(screen.getByRole("form", { name: "End this unit" }));
    expect(form.getByText(/3 hunks not explained yet/)).toBeDefined();
    await user.click(form.getByRole("button", { name: "First unexplained hunk" }));
    expect(document.activeElement).toBe(document.getElementById(hunkId(sessionHunk.part)));

    await user.click(form.getByRole("radio", { name: END_STATE_LABELS.can_explain }));
    await user.click(form.getByRole("button", { name: "End the unit" }));
    expect((await form.findByRole("alert")).textContent).toBe("Cannot close yet");
    await user.click(form.getByRole("button", { name: "Dismiss" }));
    expect(form.queryByRole("alert")).toBeNull();
  });

  it("never lets a slow stop-shown request block buttons or overwrite a newer mark", async () => {
    let resolveShown: ((v: UnitView) => void) | null = null;
    const { user } = await open(stackView, {
      act: (action, current) => {
        if (action.action === "shown" && action.stopId === "not-placed") {
          return new Promise<UnitView>((resolve) => {
            resolveShown = resolve;
          });
        }
        if (action.action === "mark") return Promise.resolve(withMark(current, action));
        return Promise.resolve(current);
      },
    });
    const [restBtn] = screen.getAllByRole("button", { name: "Not placed by a rule (1 hunk, 1 with no mark)" });
    await user.click(restBtn!);
    expect(screen.getByRole("button", { name: "I can explain this" }).getAttribute("aria-disabled")).toBeNull();

    await user.click(screen.getByRole("button", { name: "I have a gap" }));
    await idle();
    expect(screen.getByText("2 with no mark, 1 gap")).toBeDefined();

    resolveShown!(stackView);
    await waitFor(() => expect(screen.getByText("2 with no mark, 1 gap")).toBeDefined());
  });

  it("counts the whole unit only in End this unit in model order, even when the guide omits hunks", async () => {
    const partialGuide: GuideView = {
      state: "open",
      summary: null,
      concepts: [],
      stops: [
        {
          id: "g1",
          kind: "core",
          look: null,
          title: "Only one",
          reason: "Focus here",
          cite: { pr: 7, path: "src/session.ts", side: "new", line: 12, text: "+const ttl = 30;" },
          hunks: [sessionHunk.part],
        },
      ],
      context: [],
      question: "Check ttl?",
      raised: null,
    };
    const { user } = await open({ ...stackView, guide: partialGuide });
    await user.click(screen.getByRole("radio", { name: "Order from the model" }));
    expect(screen.queryByText("3 with no mark")).toBeNull();
    const end = within(screen.getByRole("form", { name: "End this unit" }));
    expect(end.getByText(/3 hunks not explained yet/)).toBeDefined();
  });

  it("warns on beforeunload while a draft has text and stops warning once saved", async () => {
    const { user } = await open(withCards({ area: areaQuestion }));
    await user.type(screen.getByRole("textbox", { name: "Your answer" }), "draft words");
    const dirtyEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirtyEvent);
    expect(dirtyEvent.defaultPrevented).toBe(true);

    await user.click(screen.getByRole("button", { name: "Save the answer" }));
    await idle();
    const cleanEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanEvent);
    expect(cleanEvent.defaultPrevented).toBe(false);
  });

  it("renders replies visibly separate from the root thread comment and breaks paths after slashes", async () => {
    const [layer] = unitView.layers;
    const [stop] = layer!.stops;
    const [first] = stop!.hunks;
    const withReply: UnitView = {
      ...unitView,
      layers: [
        {
          ...layer!,
          stops: [
            {
              ...stop!,
              hunks: [
                {
                  ...first!,
                  part: { ...first!.part, path: "packages/auth/src/session.ts" },
                  threads: [
                    {
                      path: "packages/auth/src/session.ts",
                      line: 1,
                      side: "new",
                      outdated: false,
                      comments: [
                        { author: "mona", body: "First comment", createdAt: "2026-12-21T10:00:00Z" },
                        { author: "hubot", body: "Second reply", createdAt: "2026-12-21T10:05:00Z" },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    await open(withReply);
    expect(document.querySelectorAll(".thread-reply")).toHaveLength(1);
    const fileHeading = screen.getByRole("heading", { level: 4, name: "packages/auth/src/session.ts" });
    expect(fileHeading.querySelectorAll("wbr").length).toBeGreaterThanOrEqual(3);
  });

  it("handles a 20-hunk stack cleanly and enforces CSS invariants in unit.css", async () => {
    const [layer] = unitView.layers;
    const [stop] = layer!.stops;
    const [base] = stop!.hunks;
    const twenty: HunkView[] = Array.from({ length: 20 }, (_, i) => ({
      ...base!,
      part: {
        pr: i < 10 ? 7 : 8,
        path: `src/file-${Math.floor(i / 2)}.ts`,
        contentHash: `${String(i).padStart(16, "0")}` as ContentHash,
        occurrence: i % 2,
      },
      newRange: { start: (i + 1) * 10, count: 4 },
      status: "open",
    }));
    const bigStack: UnitView = {
      ...stackView,
      openHunks: 20,
      layers: [
        { ...stackView.layers[0]!, stops: [{ id: "s1", title: "auth", hunks: twenty.slice(0, 10) }] },
        { ...stackView.layers[1]!, stops: [{ id: "s2", title: "api", hunks: twenty.slice(10) }] },
      ],
    };
    const { user } = await open(bigStack);
    expect(screen.getByText("20 with no mark")).toBeDefined();
    await user.keyboard("1");
    await idle();
    expect(screen.getByText("19 with no mark")).toBeDefined();
    expect(document.querySelector(".unit .workbench .rail")).not.toBeNull();
    expect(document.querySelector(".unit .workbench .code-pane")).not.toBeNull();
    expect(document.querySelector(".unit .workbench .companion")).not.toBeNull();

    const css = readFileSync(resolve(import.meta.dirname, "unit.css"), "utf8");
    const railRule = /\.unit \.rail \{([^}]*)\}/.exec(css)?.[1] ?? "";
    const companionRule = /\.unit \.companion \{([^}]*)\}/.exec(css)?.[1] ?? "";
    const stickyRule = /\.unit \.companion-sticky \{([^}]*)\}/.exec(css)?.[1] ?? "";
    const dockNavBtnRule = /\.unit \.dock-nav \.btn \{([^}]*)\}/.exec(css)?.[1] ?? "";
    const dockMarkBtnRule = /\.unit \.dock-marks \.mark-btn \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(railRule).not.toContain("overflow-y: auto");
    expect(railRule).not.toContain("max-height:");
    expect(companionRule).not.toContain("overflow-y: auto");
    expect(companionRule).not.toContain("max-height:");
    expect(stickyRule).toContain("position: sticky;");
    expect(dockNavBtnRule).toContain("min-height: 40px;");
    expect(dockMarkBtnRule).toContain("min-height: 40px;");
  });
});
