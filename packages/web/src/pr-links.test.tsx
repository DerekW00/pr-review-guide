import { fireEvent, render, screen } from "@testing-library/react";
import { githubPrUrl, linearReviewUrl, type PrLinks, type PrRef, type UnitView } from "@prg/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PrLinkList } from "./pr-link-list.js";
import { QueueScreen } from "./queue-screen.js";
import { openApp } from "./unit-harness.fixtures.js";
import { queueView, stackView } from "./views.fixtures.js";

function linksOf(ref: PrRef): PrLinks {
  return { github: githubPrUrl(ref), linear: linearReviewUrl(ref) };
}

const [bottom, top] = [7, 8].map((number) => linksOf({ owner: "octo", repo: "widgets", number }));

const view: UnitView = {
  ...stackView,
  layers: stackView.layers.map((layer) =>
    layer.ref.number === 8 ? { ...layer, links: linksOf(layer.ref) } : layer,
  ),
};

function anchor(name: string): [string | null, string | null, string | null] {
  const link = screen.getByRole("link", { name });
  return [link.getAttribute("href"), link.getAttribute("target"), link.getAttribute("rel")];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("pull request links on the unit page", () => {
  it("shows the links of each pull request of a stack", async () => {
    await openApp(view);
    expect(anchor("Open #7 on GitHub")).toEqual([bottom?.github, "_blank", "noreferrer"]);
    expect(anchor("Open #8 on GitHub")).toEqual([top?.github, "_blank", "noreferrer"]);
    expect(anchor("Open the Linear review of #8")).toEqual([top?.linear, "_blank", "noreferrer"]);
    expect(screen.queryByRole("link", { name: "Open the Linear review of #7" })).toBeNull();
  });

  it("opens the pull request of the current hunk with g and l", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const { user } = await openApp(view);

    await user.keyboard("gl");
    expect(opened.mock.calls).toEqual([[bottom?.github, "_blank", "noopener,noreferrer"]]);

    opened.mockClear();
    await user.keyboard("jjgl");
    expect(opened.mock.calls).toEqual([
      [top?.github, "_blank", "noopener,noreferrer"],
      [top?.linear, "_blank", "noopener,noreferrer"],
    ]);

    opened.mockClear();
    fireEvent.keyDown(document.body, { key: "g", repeat: true });
    const field = document.body.appendChild(document.createElement("textarea"));
    fireEvent.keyDown(field, { key: "g" });
    fireEvent.keyDown(field, { key: "l" });
    field.remove();
    expect(opened).not.toHaveBeenCalled();
  });
});

describe("pull request links on the queue page", () => {
  it("opens a new tab without opening the unit, and ignores the second click of a double click", () => {
    window.history.replaceState(null, "", "/");
    render(<QueueScreen view={queueView} />);
    const link = screen.getByRole("link", { name: "Open #7 on GitHub" });
    expect(anchor("Open #7 on GitHub")).toEqual(["https://github.com/octo/widgets/pull/7", "_blank", "noreferrer"]);

    const title = screen.getByRole("link", { name: "Rotate session keys" });
    const openedUnit = vi.fn();
    title.addEventListener("click", openedUnit);
    expect(fireEvent.click(link, { detail: 1 })).toBe(true);
    expect(fireEvent.click(link, { detail: 2 })).toBe(false);
    expect(openedUnit).not.toHaveBeenCalled();
  });
});

describe("hostile names", () => {
  it.each(["//evil.test", "javascript:alert(1)", "a@evil.test"])("stay on the expected hosts for %s", (name) => {
    render(<PrLinkList number={1} links={linksOf({ owner: name, repo: name, number: 1 })} />);
    const hosts = screen.getAllByRole("link").map((link) => {
      const url = new URL(link.getAttribute("href") ?? "");
      return [url.protocol, url.host];
    });
    expect(hosts).toEqual([
      ["https:", "github.com"],
      ["https:", "linear.review"],
    ]);
  });
});
