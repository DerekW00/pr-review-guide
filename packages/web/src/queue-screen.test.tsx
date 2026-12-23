import { render, screen, within } from "@testing-library/react";
import { WAYS_OUT, type QueueView } from "@prg/core";
import { beforeEach, describe, expect, it } from "vitest";
import type { Api } from "./api.js";
import { App } from "./app.js";
import { QueueScreen } from "./queue-screen.js";
import { queueView, unitView } from "./views.fixtures.js";

const api: Api = {
  queue: async () => queueView,
  unit: async () => unitView,
  act: async () => unitView,
  cardAct: async () => unitView,
  recordPage: async () => "",
};

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("QueueScreen", () => {
  it("shows the budget and each unit with its link, title, depth and band", () => {
    render(<QueueScreen view={queueView} />);
    expect(screen.getByRole("heading", { name: "Queue" })).toBeDefined();
    expect(screen.getByText("60 minutes")).toBeDefined();
    expect(screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["octo/widgets#7", "#unit=octo%2Fwidgets%237"],
      ["octo/widgets#9", "#unit=octo%2Fwidgets%239"],
    ]);
    const [first] = screen.getAllByRole("listitem");
    expect(first?.textContent).toContain("Rotate session keys");
    expect(first?.textContent).toContain("Deep");
    expect(first?.textContent).toContain("20 to 40 min");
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

  it("shows the ways out only for a unit that does not fit", () => {
    render(<QueueScreen view={queueView} />);
    const [fits, over] = screen.getAllByRole("listitem");
    if (!fits || !over) throw new Error("two units are expected");
    for (const way of WAYS_OUT) {
      expect(within(over).getByText(way, { exact: false })).toBeDefined();
      expect(fits.textContent).not.toContain(way);
    }
  });

  it("says what could not be read and that the search was incomplete", () => {
    const view: QueueView = { ...queueView, unread: 1, searchIncomplete: true };
    render(<QueueScreen view={view} />);
    expect(screen.getByText("Could not read: 1")).toBeDefined();
    expect(screen.getByText("Search incomplete: GitHub returned only part of the list")).toBeDefined();
  });

  it("says when there is no open unit and no notes are needed", () => {
    render(<QueueScreen view={{ ...queueView, items: [] }} />);
    expect(screen.getByText("No open units.")).toBeDefined();
    expect(screen.queryByText(/Could not read|Search incomplete/)).toBeNull();
  });

  it("shows a title as text, never as HTML", () => {
    const title = "<img src=x onerror=alert(1)>";
    const items = queueView.items.map((item) => ({ ...item, prs: item.prs.map((pr) => ({ ...pr, title })) }));
    render(<QueueScreen view={{ ...queueView, items }} />);
    expect(screen.getAllByText(title, { exact: false }).length).toBeGreaterThan(0);
    expect(document.querySelector("img")).toBeNull();
  });
});

describe("App", () => {
  it("says how to start the page when there is no token", () => {
    render(<App api={null} />);
    expect(screen.getByText("Start the page with prg open")).toBeDefined();
  });

  it("shows the queue, then follows a change of the address", async () => {
    render(<App api={api} />);
    expect(await screen.findByRole("heading", { name: "Queue" })).toBeDefined();
    window.location.hash = "#unit=octo%2Fwidgets%237";
    expect(await screen.findByRole("heading", { name: "octo/widgets#7" })).toBeDefined();
    window.location.hash = "";
    expect(await screen.findByRole("heading", { name: "Queue" })).toBeDefined();
  });

  it("shows the message of a failed call as an alert", async () => {
    render(<App api={{ ...api, queue: () => Promise.reject(new Error("gh is not logged in")) }} />);
    expect((await screen.findByRole("alert")).textContent).toBe("gh is not logged in");
  });
});
