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

function show(about: AboutView = aboutView) {
  const context = fakeContext();
  const page = render(<ContextBlock unitId="octo/widgets#7" about={about} api={context.api} />);
  return {
    ...context,
    ...page,
    user: userEvent.setup(),
    change: (next: AboutView) =>
      page.rerender(<ContextBlock unitId="octo/widgets#7" about={next} api={context.api} />),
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
  "prg does not send the description or this output to a model. It cannot see what your command does.";

const detailsOf = (summary: string) =>
  [...document.querySelectorAll("details")].find((each) => each.querySelector("summary")?.textContent === summary);

describe("the description", () => {
  it("shows the preview under its label and the whole text only after Show all", async () => {
    const left = { comments: 1, images: 2, html: 0 };
    const { user } = show({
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
    expect(screen.getByText(label(7, "mona"))).toBeTruthy();
    expect(screen.getByText("2 images, 1 HTML comment not shown")).toBeTruthy();
    expect(screen.queryByText("First part and the rest")).toBeNull();
    const all = screen.getByRole("button", { name: "Show all" });
    expect(all.getAttribute("aria-expanded")).toBe("false");
    await user.click(all);
    expect(screen.getByText("First part and the rest")).toBeTruthy();
    expect(screen.queryByText("First part")).toBeNull();
  });

  it("offers no Show all when the preview is the whole text", () => {
    show();
    expect(screen.queryByRole("button", { name: "Show all" })).toBeNull();
    expect(screen.getByRole("listitem").textContent).toBe("Shorten the lifetime");
  });

  it("says that a pull request has no description", () => {
    show({ ...aboutView, descriptions: [{ pr: 7, author: "mona", preview: null, full: null }] });
    expect(screen.getByText("This pull request has no description.")).toBeTruthy();
    expect(screen.queryByText(/opened by/)).toBeNull();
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

  it("asks once, then opens the first two sections and closes the others and the notes", async () => {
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
    expect(detailsOf("Why as of 2 h ago")?.open).toBe(true);
    expect(detailsOf("Uses")?.open).toBe(true);
    expect(detailsOf("Project")?.open).toBe(false);
    expect(detailsOf("Notes (1)")?.open).toBe(false);
    expect(
      screen.getByText("From your context command notes · tracker. prg did not write or check it. It may include model text."),
    ).toBeTruthy();
    expect(screen.getByText(NOT_SENT)).toBeTruthy();
    const link = screen.getByRole("link", { name: "open" });
    expect([link.getAttribute("href"), link.getAttribute("target"), link.getAttribute("rel")]).toEqual([
      "https://example.com/4",
      "_blank",
      "noreferrer",
    ]);
    expect(link.closest("li")?.textContent).toContain("example.com");

    change({ ...aboutView, command: { state: "set", name: "notes", key: "key-1" } });
    expect(calls).toHaveLength(1);
  });

  it("gives one closed line when the reader has scrolled before the answer", async () => {
    vi.spyOn(window, "scrollY", "get").mockReturnValue(400);
    const { call } = show();
    await call().answer(ok([section("Why"), section("Uses")]));
    expect(detailsOf("Context is ready (2 sections)")?.open).toBe(false);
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
    expect(screen.queryByRole("button", { name: "Run again" })).toBeNull();
    expect(screen.getByText("Why item")).toBeTruthy();
    expect(document.activeElement).not.toBe(document.body);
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
    const { call, container, user } = show({
      descriptions: [{ pr: 7, author: bidi, preview: body(markup, { cut: true }), full: body(long) }],
      folders: [{ path: `${bidi}/${markup}`, files: 1, newFiles: 0 }],
      moreFolders: 0,
      command: { state: "set", name: bidi, key: "key-1" },
    });
    expect(screen.getByText(markup)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Show all" }));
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
