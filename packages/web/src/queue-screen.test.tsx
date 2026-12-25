import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { moveUnit, WAYS_OUT, type HideRequest, type QueueView } from "@prg/core";
import { beforeEach, describe, expect, it } from "vitest";
import type { Api } from "./api.js";
import { App } from "./app.js";
import { areaQuestion, withCards } from "./cards.fixtures.js";
import { QueueScreen } from "./queue-screen.js";
import { queueView, unitView } from "./views.fixtures.js";

const api: Api = {
  queue: async () => queueView,
  hide: async () => {},
  unit: async () => unitView,
  act: async () => unitView,
  cardAct: async () => unitView,
  recordPage: async () => "",
};

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  document.title = "";
});

describe("QueueScreen", () => {
  it("shows the budget, range against budget, ended count, and each unit with its link, title, depth and band", () => {
    render(<QueueScreen view={{ ...queueView, closedUnits: 3 }} />);
    expect(screen.getByRole("heading", { name: "Queue" })).toBeDefined();
    expect(screen.getByText("60 minutes")).toBeDefined();
    expect(screen.getByText("20 to 40 min of 60 min")).toBeDefined();
    expect(screen.getByText("3 units ended")).toBeDefined();
    expect(screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Rotate session keys", "#unit=octo%2Fwidgets%237"],
      ["GitHub", "https://github.com/octo/widgets/pull/7"],
      ["Add retry to the sync job", "#unit=octo%2Fwidgets%239"],
      ["GitHub", "https://github.com/octo/widgets/pull/9"],
    ]);
    const [first, second] = screen.getAllByRole("listitem");
    expect(first?.textContent).toContain("octo/widgets#7");
    expect(first?.textContent).toContain("Deep");
    expect(first?.textContent).toContain("20 to 40 min");
    expect(second?.textContent).toContain("octo/widgets#9");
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

  it("shows the titles of every PR in a stack", () => {
    const stackItem = {
      ...queueView.items[0]!,
      prs: [
        { ref: { owner: "octo", repo: "widgets", number: 7 }, title: "Rotate session keys" },
        { ref: { owner: "octo", repo: "widgets", number: 8 }, title: "Use the new keys" },
        { ref: { owner: "octo", repo: "widgets", number: 10 }, title: "Clean up old key path" },
      ],
    };
    render(<QueueScreen view={{ ...queueView, items: [stackItem] }} />);
    const [row] = screen.getAllByRole("listitem");
    expect(row?.textContent).toContain("Rotate session keys");
    expect(row?.textContent).toContain("#8 Use the new keys");
    expect(row?.textContent).toContain("#10 Clean up old key path");
    expect(row?.textContent).toContain("stack of 3");
  });

  it("shows the ways out once for the units that do not fit, and not for those that fit", () => {
    const third = {
      ...queueView.items[1]!,
      id: "octo/widgets#11",
      prs: [{ ref: { owner: "octo", repo: "widgets", number: 11 }, title: "Third PR" }],
    };
    render(<QueueScreen view={{ ...queueView, items: [...queueView.items, third] }} />);
    const fitsSection = screen.getByRole("region", { name: /Fits today/ });
    const laterSection = screen.getByRole("region", { name: /Does not fit today/ });
    for (const way of WAYS_OUT) {
      expect(within(laterSection).getAllByText(way, { exact: false })).toHaveLength(1);
      expect(fitsSection.textContent).not.toContain(way);
    }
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
  it("aligns the budget block with the title, places Refresh beside the subtitle, and keeps row title weight consistent", () => {
    render(<QueueScreen view={queueView} onRefresh={() => {}} />);
    const refresh = screen.getByRole("button", { name: "Refresh" });
    const subRow = document.querySelector(".queue-sub-row");
    expect(subRow?.contains(refresh)).toBe(true);
    expect(document.querySelector(".queue-head-right")?.contains(refresh)).toBe(false);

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
    expect(await screen.findByText("2 units ended")).toBeDefined();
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
    expect(screen.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeDefined();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).toBeNull();

    window.location.hash = "#unit=octo%2Fwidgets%237";
    await screen.findByRole("heading", { name: "octo/widgets#7" });
    const wrap = screen.getByRole("switch", { name: "Wrap lines" });
    expect(wrap.getAttribute("aria-checked")).toBe("false");
    await user.click(wrap);
    expect(wrap.getAttribute("aria-checked")).toBe("true");
    expect(document.querySelector(".app-shell")?.classList.contains("is-wrap-lines")).toBe(true);
    expect(screen.getByLabelText("Diff of src/session.ts").className).toContain("diff-wrap");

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
    expect(screen.getByLabelText("Diff of src/session.ts").className).toContain("diff-wrap");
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
    expect(await screen.findByRole("heading", { name: "Queue" })).toBeDefined();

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
    await screen.findByRole("heading", { name: "Queue" });
    await user.click(screen.getByRole("button", { name: "Refresh" }));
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
