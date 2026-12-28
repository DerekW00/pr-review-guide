import type { AboutView, BodyView, CommandAnswer, ContextSection, UnitView } from "@prg/core";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Api } from "./api.js";
import { App } from "./app.js";
import { createContextApi, type ContextApi } from "./context-api.js";
import { ContextBlock } from "./context-block.js";
import { guide } from "./guide.fixtures.js";
import { openApp } from "./unit-harness.fixtures.js";
import { aboutView, queueView, unitView } from "./views.fixtures.js";

interface Call {
  readonly id: string;
  readonly again: boolean;
  readonly signal: AbortSignal;
  readonly answer: (answer: CommandAnswer) => Promise<void>;
  readonly fail: (error: Error) => Promise<void>;
}

function fakeContext() {
  const calls: Call[] = [];
  const api: ContextApi = {
    context: (id, again, signal) =>
      new Promise((resolve, reject) => {
        calls.push({
          id,
          again,
          signal,
          answer: (answer) => act(async () => resolve(answer)),
          fail: (error) => act(async () => reject(error)),
        });
      }),
  };
  const call = (index = calls.length - 1) => {
    const found = calls[index];
    if (!found) throw new Error("no context request");
    return found;
  };
  return { api, calls, call };
}

function show(about: AboutView = aboutView, hasGuide = false) {
  const context = fakeContext();
  const block = (next: AboutView) => (
    <ContextBlock unitId="octo/widgets#7" about={next} api={context.api} hasGuide={hasGuide} />
  );
  const page = render(block(about));
  return {
    ...context,
    ...page,
    user: userEvent.setup(),
    change: (next: AboutView) => page.rerender(block(next)),
  };
}

const region = () => screen.getByRole("region", { name: "About this change" });

function body(text: string, more: Partial<BodyView> = {}): BodyView {
  return { blocks: [{ kind: "text", text }], left: { comments: 0, images: 0, html: 0 }, cut: false, ...more };
}

function section(title: string, text = `${title} item`): ContextSection {
  return { title, source: `${title} source`, items: [{ text, links: [] }] };
}

function ok(sections: readonly ContextSection[], notes: readonly string[] = [], key = "key-1"): CommandAnswer {
  return { state: "ok", key, sections, notes };
}

const label = (pr: number, login: string) =>
  `Description of #${pr}, opened by ${login}. A person, an agent or a bot may have written it. prg did not check it against the code.`;

const NOT_SENT =
  "prg does not send this output to a model. A guide request sends the description. prg cannot see what your command does.";

const detailsOf = (summary: string) =>
  [...document.querySelectorAll("details")].find((each) => each.querySelector("summary")?.textContent === summary);

const disclosure = () => {
  const found = document.querySelector<HTMLDetailsElement>("details.about-more");
  if (!found) throw new Error("no disclosure");
  return found;
};

const summary = () => disclosure().querySelector("summary");

const excerpt = () => summary()?.querySelector(".about-excerpt-text")?.textContent ?? "";

const chip = () => summary()?.querySelector(".about-chip")?.textContent ?? null;

const SHORT_LABEL = "From the pull request. prg did not check it.";

