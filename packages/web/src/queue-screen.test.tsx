import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { moveUnit, type HideRequest, type QueueUnit, type QueueView } from "@prg/core";
import { beforeEach, describe, expect, it } from "vitest";
import type { Api } from "./api.js";
import { App } from "./app.js";
import { areaQuestion, withCards } from "./cards.fixtures.js";
import { QueueScreen } from "./queue-screen.js";
import { queueView, rankedView, unitView } from "./views.fixtures.js";

const api: Api = {
  queue: async () => queueView,
  hide: async () => {},
  unit: async () => unitView,
  act: async () => unitView,
  cardAct: async () => unitView,
  time: async () => null,
  readingTime: async () => {},
  recordPage: async () => "",
};

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  document.title = "";
});

describe("QueueScreen", () => {
  it("shows the ended count, and each unit with its link, title, depth and minutes", () => {
    render(<QueueScreen view={{ ...queueView, closedUnits: 3 }} />);
    expect(screen.getByRole("heading", { name: "Queue" })).toBeDefined();
    expect(screen.getByText("3 ended")).toBeDefined();
    expect(screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Rotate session keys", "#unit=octo%2Fwidgets%237"],
      ["GitHub", "https://github.com/octo/widgets/pull/7"],
      ["Add retry to the sync job", "#unit=octo%2Fwidgets%239"],
      ["GitHub", "https://github.com/octo/widgets/pull/9"],
    ]);
    const [first, second] = screen.getAllByRole("listitem");
    expect(first?.textContent).toContain("octo/widgets#7");
    expect(first?.textContent).toContain("Deep");
    expect(first?.textContent).toContain("about 15 min");
    expect(second?.textContent).toContain("octo/widgets#9");
  });

  it("says nothing about ended units when there are none", () => {
    render(<QueueScreen view={{ ...queueView, closedUnits: 0 }} />);
    expect(screen.queryByText(/\d ended/)).toBeNull();
  });

  it("marks only an overridden depth as changed by the owner", () => {
    const items = queueView.items.map((item, index) => ({ ...item, overridden: index === 0 }));
    render(<QueueScreen view={{ ...queueView, items }} />);
    const [changed, ruled] = screen.getAllByRole("listitem");
    expect(changed?.textContent).toContain("Deep (changed by you)");
    expect(ruled?.textContent).not.toContain("changed by you");
  });

  it("shows bidirectional controls in a title as escapes", () => {
    const items = queueView.items.map((item) => ({
      ...item,
      prs: item.prs.map((pr) => ({ ...pr, title: "a\u2066b" })),
    }));
    render(<QueueScreen view={{ ...queueView, items }} />);
    expect(screen.getAllByText("a\\u2066b")).toHaveLength(2);
  });

  it("shows the place, the bottom title only, one reason and the minutes in each row", () => {
    render(<QueueScreen view={rankedView} />);
    const rows = screen.getAllByRole("listitem");
    const parts = [".queue-place", ".queue-item-title", ".queue-reason", ".queue-time"];
    expect(rows.map((row) => parts.map((part) => row.querySelector(part)?.textContent))).toEqual([
      ["1", "Fix the date in the export file name", "due tomorrow (W-9)", "about 10 min"],
      ["2", "Rotate the sign-in keys", "1 PR waits for this", "more than 90 min"],
      ["3", "Change the upload table", "open for 7 days · conflict", "about 60 min"],
    ]);
    expect(rows[1]?.querySelector(".queue-item-title")?.textContent).not.toContain("Use the new keys");
  });

  it("lists each PR of a stack in its row, bottom first, with a link to that PR on GitHub", () => {
    render(<QueueScreen view={rankedView} />);
    const [single, stack] = screen.getAllByRole("listitem");
    if (!single || !stack) throw new Error("two rows are expected");
    expect(within(single).queryByRole("group")).toBeNull();
    const layers = within(stack).getByRole("group", { name: "Stack of 2 PRs, bottom first" });
    expect(within(layers).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["#50 Rotate the sign-in keys", "https://github.com/octo/widgets/pull/50"],
      ["#51 Use the new keys", "https://github.com/octo/widgets/pull/51"],
    ]);
    expect(stack.querySelector(".queue-item-meta")?.textContent).not.toContain("stack of");
  });

  it("lists the PRs of a stack whatever the reason of the row is", () => {
    const [due, stack] = rankedView.items;
    if (!due || !stack) throw new Error("two units are expected");
    render(<QueueScreen view={{ ...rankedView, items: [{ ...stack, reason: due.reason }] }} />);
    const layers = within(screen.getByRole("listitem")).getByRole("group");
    expect(within(layers).getAllByRole("link")).toHaveLength(2);
  });

  it("does not open the unit when a PR of the stack is pressed", () => {
    render(<QueueScreen view={rankedView} />);
    const link = screen.getByRole("link", { name: "#51 Use the new keys" });
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(window.location.hash).toBe("");
  });

  it("shows controls in a ticket label as text", () => {
    const [due] = rankedView.items;
    if (!due) throw new Error("a unit is expected");
    const reason = { kind: "due", label: "W\u2066\u0007", due: null, inDays: 0 } as const;
    render(<QueueScreen view={{ ...rankedView, items: [{ ...due, reason }] }} />);
    expect(screen.getByText("urgent (W\\u2066\uFFFD)")).toBeDefined();
  });

  it("says above the list where the times come from", () => {
    const { rerender } = render(<QueueScreen view={rankedView} />);
    const guess = screen.getByText("Times are rough: a guess from size.");
    const list = screen.getByRole("list", { name: "Open units" });
    expect(guess.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);

    const items = rankedView.items.map((item, index) =>
      index === 0 ? { ...item, minutes: { shown: 5, units: 5 } as const } : item,
    );
    rerender(<QueueScreen view={{ ...rankedView, items }} />);
    expect(screen.getByText("Times are rough: from size and your own reading.")).toBeDefined();
    expect(screen.queryByText("Times are rough: a guess from size.")).toBeNull();

    rerender(<QueueScreen view={{ ...rankedView, items: [] }} />);
    expect(screen.queryByText(/Times are rough/)).toBeNull();
  });

  it("says above the list when direct requests or ticket dates were not used", () => {
    const old = "Ticket dates not used: the file is from 21 Dec";
    const { rerender } = render(<QueueScreen view={{ ...rankedView, askedUnread: true, ticketNotices: [old] }} />);
    const list = screen.getByRole("list", { name: "Open units" });
    for (const text of ["Direct review requests not read", old]) {
      expect(screen.getByText(text).compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    }
    rerender(<QueueScreen view={rankedView} />);
    expect(screen.queryByText(/not read|not used/)).toBeNull();
  });

  it("holds no score and no claim", () => {
    const [due, stack, old] = rankedView.items;
    if (!due || !stack || !old) throw new Error("three units are expected");
    const items: QueueUnit[] = [
      { ...due, minutes: { shown: 5, units: 5 } },
      { ...stack, reason: { kind: "asked", by: null }, overridden: true },
      old,
    ];
    const { container } = render(
      <QueueScreen
        view={{ ...rankedView, items, hidden: [stack], closedUnits: 3, unread: 2, askedUnread: true }}
        orderChanged
        onShowOrder={() => {}}
      />,
    );
    expect(container.textContent).toContain("Show new order");
    expect(container.textContent).not.toMatch(
      /%|\b(score|streak|learned|understand|faster|slower|only|safe|ready|approved|LGTM)\b/i,
    );
  });

  it("shows every open unit in one list, in the given order, and never says what fits the day", () => {
    const long = { ...queueView.items[1]!, id: "octo/widgets#11", minutes: { shown: "over_90", units: 0 } as const };
    const { container } = render(<QueueScreen view={{ ...queueView, items: [long, ...queueView.items] }} />);
    const list = screen.getByRole("list", { name: "Open units" });
    const shown = [...list.querySelectorAll(".queue-item-id")].map((each) => each.textContent);
    expect(shown).toEqual(["octo/widgets#11", "octo/widgets#7", "octo/widgets#9"]);
    expect(container.textContent).not.toMatch(/fit|budget|ways out|later/i);
  });

  it("places unread and incomplete notices above the list", () => {
    const view: QueueView = { ...queueView, unread: 1, searchIncomplete: true };
    render(<QueueScreen view={view} />);
    const unread = screen.getByText("Could not read: 1");
    const incomplete = screen.getByText("Search incomplete: GitHub returned only part of the list");
    const [firstList] = screen.getAllByRole("list");
    if (!firstList) throw new Error("a list is expected");
    expect(unread.compareDocumentPosition(firstList) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(incomplete.compareDocumentPosition(firstList) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it("says when there is no open unit only when the search was complete", () => {
    const { rerender } = render(<QueueScreen view={{ ...queueView, items: [] }} />);
    expect(screen.getByText("No open units.")).toBeDefined();
    expect(screen.queryByText(/Could not read|Search incomplete/)).toBeNull();

    rerender(<QueueScreen view={{ ...queueView, items: [], searchIncomplete: true }} />);
    expect(screen.queryByText("No open units.")).toBeNull();
    expect(screen.getByText("Search incomplete: GitHub returned only part of the list")).toBeDefined();

    rerender(<QueueScreen view={{ ...queueView, items: [], searchIncomplete: false, unread: 1 }} />);
    expect(screen.queryByText("No open units.")).toBeNull();
    expect(screen.getByText("Could not read: 1")).toBeDefined();
  });

  it("shows a title as text, never as HTML", () => {
    const title = "<img src=x onerror=alert(1)>";
    const items = queueView.items.map((item) => ({ ...item, prs: item.prs.map((pr) => ({ ...pr, title })) }));
    render(<QueueScreen view={{ ...queueView, items }} />);
    expect(screen.getAllByText(title, { exact: false }).length).toBeGreaterThan(0);
    expect(document.querySelector("img")).toBeNull();
  });
  it("places Refresh beside the subtitle, and keeps row title weight consistent", () => {
    render(<QueueScreen view={queueView} onRefresh={() => {}} />);
    const refresh = screen.getByRole("button", { name: "Refresh" });
    const subRow = document.querySelector(".queue-sub-row");
    expect(subRow?.contains(refresh)).toBe(true);

    const css = readFileSync(resolve(import.meta.dirname, "queue.css"), "utf8");
    const headRule = /\.queue-head \{([^}]*)\}/.exec(css)?.[1];
    expect(headRule).toContain("align-items: flex-start;");
    expect(css).not.toContain("font-weight: 550");
  });

  it("puts the link on the PR title, keeps the whole row clickable, lets the title be selected, and avoids a loose left line on stack notes", async () => {
    const user = userEvent.setup();
    render(<QueueScreen view={queueView} />);

    const titleLink = screen.getByRole("link", { name: "Rotate session keys" });
    expect(titleLink.getAttribute("href")).toBe("#unit=octo%2Fwidgets%237");
    expect(titleLink.getAttribute("draggable")).toBe("false");

    const idEl = screen.getByText("octo/widgets#7");
    expect(idEl.closest("a")).toBeNull();

    await user.click(idEl);
    expect(window.location.hash).toBe("#unit=octo%2Fwidgets%237");

    window.location.hash = "";
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(titleLink);
    selection?.removeAllRanges();
    selection?.addRange(range);
    const linkClick = fireEvent.click(titleLink);
    expect(linkClick).toBe(false);
    fireEvent.click(idEl);
    expect(window.location.hash).toBe("");
    selection?.removeAllRanges();

    const css = readFileSync(resolve(import.meta.dirname, "queue.css"), "utf8");
    expect(css).not.toContain(".queue-item-id::after");
    const stackRule = /\.queue-stack-note \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(stackRule).not.toContain("border-left");
  });
});

describe("hiding a unit", () => {
  function hidingApi(hide: Api["hide"] = async () => {}) {
    const sent: HideRequest[] = [];
    const calls = { queue: 0 };
    const hiding: Api = {
      ...api,
      queue: async () => {
        calls.queue += 1;
        return queueView;
      },
      hide: async (request) => {
        sent.push(request);
        await hide(request);
      },
    };
    return { hiding, sent, calls };
  }

  it("takes the row away without a new search, and Undo brings it back", async () => {
    const { hiding, sent, calls } = hidingApi();
    const user = userEvent.setup();
    render(<App api={hiding} />);
    await user.click(await screen.findByRole("button", { name: "Hide octo/widgets#7" }));
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(document.activeElement).toBe(undo);
    expect(window.location.hash).toBe("");
    expect(screen.queryByRole("button", { name: "Hide octo/widgets#7" })).toBeNull();
    expect(screen.getByText("Hidden by you · 1 unit")).toBeDefined();
    await user.click(undo);
    expect(await screen.findByRole("button", { name: "Hide octo/widgets#7" })).toBeDefined();
    expect(screen.queryByText(/Hidden by you/)).toBeNull();
    expect(sent).toEqual([
      { prs: ["octo/widgets#7"], hidden: true },
      { prs: ["octo/widgets#7"], hidden: false },
    ]);
    expect(calls.queue).toBe(1);
  });

  it("hides one unit on a double click", async () => {
    const { hiding, sent } = hidingApi();
    const user = userEvent.setup();
    render(<App api={hiding} />);
    await user.dblClick(await screen.findByRole("button", { name: "Hide octo/widgets#7" }));
    await screen.findByRole("button", { name: "Undo" });
    expect(sent).toHaveLength(1);
  });

  it("shows one unit again on a double click, also when the next row moves under the pointer", async () => {
    const { hiding, sent } = hidingApi();
    const view = moveUnit(moveUnit(queueView, "octo/widgets#7", true), "octo/widgets#9", true);
    const user = userEvent.setup();
    render(<App api={{ ...hiding, queue: async () => view }} />);
    await user.click(await screen.findByText(/Hidden by you/));
    await user.click(screen.getByRole("button", { name: "Show octo/widgets#7 again" }));
    fireEvent.click(await screen.findByRole("button", { name: "Show octo/widgets#9 again" }), { detail: 2 });
    await screen.findByRole("button", { name: "Hide octo/widgets#7" });
    expect(sent).toEqual([{ prs: ["octo/widgets#7"], hidden: false }]);
  });

  it("keeps the message of a failed hide when a refresh ends after it", async () => {
    let finish: (view: QueueView) => void = () => {};
    let loads = 0;
    const { hiding } = hidingApi(() => Promise.reject(new Error("disk full")));
    const slow: Api = {
      ...hiding,
      queue: () => (loads++ === 0 ? Promise.resolve(queueView) : new Promise((resolve) => (finish = resolve))),
    };
    const user = userEvent.setup();
    render(<App api={slow} />);
    await user.click(await screen.findByRole("button", { name: "Refresh" }));
    await user.click(screen.getByRole("button", { name: "Hide octo/widgets#7" }));
    expect((await screen.findByRole("alert")).textContent).toBe("disk full");
    finish(queueView);
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh" })).toBeDefined());
    expect(screen.getByRole("alert").textContent).toBe("disk full");
  });

  it("keeps the row and says why when it cannot be saved", async () => {
    const { hiding } = hidingApi(() => Promise.reject(new Error("disk full")));
    const user = userEvent.setup();
    render(<App api={hiding} />);
    await user.click(await screen.findByRole("button", { name: "Hide octo/widgets#7" }));
    expect((await screen.findByRole("alert")).textContent).toBe("disk full");
    expect(screen.getByRole("button", { name: "Hide octo/widgets#7" })).toBeDefined();
  });

  it("loads again when a refresh that began before the choice is still running", async () => {
    const finish: ((view: QueueView) => void)[] = [];
    const { hiding } = hidingApi();
    const user = userEvent.setup();
    const slow: Api = {
      ...hiding,
      queue: () => (finish.length === 0 ? hold(queueView) : hold(null)),
    };
    function hold(ready: QueueView | null): Promise<QueueView> {
      return new Promise((resolve) => {
        finish.push(resolve);
        if (ready) resolve(ready);
      });
    }
    render(<App api={slow} />);
    await user.click(await screen.findByRole("button", { name: "Refresh" }));
    await user.click(screen.getByRole("button", { name: "Hide octo/widgets#7" }));
    await waitFor(() => expect(finish).toHaveLength(3));
    finish[1]?.(queueView);
    finish[2]?.(moveUnit(queueView, "octo/widgets#7", true));
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh" })).toBeDefined());
    expect(screen.queryByRole("button", { name: "Hide octo/widgets#7" })).toBeNull();
  });
});

describe("the order of the rows", () => {
  const [due, stack, old] = rankedView.items;
  if (!due || !stack || !old) throw new Error("three units are expected");
  const fresh: QueueUnit = { ...stack, id: "octo/widgets#70", waiting: 5 };
  const moved: QueueView = { ...rankedView, items: [due, fresh, { ...old, depth: "Critical", waiting: 3 }, stack] };

  function servedApi(...views: readonly QueueView[]) {
    const calls = { queue: 0 };
    const served: Api = {
      ...api,
      queue: async () => {
        calls.queue += 1;
        return views[Math.min(calls.queue, views.length) - 1] ?? rankedView;
      },
    };
    return { served, calls };
  }

  const shownIds = () =>
    [...screen.getByRole("list", { name: "Open units" }).querySelectorAll(".queue-item-id")].map((each) => each.textContent);

  async function comeBack() {
    await screen.findByRole("list", { name: "Open units" });
    window.location.hash = "#unit=octo%2Fwidgets%237";
    await screen.findByRole("heading", { level: 1, name: "Rotate session keys" });
    window.location.hash = "";
    await screen.findByRole("list", { name: "Open units" });
  }

  it("keeps each row in place on a return, puts a new unit last, and sorts on the button without a new load", async () => {
    const { served, calls } = servedApi(rankedView, moved);
    const user = userEvent.setup();
    render(<App api={served} />);
    await comeBack();
    const show = await screen.findByRole("button", { name: "Show new order" });
    expect(shownIds()).toEqual([due.id, stack.id, old.id, fresh.id]);
    expect(screen.getByText("The order changed.", { selector: ".queue-order" })).toBeDefined();
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("The order changed."));

    await user.click(show);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("New order shown."));
    expect(shownIds()).toEqual([due.id, fresh.id, old.id, stack.id]);
    expect(screen.queryByRole("button", { name: "Show new order" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("list", { name: "Open units" }));
    expect(calls.queue).toBe(2);
  });

  it("says nothing about the order when a return changes only what a row says", async () => {
    const said: QueueView = { ...rankedView, closedUnits: 4, items: [due, { ...stack, conflict: true }, old] };
    render(<App api={servedApi(rankedView, said).served} />);
    await comeBack();
    expect(await screen.findByText("4 ended")).toBeDefined();
    expect(screen.getByText("1 PR waits for this · conflict")).toBeDefined();
    expect(screen.queryByText("The order changed.")).toBeNull();
  });

  it("shows the ranked order on Refresh", async () => {
    const user = userEvent.setup();
    render(<App api={servedApi(rankedView, moved).served} />);
    await user.click(await screen.findByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(shownIds()).toEqual([due.id, fresh.id, old.id, stack.id]));
    expect(screen.queryByText("The order changed.")).toBeNull();
  });

  it("shows the ranked order when Hide starts a load over a running Refresh", async () => {
    const waiting: ((view: QueueView) => void)[] = [];
    let loads = 0;
    const slow: Api = {
      ...api,
      queue: () => (loads++ === 0 ? Promise.resolve(rankedView) : new Promise((resolve) => waiting.push(resolve))),
    };
    const user = userEvent.setup();
    render(<App api={slow} />);
    await user.click(await screen.findByRole("button", { name: "Refresh" }));
    await user.click(screen.getByRole("button", { name: `Hide ${due.id}` }));
    await waitFor(() => expect(waiting).toHaveLength(2));
    waiting[1]?.(moveUnit(moved, due.id, true));
    await waitFor(() => expect(shownIds()).toEqual([fresh.id, old.id, stack.id]));
  });

  it("does not sort when a row is hidden", async () => {
    const user = userEvent.setup();
    render(<App api={servedApi(rankedView, moved).served} />);
    await comeBack();
    await screen.findByRole("button", { name: "Show new order" });
    await user.click(screen.getByRole("button", { name: `Hide ${due.id}` }));
    await screen.findByRole("button", { name: "Undo" });
    expect(shownIds()).toEqual([stack.id, old.id, fresh.id]);
    expect(screen.getByRole("button", { name: "Show new order" })).toBeDefined();
  });

  it("keeps the focus on its row when rows move, and on the next row when its own row leaves", () => {
    const { rerender } = render(<QueueScreen view={rankedView} onHide={() => {}} />);
    const link = screen.getByRole("link", { name: "Rotate the sign-in keys" });
    link.focus();
    rerender(<QueueScreen view={{ ...rankedView, items: [old, stack, due] }} onHide={() => {}} />);
    expect(document.activeElement).toBe(link);

    rerender(<QueueScreen view={{ ...rankedView, items: [old, due] }} onHide={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Fix the date in the export file name" }));
    rerender(<QueueScreen view={{ ...rankedView, items: [old] }} onHide={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Change the upload table" }));
    rerender(<QueueScreen view={{ ...rankedView, items: [] }} onHide={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Queue" }));
  });

  it("does not take a focus that is not in the list", () => {
    const { rerender } = render(<QueueScreen view={rankedView} />);
    rerender(<QueueScreen view={{ ...rankedView, items: [old] }} />);
    expect(document.activeElement).toBe(document.body);
  });

  it("gives the focus back to the row after Undo, and to the next hidden row after Show again", async () => {
    const user = userEvent.setup();
    render(<App api={servedApi(rankedView).served} />);
    const hide = (unit: QueueUnit) => screen.getByRole("button", { name: `Hide ${unit.id}` });
    await screen.findByRole("list", { name: "Open units" });
    await user.click(hide(stack));
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(document.activeElement).toBe(hide(stack)));

    await user.click(hide(due));
    await screen.findByText("Hidden by you · 1 unit");
    await user.click(hide(old));
    await user.click(await screen.findByText("Hidden by you · 2 units"));
    await user.click(screen.getByRole("button", { name: `Show ${due.id} again` }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: `Show ${old.id} again` })),
    );
  });
});

describe("App", () => {
  it("says how to start the page when there is no token", () => {
    render(<App api={null} />);
    expect(screen.getByText("Start the page with prg open")).toBeDefined();
    expect(document.title).toBe("prg");
  });

  it("shows heading and loading line on first load, and retries after a failure", async () => {
    let resolveFirst: (view: QueueView) => void = () => {};
    let attempt = 0;
    const loadingApi: Api = {
      ...api,
      queue: () => {
        attempt++;
        if (attempt === 1) return Promise.reject(new Error("temporary failure"));
        return new Promise<QueueView>((resolve) => {
          resolveFirst = resolve;
        });
      },
    };
    const user = userEvent.setup();
    render(<App api={loadingApi} />);
    expect(screen.getByRole("heading", { name: "Queue" })).toBeDefined();
    expect((await screen.findByRole("alert")).textContent).toBe("temporary failure");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Loading…")).toBeDefined();
    resolveFirst(queueView);
    expect(await screen.findByText("Rotate session keys")).toBeDefined();
  });

  it("names a stopped server when a request fails with a network TypeError", async () => {
    render(<App api={{ ...api, queue: () => Promise.reject(new TypeError("Failed to fetch")) }} />);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "The prg server does not answer. Start it again with prg open.",
    );
  });

  it("keeps the last queue list visible while a refresh runs and lets refresh errors be dismissed", async () => {
    let finishRefresh: (view: QueueView) => void = () => {};
    let rejectRefresh: (error: Error) => void = () => {};
    let calls = 0;
    const refreshingApi: Api = {
      ...api,
      queue: () => {
        calls++;
        if (calls === 1) return Promise.resolve(queueView);
        if (calls === 2) {
          return new Promise<QueueView>((_resolve, reject) => {
            rejectRefresh = reject;
          });
        }
        return new Promise<QueueView>((resolve) => {
          finishRefresh = resolve;
        });
      },
    };
    const user = userEvent.setup();
    render(<App api={refreshingApi} />);
    expect(await screen.findByText("Rotate session keys")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(screen.getByText("Rotate session keys")).toBeDefined();
    expect(screen.getByRole("button", { name: "Refreshing…" }).getAttribute("aria-disabled")).toBe("true");
    rejectRefresh(new Error("rate limited"));
    expect((await screen.findByRole("alert")).textContent).toBe("rate limited");
    expect(screen.getByText("Rotate session keys")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    finishRefresh({ ...queueView, closedUnits: 2 });
    expect(await screen.findByText("2 ended")).toBeDefined();
  });

  it("shows the queue, updates document.title, and follows a change of the address", async () => {
    render(<App api={api} />);
    expect(await screen.findByRole("heading", { name: "Queue" })).toBeDefined();
    expect(document.title).toBe("Queue — prg");
    window.location.hash = "#unit=octo%2Fwidgets%237";
    expect(await screen.findByRole("heading", { name: "octo/widgets#7" })).toBeDefined();
    expect(document.title).toBe("octo/widgets#7 — prg");
    window.location.hash = "";
    expect(await screen.findByRole("heading", { name: "Queue" })).toBeDefined();
    expect(document.title).toBe("Queue — prg");
  });

  it("shows the message of a failed call as an alert", async () => {
    render(<App api={{ ...api, queue: () => Promise.reject(new Error("gh is not logged in")) }} />);
    expect((await screen.findByRole("alert")).textContent).toBe("gh is not logged in");
  });

  it("opens keyboard shortcuts with ? on any screen, ignores ? while typing, and toggles Wrap lines on code screens", async () => {
    const user = userEvent.setup();
    render(<App api={api} />);
    await screen.findByRole("heading", { name: "Queue" });
    expect(screen.queryByRole("switch", { name: "Wrap lines" })).toBeNull();

    await user.keyboard("?");
    const dialog = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    expect(dialog).toBeDefined();
    const close = within(dialog).getByRole("button", { name: /Close/ });
    expect(document.activeElement).toBe(close);
    await user.tab();
    expect(document.activeElement).toBe(close);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(close);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).toBeNull();

    window.location.hash = "#unit=octo%2Fwidgets%237";
    await screen.findByRole("heading", { name: "octo/widgets#7" });
    const wrap = screen.getByRole("switch", { name: "Wrap lines" });
    expect(wrap.getAttribute("aria-checked")).toBe("true");
    expect((await screen.findByLabelText("Diff of src/session.ts")).className).toContain("diff-wrap");
    await user.click(wrap);
    expect(wrap.getAttribute("aria-checked")).toBe("false");
    expect(document.querySelector(".app-shell")?.classList.contains("is-wrap-lines")).toBe(false);
    expect(screen.getByLabelText("Diff of src/session.ts").className).not.toContain("diff-wrap");

    await user.click(screen.getByRole("button", { name: "Change the depth" }));
    const reasonInput = screen.getByRole("textbox", { name: "Reason" });
    await user.click(reasonInput);
    await user.keyboard("?");
    expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).toBeNull();
  });

  it("keeps one shell on the unit screen with a single Queue link, Wrap lines switch, ? button and live status", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/#unit=octo%2Fwidgets%237");
    render(<App api={api} />);
    await screen.findByRole("heading", { level: 1, name: "Rotate session keys" });
    expect(screen.getAllByRole("link", { name: "Queue" })).toHaveLength(1);
    expect(screen.getAllByRole("switch", { name: "Wrap lines" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Keyboard shortcuts" })).toHaveLength(1);
    expect(document.querySelectorAll('[role="status"][aria-live="polite"]')).toHaveLength(1);

    await user.click(screen.getByRole("switch", { name: "Wrap lines" }));
    expect(screen.getByLabelText("Diff of src/session.ts").className).not.toContain("diff-wrap");
  });

  it("keeps drafts in memory across screens, never in browser storage, and warns on beforeunload while non-empty", async () => {
    const withArea = withCards({ area: areaQuestion });
    const draftApi: Api = {
      ...api,
      unit: async () => withArea,
      act: async () => withArea,
      cardAct: async () => withArea,
    };
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/#unit=octo%2Fwidgets%237");
    render(<App api={draftApi} />);
    const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Your answer" });
    await user.type(box, "session lifetime guard");

    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);

    window.location.hash = "";
    expect(await screen.findByRole("button", { name: "Refresh" })).toBeDefined();

    window.location.hash = "#unit=octo%2Fwidgets%237";
    const restored = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Your answer" });
    expect(restored.value).toBe("session lifetime guard");

    await user.clear(restored);
    await waitFor(() => {
      const cleanUnload = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(cleanUnload);
      expect(cleanUnload.defaultPrevented).toBe(false);
    });
  });

  it("isolates drafts by unit and announces queue refreshes in the always-present status line", async () => {
    const withArea = withCards({ area: areaQuestion });
    const draftApi: Api = {
      ...api,
      unit: async (id) => ({ ...withArea, id }),
      act: async (id) => ({ ...withArea, id }),
      cardAct: async (id) => ({ ...withArea, id }),
    };
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/#unit=octo%2Fwidgets%237");
    render(<App api={draftApi} />);
    const firstBox = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Your answer" });
    await user.type(firstBox, "draft for 7");

    window.location.hash = "#unit=octo%2Fwidgets%239";
    await screen.findByRole("heading", { name: "octo/widgets#9" });
    const secondBox = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Your answer" });
    expect(secondBox.value).toBe("");

    window.location.hash = "";
    await user.click(await screen.findByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Queue updated."));
  });

  it("reserves a fixed topbar slot for Study while due count loads", async () => {
    let resolveStudy: (view: { off: boolean; due: number; waiting: readonly string[]; next: readonly []; session: null }) => void =
      () => {};
    const study = {
      view: () =>
        new Promise<{ off: boolean; due: number; waiting: readonly string[]; next: readonly []; session: null }>(
          (resolve) => {
            resolveStudy = resolve;
          },
        ),
      act: () => Promise.reject(new Error("not used")),
    };
    render(<App api={api} study={study} />);
    await screen.findByRole("heading", { name: "Queue" });
    const slot = document.querySelector(".nav-study-slot");
    expect(slot).not.toBeNull();
    expect(slot?.textContent).toBe("");

    resolveStudy({ off: false, due: 4, waiting: [], next: [], session: null });
    const link = await screen.findByRole("link", { name: "Study (4 due)" });
    expect(slot?.contains(link)).toBe(true);
  });
});
