import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { END_STATE_LABELS, END_STATES, isOpen, type HunkView, type UnitAction, type UnitView } from "@prg/core";
import { describe, expect, it } from "vitest";
import type { Api } from "./api.js";
import { measureRegions, unhurriedClock } from "./layout.fixtures.js";
import { UnitScreen } from "./unit-screen.js";
import { stackView, thread, unitView } from "./views.fixtures.js";

const ID = "octo/widgets#7";
const MARKS = [
  ["I read and can explain this", "explained"],
  ["I have a gap here", "gap"],
  ["skip", "skip"],
  ["not applicable", "not_applicable"],
] as const;

type Call = ["unit", string] | ["act", string, UnitAction] | ["recordPage", string];

function fakeApi(view: UnitView, act: (action: UnitAction) => Promise<UnitView> = async () => view) {
  const calls: Call[] = [];
  const api: Api = {
    queue: () => Promise.reject(new Error("not used")),
    hide: () => Promise.reject(new Error("not used")),
    unit: async (id) => {
      calls.push(["unit", id]);
      return view;
    },
    act: (id, action) => {
      calls.push(["act", id, action]);
      return act(action);
    },
    cardAct: () => Promise.reject(new Error("not used")),
    recordPage: async (id) => {
      calls.push(["recordPage", id]);
      return "# record <img src=x>";
    },
  };
  const actions = () => calls.flatMap((call) => (call[0] === "act" ? [call[2]] : []));
  return { api, calls, actions };
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const overrideForm = () => screen.getByRole("form", { name: "Change the depth" });
const closeForm = () => screen.getByRole("form", { name: "End this unit" });

const stopButtons = () =>
  screen.getAllByRole("heading", { level: 3 }).flatMap((heading) => {
    const btn = within(heading).queryByRole("button");
    return btn && btn.hasAttribute("aria-expanded") ? [btn] : [];
  });

async function open(view: UnitView, act?: (action: UnitAction) => Promise<UnitView>) {
  const fake = fakeApi(view, act);
  measureRegions();
  render(<UnitScreen id={ID} api={fake.api} now={unhurriedClock()} />);
  await screen.findByRole("form", { name: "End this unit" });
  const stops = view.layers.some((layer) => layer.stops.length > 0);
  await waitFor(() => expect(fake.actions()).toHaveLength(stops ? 2 : 1));
  await waitFor(() => expect(button("Show the record page").getAttribute("aria-disabled")).toBeNull());
  return { ...fake, user: userEvent.setup() };
}

function markIn(path: string, view: UnitView): UnitView {
  return {
    ...view,
    openHunks: view.openHunks - 1,
    layers: view.layers.map((layer) => ({
      ...layer,
      stops: layer.stops.map((stop) => ({
        ...stop,
        hunks: stop.hunks.map((each) => (each.part.path === path ? { ...each, status: "gap" as const } : each)),
      })),
    })),
  };
}

describe("UnitScreen", () => {
  it("loads, records the opening and shows the first stop only", async () => {
    const { calls, actions, user } = await open(stackView);
    expect(calls).toEqual([
      ["unit", ID],
      ["act", ID, { action: "opened" }],
      ["act", ID, { action: "shown", pr: 7, stopId: "auth" }],
    ]);
    const [auth, rest, top] = stopButtons();
    expect([auth, rest, top].map((each) => each?.getAttribute("aria-expanded"))).toEqual(["true", "false", "false"]);
    if (!rest) throw new Error("a second stop is expected");
    await user.click(rest);
    expect(rest.getAttribute("aria-expanded")).toBe("true");
    expect(actions().at(-1)).toEqual({ action: "shown", pr: 7, stopId: "not-placed" });
    await user.click(rest);
    expect(rest.getAttribute("aria-expanded")).toBe("false");
    expect(actions()).toHaveLength(3);
  });

  it("shows the bottom pull request first and the hunks no rule placed last", async () => {
    await open(stackView);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Stack of 2 pull requests");
    expect(screen.getByText(ID)).toBeDefined();
    expect(screen.getByText("Critical · 21 to 48 min")).toBeDefined();
    const stackList = within(screen.getByRole("list", { name: "Pull requests in this stack" }));
    expect(stackList.getAllByRole("listitem").map((each) => each.textContent)).toEqual([
      "#7 · commit 0123456 GitHub",
      "#8 · commit fedcba9 GitHub",
    ]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((each) => each.textContent).slice(0, 3)).toEqual([
      "No guide",
      "Rotate session keys",
      "Use the new keys",
    ]);
    expect(screen.getAllByText("#7 · commit 0123456").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("#8 · commit fedcba9").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("heading", { level: 3 }).map((each) => each.textContent)).toEqual([
      "auth (1 hunk, 1 with no mark)",
      "Not placed by a rule (1 hunk, 1 with no mark)",
      "Threads outside the shown hunks",
      "Not placed by a rule (1 hunk, 1 with no mark)",
    ]);
    expect(screen.queryByText(/Rules say/)).toBeNull();
  });

  it("counts the hunks of a stop and those with no mark", async () => {
    const [layer] = unitView.layers;
    const [stop] = layer?.stops ?? [];
    const [hunk] = stop?.hunks ?? [];
    if (!layer || !stop || !hunk) throw new Error("a hunk is expected");
    const statuses = ["open", "gap", "skipped", "explained", "not_applicable"] as const;
    const hunks = statuses.map((status, occurrence) => ({ ...hunk, part: { ...hunk.part, occurrence }, status }));
    await open({ ...unitView, layers: [{ ...layer, stops: [{ ...stop, hunks }] }] });
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Not placed (5 hunks, 1 with no mark)");
  });

  it("shows a repeated reason once with the number of its places, which open on demand", async () => {
    const [bottom] = stackView.layers;
    if (!bottom) throw new Error("a layer is expected");
    const hit = { area: "auth", label: "Confirmed", reason: "code changed", ruleId: "a", side: "new" } as const;
    const hits = [
      { ...hit, path: "src/a.ts", line: 3 },
      { ...hit, path: "src/b.ts", line: 9, side: "old" as const },
      { ...hit, path: "src/a.ts", line: 3 },
      { ...hit, path: "src/c.ts", line: 1, label: "Possible" as const },
    ];
    await open({ ...stackView, layers: [{ ...bottom, hits }] });
    const lines = screen.getAllByText(/code changed/);
    expect(lines.map((each) => [each.tagName, each.textContent])).toEqual([
      ["SUMMARY", "auth, Confirmed: code changed (2 places)"],
      ["LI", "auth, Possible: code changed (src/c.ts, new line 1)"],
    ]);
    const details = lines[0]?.closest("details");
    expect(details?.open).toBe(false);
    expect([...(details?.querySelectorAll("li") ?? [])].map((each) => each.textContent)).toEqual([
      "src/a.ts, new line 3",
      "src/b.ts, old line 9",
    ]);
  });

  it("shows bidirectional controls from the pull request as escapes", async () => {
    const [layer] = unitView.layers;
    const [stop] = layer?.stops ?? [];
    const [hunk] = stop?.hunks ?? [];
    if (!layer || !stop || !hunk) throw new Error("a hunk is expected");
    const evil = (name: string) => `${name}\u202E`;
    const comments = thread(evil("src/t.ts"), evil("mona"), evil("body"));
    const hunks = [
      {
        ...hunk,
        part: { ...hunk.part, path: evil("src/a.ts") },
        text: `@@ -1 +1 @@\n+${evil("line")}`,
        threads: [comments],
      },
    ];
    const hits = [{ area: "auth", label: "Confirmed", reason: "r", ruleId: "a", path: evil("src/h.ts"), line: 1, side: "new" } as const];
    await open({
      ...unitView,
      depth: "Skim",
      override: { depth: "Skim", reason: evil("why") },
      layers: [{ ...layer, title: evil("title"), hits, notChecked: [evil("logo.png")], stops: [{ ...stop, hunks }] }],
    });
    expect(document.body.innerHTML).not.toContain("\u202E");
    const page = document.body.textContent ?? "";
    for (const name of ["src/a.ts", "src/t.ts", "src/h.ts", "mona", "body", "line", "why", "title", "logo.png"]) {
      expect(page).toContain(`${name}\\u202E`);
    }
  });

  it("names the unit by its own id when another of its pull requests was asked for", async () => {
    await open({ ...stackView, id: "octo/widgets#6" });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Stack of 2 pull requests");
    expect(screen.getByText("octo/widgets#6")).toBeDefined();
  });

  it("shows the rule depth and the reason of an override", async () => {
    await open({ ...stackView, depth: "Skim", override: { depth: "Skim", reason: "generated by a script" } });
    expect(screen.getByText("Rules say Critical. generated by a script")).toBeDefined();
    expect(screen.getByText("Skim (changed by you) · 21 to 48 min")).toBeDefined();
  });

  it("shows each reason, the size when it decides, and what was not checked", async () => {
    await open(stackView);
    for (const line of [
      "auth, Confirmed: session lifetime (src/session.ts, new line 12)",
      "money, Likely: price removed (src/price.ts, old line 3)",
      "ci, Possible: workflow file (.github/ci.yml, whole file)",
      "Size: 4 changed lines outside tests and generated files",
      ...(stackView.layers[0]?.notChecked ?? []),
    ]) {
      expect(screen.getByText(line)).toBeDefined();
    }
    expect(screen.queryByText(/Size: 61/)).toBeNull();
  });

  it("shows the size of a layer that also has hits when the size decides", async () => {
    const [bottom] = stackView.layers;
    if (!bottom) throw new Error("a layer is expected");
    await open({ ...stackView, layers: [{ ...bottom, sizeDecides: true }] });
    expect(screen.getByText("Size: 61 changed lines outside tests and generated files")).toBeDefined();
  });

  it.each(MARKS)("sends %s as a mark for that hunk", async (name, mark) => {
    const { actions, user } = await open(unitView);
    await user.click(button(name));
    expect(actions().at(-1)).toEqual({ action: "mark", part: unitView.layers[0]?.stops[0]?.hunks[0]?.part, mark });
  });

  it("shows the returned view and presses the button of the current status", async () => {
    const { user } = await open(unitView, async (action) =>
      action.action === "mark" ? markIn("src/session.ts", unitView) : unitView,
    );
    expect(button("I have a gap here").getAttribute("aria-pressed")).toBe("false");
    await user.click(button("I have a gap here"));
    expect(screen.getByRole("group", { name: "src/session.ts, line 1, I have a gap here" })).toBeDefined();
    expect(screen.getByText("Not explained yet: 0")).toBeDefined();
    await user.click(button("Show code"));
    expect(button("I have a gap here").getAttribute("aria-pressed")).toBe("true");
    expect(button("skip").getAttribute("aria-pressed")).toBe("false");
  });

  it("marks buttons aria-disabled and shows Saving only at the acting place while a call runs", async () => {
    let finish: (view: UnitView) => void = () => {};
    const { actions, user } = await open(unitView, (action) =>
      action.action === "mark" ? new Promise<UnitView>((resolve) => (finish = resolve)) : Promise.resolve(unitView),
    );
    await user.click(button("skip"));
    for (const [name] of MARKS) expect(button(name).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Saving…")).toBeDefined();
    const countWhileRunning = actions().length;
    await user.click(button("skip"));
    expect(actions()).toHaveLength(countWhileRunning);
    finish(unitView);
    await waitFor(() => expect(button("skip").getAttribute("aria-disabled")).toBeNull());
  });

  it("keeps the screen and shows the message of a refused action", async () => {
    const message = "This part changed on GitHub. Reload the page.";
    const { user } = await open(unitView, (action) =>
      action.action === "mark" ? Promise.reject(new Error(message)) : Promise.resolve(unitView),
    );
    await user.click(button("skip"));
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(button("skip").disabled).toBe(false);
  });

  it("shows only the message when the unit cannot be loaded", async () => {
    const { api } = fakeApi(unitView);
    render(<UnitScreen id={ID} api={{ ...api, unit: () => Promise.reject(new Error("gh is not logged in")) }} />);
    expect((await screen.findByRole("alert")).textContent).toBe("gh is not logged in");
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("sends the chosen end state and shows what is open and not checked", async () => {
    const { actions, user } = await open(stackView, async (action) =>
      action.action === "close" ? { ...stackView, endState: action.endState } : stackView,
    );
    const form = within(closeForm());
    const radios = form.getAllByRole<HTMLInputElement>("radio");
    expect(radios.map((radio) => radio.closest("label")?.textContent)).toEqual(
      END_STATES.map((state) => END_STATE_LABELS[state]),
    );
    expect(radios).toHaveLength(4);
    expect(radios.every((radio) => !radio.checked)).toBe(true);
    expect(form.getByText("Not explained yet: 3")).toBeDefined();
    expect(form.getByText("Files not checked: 1")).toBeDefined();
    expect(form.getByText("Other things not checked: 1")).toBeDefined();
    expect(form.getByRole<HTMLButtonElement>("button", { name: "End the unit" }).disabled).toBe(true);
    await user.click(form.getByRole("radio", { name: END_STATE_LABELS.open_gaps }));
    await user.click(form.getByRole("button", { name: "End the unit" }));
    expect(actions().at(-1)).toEqual({ action: "close", endState: "open_gaps" });
    expect(await screen.findByText(`Ended as: ${END_STATE_LABELS.open_gaps}`)).toBeDefined();
  });

  it("shows a single PR title only once, with its commit in the meta row", async () => {
    await open(unitView);
    expect(screen.getAllByText("Rotate session keys")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Rotate session keys");
    expect(screen.getByText("#7 · commit 0123456")).toBeDefined();
  });

  it("sends an override only with a depth and a reason that is not blank", async () => {
    const { actions, user } = await open(unitView);
    await user.click(button("Change the depth"));
    const form = within(overrideForm());
    const submit = form.getByRole<HTMLButtonElement>("button", { name: "Change the depth" });
    const reason = form.getByRole<HTMLInputElement>("textbox", { name: "Reason" });
    expect(reason.type).toBe("text");
    await user.type(reason, "only a rename");
    expect(submit.disabled).toBe(true);
    await user.click(form.getByRole("radio", { name: "Skim" }));
    expect(submit.disabled).toBe(false);
    await user.clear(reason);
    await user.type(reason, "   ");
    expect(submit.disabled).toBe(true);
    await user.clear(reason);
    await user.type(reason, "only a rename{Enter}");
    expect(actions().at(-1)).toEqual({ action: "override", depth: "Skim", reason: "only a rename" });
  });

  it("shows the record page as text", async () => {
    const { user } = await open(unitView);
    await user.click(button("Show the record page"));
    expect(await screen.findByText("# record <img src=x>")).toBeDefined();
    expect(document.querySelector("img")).toBeNull();
  });

  it("shows threads with author and body and nothing to answer them with", async () => {
    await open(stackView);
    expect(screen.getByRole("heading", { name: "Threads outside the shown hunks" })).toBeDefined();
    const lists = screen.getAllByRole("list", { name: "Review threads" });
    expect(lists.map((list) => list.textContent).join(" ")).toContain("Why shorter?");
    for (const text of ["mona", "Why shorter?", "hubot", "Unrelated note"]) expect(screen.getByText(text)).toBeDefined();
    for (const list of lists) {
      expect(within(list).queryByRole("button")).toBeNull();
      expect(within(list).queryByRole("textbox")).toBeNull();
    }
  });

  it("shows text from the repository as text, never as HTML", async () => {
    const tag = "<img src=x onerror=alert(1)>";
    const [layer] = unitView.layers;
    const [stop] = layer?.stops ?? [];
    const [first] = stop?.hunks ?? [];
    if (!layer || !stop || !first) throw new Error("a hunk is expected");
    const hunk = {
      ...first,
      part: { ...first.part, path: tag },
      text: `@@ -1 +1 @@\n+${tag}`,
      threads: [thread(tag, "mona", tag)],
    };
    await open({ ...unitView, layers: [{ ...layer, title: tag, stops: [{ ...stop, hunks: [hunk] }] }] });
    expect(screen.getByRole("heading", { level: 1, name: tag })).toBeDefined();
    expect(screen.getByRole("heading", { level: 4, name: tag })).toBeDefined();
    expect(screen.getByText(`+${tag}`)).toBeDefined();
    expect(within(screen.getByRole("list", { name: "Review threads" })).getByText(tag)).toBeDefined();
    expect(document.querySelector("img")).toBeNull();
  });

  it("opens a unit that has no hunk and can still end it", async () => {
    const [layer] = stackView.layers;
    if (!layer) throw new Error("a layer is expected");
    const { actions, user } = await open({ ...unitView, openHunks: 0, layers: [{ ...layer, stops: [], otherThreads: [] }] });
    expect(actions()).toEqual([{ action: "opened" }]);
    await user.click(screen.getByRole("radio", { name: END_STATE_LABELS.can_explain }));
    await user.click(button("End the unit"));
    expect(actions().at(-1)).toEqual({ action: "close", endState: "can_explain" });
  });

  it("can be used with the keyboard alone", async () => {
    const { actions, user } = await open(stackView);
    const tabTo = async (element: HTMLElement) => {
      for (let step = 0; step < 100 && document.activeElement !== element; step++) await user.tab();
      expect(document.activeElement).toBe(element);
    };
    const [stop] = screen.getAllByRole("button", { name: "Not placed by a rule (1 hunk, 1 with no mark)", expanded: false });
    if (!stop) throw new Error("a closed stop is expected");
    await tabTo(stop);
    await user.keyboard("{Enter}");
    expect(stop.getAttribute("aria-expanded")).toBe("true");
    await user.keyboard(" ");
    expect(stop.getAttribute("aria-expanded")).toBe("false");

    const hunkMarks = within(screen.getByRole("group", { name: "Marks for src/session.ts, line 12" }));
    for (const [index, [name, mark]] of MARKS.entries()) {
      const each = hunkMarks.getByRole<HTMLButtonElement>("button", { name });
      await tabTo(each);
      await user.keyboard(index % 2 === 0 ? "{Enter}" : " ");
      expect(actions().filter((action) => action.action === "mark").at(-1)).toMatchObject({ action: "mark", mark });
      await waitFor(() => expect(each.getAttribute("aria-disabled")).toBeNull());
    }

    await tabTo(button("Change the depth"));
    await user.keyboard("{Enter}");
    await tabTo(within(overrideForm()).getByRole("radio", { name: "Skim" }));
    await user.keyboard(" ");
    await tabTo(within(overrideForm()).getByRole("textbox", { name: "Reason" }));
    await user.keyboard("small");
    await tabTo(within(overrideForm()).getByRole("button", { name: "Change the depth" }));
    await user.keyboard("{Enter}");
    expect(actions().at(-1)).toMatchObject({ action: "override", depth: "Skim" });

    await waitFor(() => expect(button("Show the record page").getAttribute("aria-disabled")).toBeNull());
    await tabTo(within(closeForm()).getByRole("radio", { name: END_STATE_LABELS.can_explain }));
    await user.keyboard(" ");
    await tabTo(within(closeForm()).getByRole("button", { name: "End the unit" }));
    await user.keyboard(" ");
    expect(actions().at(-1)).toEqual({ action: "close", endState: "can_explain" });
  });
});

describe("the hunks of one file", () => {
  const [layer] = unitView.layers;
  const [stop] = layer!.stops;
  const [first] = stop!.hunks;
  const hunkAt = (occurrence: number, status: HunkView["status"], path = first!.part.path): HunkView => ({
    ...first!,
    part: { ...first!.part, path, occurrence },
    newRange: { start: occurrence + 1, count: 1 },
    status,
  });
  const withStops = (...stops: (readonly HunkView[])[]): UnitView => ({
    ...unitView,
    openHunks: stops.flat().filter((hunk) => isOpen(hunk.status)).length,
    layers: [{ ...layer!, stops: stops.map((hunks, index) => ({ id: `s${index}`, title: `stop ${index}`, hunks })) }],
  });
  const fileRow = () => within(screen.getByRole("group", { name: "src/session.ts, whole file" }));

  it("stand under one path behind a closed whole-file control", async () => {
    await open(withStops([hunkAt(0, "open"), hunkAt(1, "open", "src/other.ts"), hunkAt(2, "open")]));
    expect(screen.getAllByRole("heading", { level: 4 }).map((each) => each.textContent)).toEqual([
      "src/session.ts",
      "src/other.ts",
    ]);
    const toggles = screen.getAllByRole("button", { name: /^Mark the whole file/ });
    expect(toggles).toHaveLength(1);
    expect(toggles[0]?.textContent).toBe("Mark the whole file (2 with no mark)");
    expect(toggles[0]?.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("group", { name: "src/session.ts, whole file" })).toBeNull();
  });

  it.each(MARKS)("take %s together, without the hunks that have a mark", async (name, mark) => {
    const hunks = [hunkAt(0, "open"), hunkAt(1, "gap"), hunkAt(2, "skipped"), hunkAt(3, "explained"), hunkAt(4, "open")];
    const { actions, user } = await open(withStops(hunks));
    await user.click(screen.getByRole("button", { name: "Mark the whole file (2 with no mark)" }));
    const note = screen.getByText("Marks 2 hunks with no mark yet. 3 hunks with a mark: not included.");
    const group = screen.getByRole("group", { name: "src/session.ts, whole file" });
    expect(note.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    await user.click(fileRow().getByRole("button", { name }));
    expect(actions().at(-1)).toEqual({ action: "mark_parts", parts: [hunks[0]!.part, hunks[4]!.part], mark });
  });

  it("have no whole-file mark left to give when each has one", async () => {
    const { user } = await open(withStops([hunkAt(0, "gap"), hunkAt(1, "explained")]));
    await user.click(screen.getByRole("button", { name: "Mark the whole file (0 with no mark)" }));
    expect(screen.getByText("Every hunk here has a mark.")).toBeDefined();
    for (const each of fileRow().getAllByRole<HTMLButtonElement>("button")) expect(each.disabled).toBe(true);
  });

  it("say how many hunks of the file are at another stop", async () => {
    const { actions, user } = await open(withStops([hunkAt(0, "open"), hunkAt(1, "open")], [hunkAt(2, "open")]));
    await user.click(screen.getByRole("button", { name: "Mark the whole file (2 with no mark)" }));
    expect(
      screen.getByText("Marks 2 hunks with no mark yet. 1 hunk of this file at another stop: not included."),
    ).toBeDefined();
    await user.click(fileRow().getByRole("button", { name: "skip" }));
    expect(actions().filter((action) => action.action === "mark_parts").at(-1)).toMatchObject({
      parts: [{ occurrence: 0 }, { occurrence: 1 }],
    });
  });
});

describe("progress", () => {
  const link = () => screen.getByRole("link", { name: "Next with no mark" });
  const focused = (path: string) => document.activeElement?.contains(screen.getByLabelText(`Diff of ${path}`));

  it("counts the open hunks in three parts and goes from one to the next, opening closed stops", async () => {
    window.history.replaceState(null, "", "/#unit=octo%2Fwidgets%237");
    const { actions, user } = await open(stackView);
    expect(screen.getByText("3 with no mark")).toBeDefined();
    await user.click(link());
    expect(focused("src/util.ts")).toBe(true);
    expect(actions().at(-1)).toEqual({ action: "shown", pr: 7, stopId: "not-placed" });
    await user.click(link());
    expect(focused("src/use.ts")).toBe(true);
    await user.click(link());
    expect(focused("src/session.ts")).toBe(true);
    await user.click(link());
    expect(focused("src/util.ts")).toBe(true);
    expect(actions()).toHaveLength(4);
    expect(window.location.hash).toBe("#unit=octo%2Fwidgets%237");
  });

  it("goes on after the hunk that was marked last", async () => {
    const { user } = await open(stackView);
    await user.click(button("skip"));
    await waitFor(() => expect(button("Show the record page").getAttribute("aria-disabled")).toBeNull());
    expect(focused("src/util.ts")).toBe(true);
    await user.click(link());
    expect(focused("src/use.ts")).toBe(true);
  });

  it("has no link when no hunk is open", async () => {
    const [layer] = unitView.layers;
    const [stop] = layer!.stops;
    const hunks = stop!.hunks.map((hunk) => ({ ...hunk, status: "explained" as const }));
    await open({ ...unitView, openHunks: 0, layers: [{ ...layer!, stops: [{ ...stop!, hunks }] }] });
    expect(screen.getByText("0 with no mark")).toBeDefined();
    expect(screen.queryByRole("link", { name: "Next with no mark" })).toBeNull();
  });
});

describe("the page source", () => {
  it("never writes HTML from a string", () => {
    const sources = import.meta.glob<string>(["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}"], {
      query: "?raw",
      import: "default",
      eager: true,
    });
    expect(Object.keys(sources)).toContain("./unit-screen.tsx");
    for (const [name, source] of Object.entries(sources)) {
      expect(source, name).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
    }
  });
});

describe("tokens.css and unit.css", () => {
  it("keeps a long sticky alert inside the viewport and scrollable in tokens.css", () => {
    const css = readFileSync(resolve(import.meta.dirname, "tokens.css"), "utf8");
    const rule = /\n\.failure \{([^}]*)\}/.exec(css)?.[1];
    expect(rule).toContain("max-height: 30vh;");
    expect(rule).toContain("overflow: auto;");
    expect(rule).toContain("overflow-wrap: anywhere;");
  });

  it("keeps tokens only in tokens.css, deletes style.css, and leaves no dashed border on file-marks", () => {
    expect(existsSync(resolve(import.meta.dirname, "style.css"))).toBe(false);
    const unitCss = readFileSync(resolve(import.meta.dirname, "unit.css"), "utf8");
    expect(unitCss).not.toContain("--bg:");
    expect(unitCss).not.toContain("--ink:");
    expect(unitCss).not.toContain("--accent:");
    const cssFiles = readdirSync(import.meta.dirname).filter((name) => name.endsWith(".css"));
    for (const name of cssFiles) {
      const css = readFileSync(resolve(import.meta.dirname, name), "utf8");
      const fileMarksRule = /\.file-marks \{([^}]*)\}/.exec(css)?.[1] ?? "";
      expect(fileMarksRule, name).not.toContain("dashed");
    }
  });
});