describe("the description", () => {
  it("shows an excerpt, and keeps the whole text and its label in a closed disclosure", () => {
    const left = { comments: 1, images: 2, html: 0 };
    show({
      ...aboutView,
      descriptions: [
        {
          pr: 7,
          author: "mona",
          preview: body("First part", { left, cut: true }),
          full: body("First part and the rest", { left }),
        },
      ],
    });
    expect([excerpt(), chip()]).toEqual(["First part…", "Asking notes…"]);
    expect(disclosure().open).toBe(false);
    expect(within(disclosure()).getByText(SHORT_LABEL)).toBeTruthy();
    expect(within(disclosure()).getByText(label(7, "mona"))).toBeTruthy();
    expect(within(disclosure()).getByText("First part and the rest")).toBeTruthy();
    expect(within(disclosure()).getByText("2 images, 1 HTML comment not shown")).toBeTruthy();
  });

  it.each([
    ["with a guide", true, 120],
    ["without a guide", false, 200],
  ])("cuts the first line on a word edge %s", (_name, hasGuide, chars) => {
    const long = body("abcd ".repeat(60).trim());
    show({ ...aboutView, descriptions: [{ pr: 7, author: "mona", preview: long, full: long }] }, hasGuide);
    expect(excerpt()).toBe(`${"abcd ".repeat(Math.floor((chars + 1) / 5)).trim()}…`);
  });

  it("keeps the first line at 45 words or fewer", () => {
    const long = body("a ".repeat(90).trim());
    show({ ...aboutView, descriptions: [{ pr: 7, author: "mona", preview: long, full: long }] });
    const first = excerpt();
    expect(first.split(" ")).toHaveLength(44);
    expect(first.endsWith("…")).toBe(true);
  });

  it("adds no mark to a description that fits the line", () => {
    show();
    expect(excerpt()).toBe("Why Sessions stay open too long on shared machines. Shorten the lifetime");
  });

  it("keeps only the label, one excerpt and one chip in the closed row", async () => {
    const { call } = show({
      ...aboutView,
      descriptions: [7, 8].map((pr) => ({ pr, author: null, preview: body(`part ${pr}`), full: null })),
    });
    await call().answer({ state: "failed", key: "key-1", reason: "exit", detail: "no index" });
    expect([...(summary()?.children ?? [])].map((each) => each.textContent)).toEqual([
      "About this change",
      "#7 part 7+ 1 more",
      "notes failed",
    ]);
    expect([...region().children].map((each) => each.className)).toEqual(["sr-only", "about-more"]);
  });

  it("has no chip when the settings name no command", () => {
    show({ ...aboutView, command: { state: "none" } });
    expect(chip()).toBeNull();
  });

  it("shows the bottom pull request of a stack and counts the others", () => {
    show({
      ...aboutView,
      descriptions: [7, 8, 9, 10, 11].map((pr) => ({ pr, author: null, preview: body(`part ${pr}`), full: null })),
    });
    expect(excerpt()).toBe("#7 part 7");
    expect(summary()?.textContent).toContain("+ 4 more");
    expect(within(disclosure()).getAllByText(/^Description of #/)).toHaveLength(5);
  });

  it("says that a pull request has no description", () => {
    show({ ...aboutView, descriptions: [{ pr: 7, author: "mona", preview: null, full: null }] });
    expect(excerpt()).toBe("No description.");
    expect(within(disclosure()).getByText("This pull request has no description.")).toBeTruthy();
    expect(screen.queryByText(/opened by/)).toBeNull();
  });

  it("says that text was cut", () => {
    show({
      ...aboutView,
      descriptions: [{ pr: 7, author: "mona", preview: body("First", { cut: true }), full: body("All", { cut: true }) }],
    });
    expect(within(disclosure()).getByText("The rest of the description is not shown.")).toBeTruthy();
  });

  it("says that a description of comments only has no text", () => {
    const empty: BodyView = { blocks: [], left: { comments: 1, images: 0, html: 0 }, cut: false };
    show({ ...aboutView, descriptions: [{ pr: 7, author: "mona", preview: empty, full: empty }] });
    expect(excerpt()).toBe("The description of this pull request has no text.");
    expect(within(disclosure()).getAllByText("The description of this pull request has no text.")).toHaveLength(2);
    expect(screen.getByText("1 HTML comment not shown")).toBeTruthy();
    expect(screen.queryByText(/opened by/)).toBeNull();
  });

  it("numbers the line of a stack that has no description", () => {
    show({
      ...aboutView,
      descriptions: [
        { pr: 7, author: "mona", preview: null, full: null },
        { pr: 8, author: "mona", preview: body("top"), full: body("top") },
      ],
    });
    expect(excerpt()).toBe("#7 No description.");
    expect(within(disclosure()).getByText("#7 This pull request has no description.")).toBeTruthy();
  });

  it("marks a numbered item so that it gets no bullet", () => {
    const text: BodyView = {
      blocks: [
        { kind: "item", text: "1. build", depth: 0 },
        { kind: "item", text: "ship", depth: 0 },
      ],
      left: { comments: 0, images: 0, html: 0 },
      cut: false,
    };
    show({ ...aboutView, descriptions: [{ pr: 7, author: "mona", preview: text, full: text }] });
    expect(screen.getAllByRole("listitem").map((each) => each.hasAttribute("data-numbered"))).toEqual([true, false]);
  });

  it("keeps the order of a stack, the bottom first", () => {
    show({
      ...aboutView,
      descriptions: [
        { pr: 7, author: "mona", preview: body("bottom"), full: body("bottom") },
        { pr: 8, author: null, preview: body("top"), full: body("top") },
      ],
    });
    expect(screen.getAllByText(/^Description of #/).map((each) => each.textContent)).toEqual([
      label(7, "mona"),
      "Description of #8. A person, an agent or a bot may have written it. prg did not check it against the code.",
    ]);
  });
});

describe("the changed folders", () => {
  it("shows four folders and keeps the rest closed", async () => {
    const { user } = show({
      ...aboutView,
      folders: [
        { path: "packages/a/src", files: 8, newFiles: 6 },
        { path: "apps/b", files: 2, newFiles: 0 },
        { path: "", files: 1, newFiles: 0 },
        { path: "docs", files: 1, newFiles: 1 },
        { path: "tools", files: 3, newFiles: 0 },
      ],
      moreFolders: 2,
    });
    const line = () => screen.getByText("Changed folders").closest("p")?.textContent;
    expect(line()).toContain("packages/a/src 8 files (6 new) · apps/b 2 files · top folder 1 file · docs 1 file (1 new)");
    expect(line()).not.toContain("tools");
    expect(line()).toContain("2 more folders not listed");
    await user.click(screen.getByRole("button", { name: "Show 1 more folder" }));
    expect(line()).toContain("tools 3 files");
    await user.click(screen.getByRole("button", { name: "Show fewer folders" }));
    expect(line()).not.toContain("tools");
  });
});

describe("the context command", () => {
  it("is absent and not asked when the settings name none", () => {
    const { calls } = show({ ...aboutView, command: { state: "none" } });
    expect(calls).toHaveLength(0);
    expect(region().textContent).not.toContain("command");
  });

  it.each([
    ["two_entries", /two context commands/],
    ["other_repository", /another repository/],
  ] as const)("says in one line why the command is refused: %s", (reason, line) => {
    const { calls } = show({ ...aboutView, command: { state: "refused", reason } });
    expect(screen.getByText(line)).toBeTruthy();
    expect(calls).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Run again" })).toBeNull();
  });

  it("asks once, then lists the sections closed by their titles", async () => {
    const { call, calls, change } = show();
    expect(screen.getByText("Asking notes…")).toBeTruthy();
    expect(call()).toMatchObject({ id: "octo/widgets#7", again: false });
    const linked: ContextSection = {
      title: "Why",
      source: "tracker",
      asOf: "2 h ago",
      items: [{ text: "Ticket 4", links: [{ label: "open", url: "https://example.com/4", host: "example.com" }] }],
    };
    await call().answer(ok([linked, section("Uses"), section("Project")], ["index is 3 commits behind main"]));

    expect(screen.queryByText("Asking notes…")).toBeNull();
    expect(chip()).toBe("notes: 3 sections");
    expect(disclosure().open).toBe(false);
    for (const title of ["Why", "Uses", "Project", "Notes (1)"]) expect(detailsOf(title)?.open).toBe(false);
    expect(screen.getByText("As of 2 h ago")).toBeTruthy();
    expect(
      screen.getByText("From your context command notes · tracker. prg did not write or check it. It may include model text."),
    ).toBeTruthy();
    expect(screen.getByText(NOT_SENT)).toBeTruthy();
    const link = screen.getByRole("link", { name: "open", hidden: true });
    expect([link.getAttribute("href"), link.getAttribute("target"), link.getAttribute("rel")]).toEqual([
      "https://example.com/4",
      "_blank",
      "noreferrer",
    ]);
    expect(link.closest("li")?.textContent).toContain("example.com");

    change({ ...aboutView, command: { state: "set", name: "notes", key: "key-1" } });
    expect(calls).toHaveLength(1);
  });

  it("runs again from inside the disclosure and keeps the sections meanwhile", async () => {
    const { call, user } = show();
    await call().answer(ok([section("Why")]));
    await user.click(screen.getByRole("heading", { name: "About this change" }));
    expect(disclosure().open).toBe(true);
    await user.click(screen.getByRole("button", { name: "Run again" }));
    expect(call().again).toBe(true);
    expect(screen.getByText("Asking notes…")).toBeTruthy();
    expect(screen.getByText("Why item")).toBeTruthy();
    await call().fail(new Error("gone"));
    expect(screen.getByText("Your context command notes did not answer: gone").closest("details")).toBe(disclosure());
    expect(chip()).toBe("notes failed");
    expect(screen.queryByText("Why item")).toBeNull();
    expect(document.activeElement).toBe(summary());
  });

  it("keeps a long failure line whole inside, and short in the closed row", async () => {
    const { call } = show();
    await call().answer({ state: "failed", key: "key-1", reason: "exit", detail: "no ".repeat(100) });
    expect(within(disclosure()).getByText(/did not answer/).textContent?.trim().split(" ")).toHaveLength(112);
    expect(chip()).toBe("notes failed");
  });

  it("shows a failure in one line and runs again, once at a time", async () => {
    const { call, calls, user } = show();
    await call().answer({ state: "failed", key: "key-1", reason: "exit", detail: "no index" });
    expect(screen.getByText("Your context command notes did not answer: it ended with an error. no index")).toBeTruthy();
    expect(screen.queryByText(NOT_SENT)).toBeNull();

    const again = screen.getByRole("button", { name: "Run again" });
    await user.click(again);
    expect(call().again).toBe(true);
    expect(again.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Asking notes…")).toBeTruthy();
    await user.click(again);
    expect(calls).toHaveLength(2);

    await call().answer(ok([section("Why")]));
    expect(screen.queryByText(/did not answer/)).toBeNull();
    expect(screen.getByText("Why item")).toBeTruthy();
    expect(document.activeElement).not.toBe(document.body);
  });

  it.each([
    ["not_found", "the program was not found"],
    ["timeout", "it took too long"],
    ["too_large", "it printed too much"],
    ["bad_output", "its output could not be read"],
  ] as const)("names the reason of a failure: %s", async (reason, words) => {
    const { call } = show();
    await call().answer({ state: "failed", key: "key-1", reason, detail: "detail" });
    expect(screen.getByText(`Your context command notes did not answer: ${words}. detail`)).toBeTruthy();
  });

  it("says that the command returned no sections", async () => {
    const { call } = show();
    await call().answer(ok([]));
    expect(screen.getByText("Your context command notes returned no sections.")).toBeTruthy();
  });

  it("announces each state of the command in one status line", async () => {
    const { call, user } = show();
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Running notes.");
    await call().answer({ state: "failed", key: "key-1", reason: "exit", detail: "no index" });
    expect(status.textContent).toBe("No answer from notes.");
    await user.click(screen.getByRole("button", { name: "Run again" }));
    expect(status.textContent).toBe("Running notes.");
    await call().answer(ok([section("Why")]));
    expect(screen.getByRole("status")).toBe(status);
    expect(status.textContent).toBe("notes returned 1 section.");
  });

  it("moves focus to the answer after Run again without scrolling", async () => {
    const { call, user } = show();
    await call().answer({ state: "failed", key: "key-1", reason: "exit", detail: "no index" });
    await user.click(screen.getByRole("button", { name: "Run again" }));
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    await call().answer(ok([section("Why")]));
    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
    expect(document.activeElement).toBe(summary());
    focus.mockRestore();
  });

  it("leaves focus where the reader put it", async () => {
    const { call, user } = show({ ...aboutView, folders: Array.from({ length: 5 }, (_, at) => ({ path: `d${at}`, files: 1, newFiles: 0 })) });
    await call().answer({ state: "failed", key: "key-1", reason: "exit", detail: "no index" });
    await user.click(screen.getByRole("button", { name: "Run again" }));
    const other = screen.getByRole("button", { name: "Show 1 more folder" });
    other.focus();
    await call().answer(ok([section("Why")]));
    expect(document.activeElement).toBe(other);
  });

  it("shows the error of a refused request and offers to run again", async () => {
    const { call } = show();
    await call().fail(new Error("The unit is not loaded"));
    expect(screen.getByText("Your context command notes did not answer: The unit is not loaded")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Run again" })).toBeTruthy();
  });

  it("drops an answer for another key", async () => {
    const { call } = show();
    await call().answer(ok([section("Old")], [], "key-0"));
    expect(screen.queryByText("Old item")).toBeNull();
    expect(screen.getByText("The unit changed while notes ran. Reload the page.")).toBeTruthy();
    expect(chip()).toBe("Reload the page");
  });

  it("asks again when the key changes and drops the late answer to the old one", async () => {
    const { call, calls, change } = show();
    change({ ...aboutView, command: { state: "set", name: "notes", key: "key-2" } });
    expect(calls).toHaveLength(2);
    expect(call(0).signal.aborted).toBe(true);
    await call(0).answer(ok([section("Old")]));
    expect(screen.queryByText("Old item")).toBeNull();
    expect(screen.getByText("Asking notes…")).toBeTruthy();
    await call(1).answer(ok([section("New")], [], "key-2"));
    expect(screen.getByText("New item")).toBeTruthy();
  });
});

describe("text from outside", () => {
  it("renders markup, bidi controls and a very long description as text", async () => {
    const markup = '<img src="https://example.com/x.png" onerror="alert(1)">';
    const bidi = "a\u202Eb";
    const long = "x".repeat(20_000);
    const { call, container } = show({
      descriptions: [{ pr: 7, author: bidi, preview: body(markup, { cut: true }), full: body(long) }],
      folders: [{ path: `${bidi}/${markup}`, files: 1, newFiles: 0 }],
      moreFolders: 0,
      command: { state: "set", name: bidi, key: "key-1" },
    });
    expect(screen.getByText(`${markup}…`)).toBeTruthy();
    expect(screen.getByText(long)).toBeTruthy();
    await call().answer(
      ok(
        [
          {
            title: bidi,
            source: bidi,
            asOf: bidi,
            items: [{ text: `${markup} ${bidi}`, links: [{ label: bidi, url: "https://example.com/", host: bidi }] }],
          },
        ],
        [bidi],
      ),
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).not.toContain("\u202E");
    expect(container.textContent).toContain("a\\u202Eb");
  });
});

describe("a failure with text from outside", () => {
  const bidi = "a\u202Eb";

  it("escapes bidi controls in the detail of a failure", async () => {
    const { call, container } = show();
    await call().answer({ state: "failed", key: "key-1", reason: "exit", detail: bidi });
    expect(container.textContent).toContain("a\\u202Eb");
    expect(container.textContent).not.toContain("\u202E");
  });

  it("escapes bidi controls in the error of a refused request", async () => {
    const { call, container } = show();
    await call().fail(new Error(bidi));
    expect(container.textContent).toContain("a\\u202Eb");
    expect(container.textContent).not.toContain("\u202E");
  });
});

describe("on the unit page", () => {
  const headings = () => screen.getAllByRole("heading").map((each) => each.textContent);

  it.each([
    ["without a guide", unitView, "src/session.ts"],
    ["with a guide", { ...unitView, guide }, "Guide"],
  ])("sits between the unit header and what follows, %s", async (_name, view: UnitView, next) => {
    await openApp({ ...view, about: { ...aboutView, command: { state: "none" } } });
    const found = headings();
    const at = found.indexOf("About this change");
    expect(found.indexOf("Rotate session keys")).toBeLessThan(at);
    expect(found.indexOf(next)).toBeGreaterThan(at);
  });

  it("asks through the context the app was given", async () => {
    const context = fakeContext();
    const view: UnitView = { ...unitView, about: aboutView };
    const unused = () => Promise.reject(new Error("not used"));
    const api: Api = {
      queue: async () => queueView,
      hide: unused,
      unit: async () => view,
      act: async () => view,
      cardAct: unused,
      time: async () => null,
      readingTime: async () => {},
      recordPage: unused,
    };
    window.history.replaceState(null, "", "/#unit=octo%2Fwidgets%237");
    render(<App api={api} context={context.api} />);
    expect(await within(await screen.findByRole("region", { name: "About this change" })).findByText("Asking notes…"))
      .toBeTruthy();
    expect(context.call().id).toBe("octo/widgets#7");
  });
});

describe("createContextApi", () => {
  it("asks the local server with the token and the abort signal", async () => {
    const answer = ok([]);
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(answer)));
    const { signal } = new AbortController();
    expect(await createContextApi("secret", fetcher).context("octo/widgets#7", true, signal)).toEqual(answer);
    expect(fetcher).toHaveBeenCalledWith("/api/unit/context?ref=octo%2Fwidgets%237&again=1", {
      headers: { "x-prg-token": "secret" },
      signal,
    });
  });
});
