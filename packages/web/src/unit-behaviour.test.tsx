import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  isOpen,
  type CardAction,
  type HunkView,
  type OpenCardView,
  type PartStatus,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { describe, expect, it } from "vitest";
import type { Api } from "./api.js";
import { App } from "./app.js";
import { areaQuestion, cardText, closedCard, compareCard, glanceCard, withCards } from "./cards.fixtures.js";
import { KEYS } from "./keys.js";
import { measureRegions, unhurriedClock } from "./layout.fixtures.js";
import { hunkId } from "./parts.js";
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
      hunks: stop.hunks.map((hunk) =>
        hunkId(hunk.part) === hunkId(action.part) ? { ...hunk, status } : hunk,
      ),
    })),
  }));
  const openHunks = layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks)).filter((hunk) => isOpen(hunk.status)).length;
  return { ...view, layers, openHunks };
}

async function open(
  initial: UnitView,
  handlers: {
    act?: (action: UnitAction, current: UnitView) => Promise<UnitView>;
    cardAct?: (action: CardAction, current: UnitView) => Promise<UnitView>;
  } = {},
) {
  let current = initial;
  const unitActions: UnitAction[] = [];
  const cardActions: CardAction[] = [];
  const api: Api = {
    queue: () => Promise.reject(new Error("not used")),
    hide: () => Promise.reject(new Error("not used")),
    unit: async () => current,
    act: async (_id, action) => {
      unitActions.push(action);
      if (handlers.act) {
        current = await handlers.act(action, current);
      } else if (action.action === "mark") {
        current = withMark(current, action);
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
    recordPage: async () => "",
  };
  measureRegions();
  render(<UnitScreen id={ID} api={api} now={unhurriedClock()} />);
  await screen.findByRole("form", { name: "End this unit" });
  const stops = initial.layers.some((layer) => layer.stops.length > 0);
  await waitFor(() => expect(unitActions).toHaveLength(stops ? 2 : 1));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Show the record page" }).getAttribute("aria-disabled")).toBeNull(),
  );
  return { unitActions, cardActions, user: userEvent.setup() };
}

const hunkEl = (hunk: HunkView) => document.getElementById(hunkId(hunk.part));
const idle = () =>
  waitFor(() =>
    expect(screen.getByRole("button", { name: "Show the record page" }).getAttribute("aria-disabled")).toBeNull(),
  );

describe("current hunk and keyboard navigation", () => {
  it("moves current hunk with j, k, n and by focus or click inside a hunk", async () => {
    const { unitActions, user } = await open(stackView);
    expect(hunkEl(sessionHunk)?.getAttribute("data-current")).toBe("true");

    await user.keyboard("j");
    await idle();
    expect(hunkEl(utilHunk)?.getAttribute("data-current")).toBe("true");
    expect(document.activeElement).toBe(hunkEl(utilHunk));
    expect(unitActions).toContainEqual({ action: "shown", pr: 7, stopId: "not-placed" });

    await user.keyboard("j");
    await idle();
    expect(hunkEl(useHunk)?.getAttribute("data-current")).toBe("true");
    expect(document.activeElement).toBe(hunkEl(useHunk));

    await user.keyboard("j");
    expect(hunkEl(useHunk)?.getAttribute("data-current")).toBe("true");

    await user.keyboard("k");
    expect(hunkEl(utilHunk)?.getAttribute("data-current")).toBe("true");
    expect(document.activeElement).toBe(hunkEl(utilHunk));

    await user.keyboard("k");
    expect(hunkEl(sessionHunk)?.getAttribute("data-current")).toBe("true");
    expect(document.activeElement).toBe(hunkEl(sessionHunk));

    await user.keyboard("k");
    expect(hunkEl(sessionHunk)?.getAttribute("data-current")).toBe("true");

    await user.click(screen.getByLabelText("Diff of src/use.ts"));
    expect(hunkEl(useHunk)?.getAttribute("data-current")).toBe("true");

    fireEvent.focus(hunkEl(utilHunk)!);
    expect(hunkEl(utilHunk)?.getAttribute("data-current")).toBe("true");

    await user.keyboard("n");
    expect(hunkEl(useHunk)?.getAttribute("data-current")).toBe("true");
    expect(document.activeElement).toBe(hunkEl(useHunk));
  });

  it("ignores shortcut keys while typing in an input or textarea", async () => {
    const { unitActions, user } = await open(withCards({ area: areaQuestion }));
    const before = unitActions.length;
    await user.click(screen.getByRole("button", { name: "Change the depth" }));
    await user.type(screen.getByRole("textbox", { name: "Reason" }), "jkn1234o?");
    await user.type(screen.getByRole("textbox", { name: "Your answer" }), "jkn1234o?");
    expect(unitActions).toHaveLength(before);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["1", "explained"],
    ["2", "gap"],
    ["3", "skip"],
    ["4", "not_applicable"],
  ] as const)("marks the current hunk with %s as %s", async (key, mark) => {
    const { unitActions, user } = await open(unitView);
    await user.keyboard(key);
    await idle();
    expect(unitActions.at(-1)).toEqual({
      action: "mark",
      part: unitView.layers[0]!.stops[0]!.hunks[0]!.part,
      mark,
    });
  });

  it("advances focus to the next open hunk after a mark, and to the end form when none is open", async () => {
    const { user } = await open(stackView);
    await user.keyboard("1");
    await idle();
    expect(hunkEl(utilHunk)?.getAttribute("data-current")).toBe("true");
    expect(document.activeElement).toBe(hunkEl(utilHunk));

    await user.keyboard("4");
    await idle();
    expect(hunkEl(useHunk)?.getAttribute("data-current")).toBe("true");
    expect(document.activeElement).toBe(hunkEl(useHunk));

    await user.keyboard("1");
    await idle();
    expect(document.activeElement).toBe(screen.getByRole("form", { name: "End this unit" }));
  });

  it("moves nothing after a refused mark", async () => {
    const { user } = await open(stackView, {
      act: async (action, current) => {
        if (action.action === "mark") throw new Error("Mark refused");
        return current;
      },
    });
    hunkEl(sessionHunk)?.focus();
    await user.keyboard("1");
    expect((await screen.findByRole("alert")).textContent).toBe("Mark refused");
    expect(hunkEl(sessionHunk)?.getAttribute("data-current")).toBe("true");
    expect(document.activeElement).toBe(hunkEl(sessionHunk));
    expect(hunkEl(utilHunk)).toBeNull();
  });

  it("moves, opens the card and shows the keys while a mark is saved, but takes no second mark", async () => {
    let finish: (view: UnitView) => void = () => {};
    const viewWithCard = withCards({ open: { ...glanceCard, part: sessionHunk.part } }, stackView);
    const { unitActions, cardActions, user } = await open(viewWithCard, {
      act: (action, current) =>
        action.action === "mark" ? new Promise<UnitView>((resolve) => (finish = resolve)) : Promise.resolve(current),
    });
    const marks = () => unitActions.filter((action) => action.action === "mark");
    await user.keyboard("1");
    expect(marks()).toHaveLength(1);
    await user.keyboard("234");
    expect(document.querySelector('[role="status"][aria-live="polite"]')?.textContent).toBe("Still saving");
    await user.keyboard("j");
    expect(document.activeElement).toBe(hunkEl(utilHunk));
    await user.keyboard("ko");
    expect(cardActions).toHaveLength(0);
    expect(marks()).toHaveLength(1);
    finish(viewWithCard);
    await idle();
    expect(marks()).toHaveLength(1);
    expect(cardActions).toEqual([{ action: "open_card", card: glanceCard.card }]);
  });
});

describe("o key for cards", () => {
  it("opens the card at meeting 1, then closes and reopens it locally", async () => {
    const { cardActions, user } = await open(withCards({ open: glanceCard }), {
      cardAct: async (action, current) => {
        if (action.action !== "open_card" || !current.cards?.open) return current;
        return { ...current, cards: { ...current.cards, open: { ...current.cards.open, full: cardText } } };
      },
    });

    await user.keyboard("o");
    await idle();
    expect(cardActions).toEqual([{ action: "open_card", card: glanceCard.card }]);
    expect(screen.getByRole("heading", { name: "Problem and solution" })).toBeDefined();

    await user.keyboard("o");
    expect(screen.queryByRole("heading", { name: "Problem and solution" })).toBeNull();
    expect(cardActions).toHaveLength(1);

    await user.keyboard("o");
    expect(screen.getByRole("heading", { name: "Problem and solution" })).toBeDefined();
    expect(cardActions).toHaveLength(1);
  });

  it.each([
    ["meeting 2 asked", compareCard],
    ["meeting 3 asked", closedCard],
    ["meeting 3 unasked", { ...closedCard, asks: false, points: cardText.points }],
  ] as const)("does not open the card before the answer in %s", async (_label, card: OpenCardView) => {
    const { cardActions, user } = await open(withCards({ open: card }));
    await user.keyboard("o");
    expect(cardActions).toEqual([]);
  });

  it.each([compareCard, closedCard])("opens the card after the answer in meeting $meeting", async (card) => {
    const answered: OpenCardView = { ...card, state: "answered", points: cardText.points };
    const { cardActions, user } = await open(withCards({ open: answered }), {
      cardAct: async (action, current) => {
        if (action.action !== "open_card" || !current.cards?.open) return current;
        return { ...current, cards: { ...current.cards, open: { ...current.cards.open, full: cardText } } };
      },
    });
    await user.keyboard("o");
    await idle();
    expect(cardActions).toEqual([{ action: "open_card", card: card.card }]);
    expect(screen.getByRole("heading", { name: "Problem and solution" })).toBeDefined();
  });

  it("does nothing when the current hunk has no card", async () => {
    const cardOnUtil: OpenCardView = { ...glanceCard, part: utilHunk.part, path: utilHunk.part.path };
    const { cardActions, user } = await open(withCards({ open: cardOnUtil }, stackView));
    await user.keyboard("o");
    expect(cardActions).toEqual([]);
  });
});

describe("folding marked hunks", () => {
  it("folds a marked hunk to one line with path, lines, status and an open button without changing its mark", async () => {
    const [layer] = unitView.layers;
    const [stop] = layer!.stops;
    const [first] = stop!.hunks;
    const marked: UnitView = {
      ...unitView,
      openHunks: 0,
      layers: [
        {
          ...layer!,
          stops: [
            {
              ...stop!,
              hunks: [
                {
                  ...first!,
                  newRange: { start: 10, count: 4 },
                  status: "explained",
                },
              ],
            },
          ],
        },
      ],
    };
    const { unitActions, user } = await open(marked);
    const hunk = hunkEl(first!)!;
    expect(screen.queryByLabelText("Diff of src/session.ts")).toBeNull();
    expect(hunk.textContent).toContain("src/session.ts");
    expect(hunk.textContent).toContain("lines 10–13");
    expect(hunk.textContent).not.toContain("@@");
    expect(hunk.textContent).toContain("I can explain this");

    const actionsBefore = unitActions.length;
    await user.click(within(hunk).getByRole("button", { name: "Show code" }));
    expect(unitActions).toHaveLength(actionsBefore);
    expect(screen.getByLabelText("Diff of src/session.ts")).toBeDefined();
    expect(screen.getByRole("button", { name: "I can explain this" }).getAttribute("aria-pressed")).toBe("true");

    await user.click(screen.getByRole("button", { name: "I have a gap" }));
    await idle();
    expect(screen.queryByLabelText("Diff of src/session.ts")).toBeNull();
    expect(hunk.textContent).toContain("I have a gap");
  });

  it("keeps an open area question and card visible under a folded hunk", async () => {
    const { user } = await open(withCards({ open: glanceCard, area: areaQuestion }));
    await user.keyboard("1");
    await idle();
    expect(screen.queryByLabelText("Diff of src/session.ts")).toBeNull();
    expect(screen.getByRole("region", { name: "auth: what is this part for?" })).toBeDefined();
    expect(screen.getByRole("region", { name: glanceCard.title })).toBeDefined();
  });

  it("renders folded hunk path as text with bidi escapes", async () => {
    const evil = "src/a.ts<img src=x>\u202E";
    const [layer] = unitView.layers;
    const [stop] = layer!.stops;
    const [first] = stop!.hunks;
    const marked: UnitView = {
      ...unitView,
      openHunks: 0,
      layers: [
        {
          ...layer!,
          stops: [
            {
              ...stop!,
              hunks: [
                {
                  ...first!,
                  part: { ...first!.part, path: evil },
                  oldRange: { start: 3, count: 2 },
                  newRange: { start: 3, count: 0 },
                  status: "explained",
                },
              ],
            },
          ],
        },
      ],
    };
    await open(marked);
    const folded = within(hunkEl({ ...first!, part: { ...first!.part, path: evil } })!);
    expect(document.querySelector("img")).toBeNull();
    expect(document.body.innerHTML).not.toContain("\u202E");
    expect(folded.getByText("src/a.ts<img src=x>\\u202E")).toBeDefined();
    expect(folded.getByText("old lines 3–4")).toBeDefined();
  });
});

describe("keys dialog", () => {
  it("opens on ? with all keys, blocks shortcuts while open, and returns focus on Escape", async () => {
    let current = stackView;
    const unitActions: UnitAction[] = [];
    const api: Api = {
      queue: () => Promise.reject(new Error("not used")),
      hide: () => Promise.reject(new Error("not used")),
      unit: async () => current,
      act: async (_id, action) => {
        unitActions.push(action);
        if (action.action === "mark") current = withMark(current, action);
        return current;
      },
      cardAct: async () => current,
      time: async () => null,
      readingTime: async () => {},
      recordPage: async () => "",
    };
    window.history.replaceState(null, "", "/#unit=octo%2Fwidgets%237");
    const user = userEvent.setup();
    render(<App api={api} />);
    await screen.findByRole("form", { name: "End this unit" });
    await waitFor(() => expect(unitActions).toHaveLength(2));
    await idle();

    const recordButton = screen.getByRole("button", { name: "Show the record page" });
    recordButton.focus();
    expect(document.activeElement).toBe(recordButton);

    await user.keyboard("?");
    const dialog = screen.getByRole("dialog");
    for (const { key, label } of KEYS) {
      expect(within(dialog).getByText(key)).toBeDefined();
      expect(within(dialog).getByText(label)).toBeDefined();
    }

    const countBefore = unitActions.length;
    await user.keyboard("j1");
    expect(unitActions).toHaveLength(countBefore);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(recordButton));
  });
});
