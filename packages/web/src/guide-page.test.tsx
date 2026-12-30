import { CONCEPT_LABEL, MODEL_LABEL, type GuideFrame, type GuideView, type UnitView } from "@prg/core";
import { act, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { guide, guidedView, session, use, util } from "./guide.fixtures.js";
import { setRect } from "./layout.fixtures.js";
import { hunkId } from "./parts.js";
import {
  currentPath,
  hunkEl,
  idle,
  MODEL,
  media,
  openApp,
  panel,
  regionOf,
  withStatus,
} from "./unit-harness.fixtures.js";
import { stackView, WRITER } from "./views.fixtures.js";

const live: UnitView = { ...stackView, model: MODEL };
const MARK_SECTION = "I can explain this section";
const OPEN_LIFETIME = "2. Then the lifetime";
const page = () => within(screen.getByRole("region", { name: "Guide" }));
const sectionNames = () =>
  page()
    .getAllByRole("heading", { level: 3 })
    .map((each) => each.textContent)
    .filter((each) => /^\d\. /.test(each ?? ""));
const sectionOf = (name: string) => page().getByRole("region", { name });
const frame = () => act(() => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))));
const rail = () => within(screen.getByRole("complementary", { name: "Unit outline" }));
const guideDone: GuideFrame = {
  type: "done",
  cached: false,
  model: MODEL.model,
  usage: { input: 10, cacheRead: 0, cacheWrite: 0, output: 5 },
  today: { tokens: 1100, limit: 1_000_000 },
};
const guideFailed: GuideFrame = {
  type: "error",
  code: "check_failed",
  error: "The guide did not pass the check.",
  problems: ["stop 1: hunk h3 is missing"],
  usage: null,
};
const withGuideOn = (take: UnitView["guide"]) => ({
  take: (view: UnitView, action: { readonly action: string }) =>
    action.action === "refresh" && take ? { ...view, guide: take } : view,
});

describe("the unit page with an open guide", () => {
  it("opens as the guide: the summary, the first section open, the others as one line, then one closed group", async () => {
    await openApp(guidedView);
    const summary = page().getByText(guide.summary ?? "");
    const first = sectionOf("1. Start at the callers");
    expect(summary.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(sectionNames()).toEqual(["1. Start at the callers", "2. Then the lifetime"]);
    expect(screen.getByLabelText("Diff of src/use.ts")).toBeDefined();
    expect(screen.queryByLabelText("Diff of src/session.ts")).toBeNull();
    expect(screen.queryByLabelText("Diff of src/util.ts")).toBeNull();
    expect(page().getByRole("button", { name: /^Supporting changes/ }).getAttribute("aria-expanded")).toBe("false");
  });

  it("opens the supporting group, then its section by hand, and closes both with the group", async () => {
    const { user } = await openApp(guidedView);
    const group = page().getByRole("button", { name: /^Supporting changes/ });
    await user.click(group);
    expect(sectionNames()).toEqual(["1. Start at the callers", "2. Then the lifetime", "3. Rename in the helper"]);
    await user.click(page().getByRole("button", { name: "3. Rename in the helper" }));
    expect(screen.getByLabelText("Diff of src/util.ts")).toBeDefined();
    await user.click(group);
    expect(screen.queryByLabelText("Diff of src/util.ts")).toBeNull();
  });

  it("puts what to find out first, then the reason, then the diff of a section, and the concept after it", async () => {
    const { user } = await openApp(guidedView);
    const callers = within(sectionOf("1. Start at the callers"));
    const does = callers.getByText("They show what the keys are for");
    const look = callers.getByText("Each caller passes the key");
    const diff = callers.getByLabelText("Diff of src/use.ts");
    expect(look.compareDocumentPosition(does) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(does.compareDocumentPosition(diff) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(look.closest("p")?.textContent).toBe("Find out: Each caller passes the key");
    await user.click(page().getByRole("button", { name: OPEN_LIFETIME }));
    const lifetime = within(sectionOf("2. Then the lifetime"));
    const concept = lifetime.getByRole("region", { name: "Absolute expiry" });
    expect(
      lifetime.getByLabelText("Diff of src/session.ts").compareDocumentPosition(concept) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });

  it("keeps the answer to each question closed until it is asked for", async () => {
    const [first, callers, lifetime] = guide.stops;
    const cite = lifetime!.cite;
    const stops = [first!, { ...callers!, says: "The key goes in first." }, lifetime!];
    await openApp({ ...guidedView, guide: { ...guide, stops, answer: { text: "They keep their old end.", cite } } });
    const folds = [...document.querySelectorAll<HTMLDetailsElement>(".hidden-answer")];
    expect(folds.map(({ open }) => open)).toEqual([false, false, false]);
    expect(folds.map(({ textContent }) => /keep their old end|goes in first/.exec(textContent)?.[0])).toEqual([
      "keep their old end",
      "goes in first",
      "keep their old end",
    ]);
  });

  it("hides and shows all code of a section with F, and of one file with its name", async () => {
    const sibling = { ...session, part: { ...session.part, contentHash: util.part.contentHash } };
    const layers = guidedView.layers.map((layer) => ({
      ...layer,
      stops: layer.stops.map((stop) => ({ ...stop, hunks: stop.hunks.map((hunk) => (hunk === util ? sibling : hunk)) })),
    }));
    const [, callers] = guide.stops;
    const only = { ...callers!, hunks: [session.part, sibling.part, use.part] };
    const { user } = await openApp({ ...guidedView, layers, guide: { ...guide, stops: [only], concepts: [] } });
    const shown = () => screen.queryAllByLabelText(/^Diff of/).map((code) => code.getAttribute("aria-label"));
    expect(shown()).toHaveLength(3);
    await user.click(page().getByRole("button", { name: "#7 src/session.ts", expanded: true }));
    expect(shown()).toEqual(["Diff of src/use.ts"]);
    await user.keyboard("{Shift>}F{/Shift}");
    expect(shown()).toEqual([]);
    await user.keyboard("{Shift>}F{/Shift}");
    expect(shown()).toHaveLength(3);
  });

  it("goes from the summary straight to the first section, with the rules and the order in one closed line at the end", async () => {
    const { user } = await openApp(guidedView);
    const last = page().getByRole("button", { name: /^Supporting changes/ });
    const rest = page().getByText("Rules, files not checked, reading order");
    expect(last.compareDocumentPosition(rest) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(rest.closest("details")?.open).toBe(false);
    await user.click(rest);
    expect(rest.closest("details")?.open).toBe(true);
    const all = within(rest.closest("details")!);
    expect(all.getByRole("radiogroup", { name: "Reading order" })).toBeDefined();
    expect(all.getByRole("list", { name: "Not checked" })).toBeDefined();
  });

  it("gives a question the link to the line that answers it, and labels the reason as not checked", async () => {
    const [helper, callers, lifetime] = guide.stops;
    const answer = { ...callers!.cite, line: 31 };
    const why = "Stolen sessions had no end.";
    await openApp({ ...stackView, guide: { ...guide, why, stops: [helper!, { ...callers!, answer }, lifetime!] } });
    const question = within(sectionOf("1. Start at the callers")).getByText("Each caller passes the key").closest("p")!;
    expect(within(question).getByText("use.ts:31")).toBeDefined();
    expect(page().getByText(why).closest("p")?.textContent).toContain("From the PR description, not checked against the code");
  });

  it("shows no empty line to look for when an older guide has none", async () => {
    const stops = guide.stops.map((stop) => ({ ...stop, kind: "core" as const, look: null }));
    await openApp({ ...stackView, guide: { ...guide, summary: null, stops, concepts: [] } });
    expect(sectionNames()).toHaveLength(3);
    expect(page().queryByText(/^Find out/)).toBeNull();
    expect(page().queryByText("Why")).toBeNull();
    expect(page().queryByRole("button", { name: /^Supporting changes/ })).toBeNull();
  });

  it("says once that a model wrote the guide", async () => {
    await openApp(guidedView);
    expect(screen.getAllByText(MODEL_LABEL)).toHaveLength(1);
    expect(page().getByText(MODEL_LABEL)).toBeDefined();
  });

  it("starts at the first hunk of the guide with no mark, in a supporting section too", async () => {
    await openApp(withStatus(guidedView, [use.part, session.part], "explained"));
    expect(currentPath()).toBe("src/util.ts");
    expect(screen.getByLabelText("Diff of src/util.ts")).toBeDefined();
  });

  it("records a section as shown once, when the reader gets to it", async () => {
    const app = await openApp(guidedView);
    const shown = () => app.actions.filter(({ action }) => action === "guide_shown");
    await waitFor(() => expect(shown()).toEqual([{ action: "guide_shown", stopId: "g2" }]));
    await app.user.keyboard("j");
    await waitFor(() => expect(shown()).toHaveLength(2));
    expect(shown()[1]).toEqual({ action: "guide_shown", stopId: "g3" });
    await app.user.keyboard("k");
    await idle();
    expect(shown()).toHaveLength(2);
    expect(app.actions.some(({ action }) => action === "shown")).toBe(false);
  });

  it("keeps the keys: j goes through the sections in the order of the guide and opens the last group", async () => {
    const { user } = await openApp(guidedView);
    expect(currentPath()).toBe("src/use.ts");
    await user.keyboard("j");
    expect(currentPath()).toBe("src/session.ts");
    await user.keyboard("j");
    expect(currentPath()).toBe("src/util.ts");
    expect(screen.getByLabelText("Diff of src/util.ts")).toBeDefined();
  });

  it("changes to the order of the rules at the same hunk", async () => {
    const { user } = await openApp(guidedView);
    await user.keyboard("j");
    await user.click(page().getByRole("radio", { name: "Order from the rules" }));
    expect(currentPath()).toBe("src/session.ts");
    expect(page().queryByRole("region", { name: "2. Then the lifetime" })).toBeNull();
    expect(screen.getByRole("button", { name: /^auth \(/ }).getAttribute("aria-expanded")).toBe("true");
  });
});

describe("the outline and the panel of an open guide", () => {
  it("lists the numbered sections with their files and shows where the reader is", async () => {
    const { user } = await openApp(guidedView);
    const rows = () =>
      rail()
        .getAllByRole("button")
        .map((each) => `${each.textContent}${each.getAttribute("aria-current") ? " <" : ""}`);
    expect(rows()).toEqual([
      "1. Start at the callers",
      "use.ts○ <",
      "2. Then the lifetime",
      "3. Rename in the helper",
    ]);
    await user.click(rail().getByRole("button", { name: "2. Then the lifetime" }));
    expect(currentPath()).toBe("src/session.ts");
    expect(document.activeElement).toBe(sectionOf("2. Then the lifetime"));
    expect(rows()[2]).toBe("session.ts○thread <");
  });

  it("tells two files with one name in a section apart, by pull request or by folder", async () => {
    const inFolder = { ...util, part: { ...util.part, path: "lib/session.ts" } };
    const inOther = { ...use, part: { ...use.part, path: "src/session.ts" } };
    const layers = stackView.layers.map((layer) => ({
      ...layer,
      stops: layer.stops.map((stop) => ({
        ...stop,
        hunks: stop.hunks.map((hunk) => (hunk === util ? inFolder : hunk === use ? inOther : hunk)),
      })),
    }));
    const stops = [{ ...guide.stops[1]!, hunks: [session.part, inFolder.part, inOther.part] }];
    await openApp({ ...stackView, layers, guide: { ...guide, stops, concepts: [] } });
    const names = rail()
      .getAllByRole("button")
      .slice(1)
      .map((each) => each.querySelector(".outline-hunk-label")?.textContent);
    expect(names).toEqual(["#7 src/session.ts", "#7 lib/session.ts", "#8 src/session.ts"]);
  });

  it.each([1440, 390])("shows the guide text of the current section beside the code at %i px", async (width) => {
    media(width);
    const { user } = await openApp(guidedView);
    expect(panel().getByText("Each caller passes the key")).toBeDefined();
    await user.keyboard("j");
    expect(panel().queryByText("Each caller passes the key")).toBeNull();
    expect(panel().getByText(/Then the lifetime/)).toBeDefined();
  });

  it.each([1440, 390])("does not repeat the text of a section before it has left the screen at %i px", async (width) => {
    media(width);
    await openApp(guidedView);
    const text = within(sectionOf("1. Start at the callers"))
      .getByText("They show what the keys are for")
      .closest("[data-model-text]");
    if (!text) throw new Error("the section has no text");
    const shown = () => panel().queryByText("Each caller passes the key") !== null;
    for (const [top, bottom, wanted] of [
      [900, 980, false],
      [-10, 70, true],
      [100, 180, false],
      [-300, -220, true],
    ] as const) {
      setRect(text, top, bottom);
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });
      await waitFor(() => expect(shown()).toBe(wanted));
    }
  });

  it("shows no count of the unit in the outline", async () => {
    media(1440);
    await openApp(guidedView);
    expect(rail().getByRole("navigation", { name: "Sections and files" })).toBeDefined();
    expect(rail().queryByText(/with no mark/)).toBeNull();
  });

  it("holds the marks of the dock behind one button, above the row that the button stands in", async () => {
    media(390);
    const app = await openApp(guidedView);
    const marks = () => panel().queryByRole("group", { name: /^Marks for/ });
    const toggle = panel().getByRole("button", { name: "Mark" });
    expect(marks()).toBeNull();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await app.user.dblClick(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const opened = marks();
    if (!opened) throw new Error("the marks are closed");
    expect(opened.id).toBe(toggle.getAttribute("aria-controls"));
    expect(opened.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    await app.user.click(within(opened).getByRole("button", { name: /I have a gap/ }));
    expect(app.marks()).toEqual([{ action: "mark", part: use.part, mark: "gap" }]);
    await idle();
    expect(marks()).not.toBeNull();
    await app.user.click(toggle);
    expect(marks()).toBeNull();
  });

  it("keeps the marks of the dock open in the order of the rules, and closed for a unit that has ended", async () => {
    media(390);
    const app = await openApp(stackView);
    expect(panel().getByRole("group", { name: /^Marks for/ })).toBeDefined();
    expect(panel().queryByRole("button", { name: "Mark" })).toBeNull();
    app.unmount();
    await openApp({ ...guidedView, endState: "can_explain" });
    expect(panel().queryByRole("button", { name: "Mark" })).toBeNull();
  });

  it("names the section on the reading line while the current hunk is out of view", async () => {
    const { user } = await openApp(guidedView);
    await user.click(page().getByRole("button", { name: OPEN_LIFETIME }));
    await user.click(hunkEl(use));
    setRect(regionOf(use), -900, -200);
    setRect(sectionOf("1. Start at the callers"), -1200, -150);
    setRect(regionOf(session), 700, 1000);
    setRect(sectionOf("2. Then the lifetime"), 60, 1000);
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    await waitFor(() => expect(panel().getByText(/Then the lifetime/)).toBeDefined());
  });
});

describe("the mark of a whole section", () => {
  it("marks only the hunks of the section with no mark and can be undone", async () => {
    const both: GuideView = {
      ...guide,
      concepts: [],
      stops: [{ ...guide.stops[1]!, hunks: [use.part, session.part, util.part] }],
    };
    const app = await openApp(withStatus({ ...stackView, guide: both }, [session.part], "gap"));
    await app.user.click(page().getByRole("button", { name: MARK_SECTION }));
    expect(app.marks()).toEqual([{ action: "mark_parts", parts: [use.part, util.part], mark: "explained" }]);
    await idle();
    expect(panel().getByText("Marked 2 hunks in section 1")).toBeDefined();
    expect(page().queryByRole("button", { name: MARK_SECTION })).toBeNull();
    await app.user.click(panel().getByRole("button", { name: "Undo" }));
    expect(app.undone()).toEqual([{ action: "withdraw", parts: [use.part, util.part] }]);
    await idle();
    expect(panel().getByText("Taken back: 2 hunks in section 1, now no mark")).toBeDefined();
  });

  it("sends nothing while another mark is saved, and nothing right after the page moved by itself", async () => {
    let at = 0;
    const app = await openApp(guidedView, { slow: ["mark"], now: () => at });
    await app.user.click(page().getByRole("button", { name: OPEN_LIFETIME }));
    await app.user.click(hunkEl(use));
    await app.user.keyboard("1");
    await app.user.click(within(sectionOf("2. Then the lifetime")).getByRole("button", { name: MARK_SECTION }));
    expect(app.marks()).toHaveLength(1);
    await app.next();
    await app.user.click(within(sectionOf("2. Then the lifetime")).getByRole("button", { name: MARK_SECTION }));
    expect(app.marks()).toHaveLength(1);
    expect(panel().getByText(/^This section is marked\./)).toBeDefined();
    await frame();
    at = 2000;
    await app.user.click(within(sectionOf("2. Then the lifetime")).getByRole("button", { name: MARK_SECTION }));
    expect(app.marks()).toHaveLength(2);
  });

  it("is not offered for a closed section or a unit that has ended", async () => {
    const app = await openApp(guidedView);
    expect(page().getAllByRole("button", { name: MARK_SECTION })).toHaveLength(1);
    await app.user.click(page().getByRole("button", { name: OPEN_LIFETIME }));
    expect(page().getAllByRole("button", { name: MARK_SECTION })).toHaveLength(2);
    await app.user.click(page().getByRole("button", { name: "1. Start at the callers" }));
    expect(page().getAllByRole("button", { name: MARK_SECTION })).toHaveLength(1);
    app.unmount();
    await openApp({ ...guidedView, endState: "can_explain" });
    expect(page().queryByRole("button", { name: MARK_SECTION })).toBeNull();
  });
});

describe("a concept", () => {
  it("asks its question first and shows the answer only on request, with the points before the explanation", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const { user } = await openApp(guidedView);
    expect(page().queryByRole("list", { name: "Concepts in this change" })).toBeNull();
    await user.click(page().getByRole("button", { name: OPEN_LIFETIME }));
    const block = page().getByRole("region", { name: "Absolute expiry" });
    const concept = within(block);
    const explains = "A session has a fixed end. It fails when a clock is wrong.";
    const answer = ["Open sessions keep their old end", CONCEPT_LABEL, explains, "In this change"];
    expect(concept.getByText("Who notices when the end moves?")).toBeDefined();
    expect(concept.getByText("Answer in your head first.")).toBeDefined();
    for (const text of answer) expect(concept.queryByText(text)).toBeNull();
    const show = concept.getByRole("button", { name: "Show the answer" });
    expect(show.getAttribute("aria-expanded")).toBe("false");
    await user.click(show);
    expect(show.getAttribute("aria-expanded")).toBe("true");
    expect(concept.getAllByRole("listitem").map((each) => each.textContent)).toEqual([
      "Open sessions keep their old end",
      "New sessions get the short one",
    ]);
    const places = answer.map((text) => (block.textContent ?? "").indexOf(text));
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(places[0]).toBeGreaterThan(0);
    expect(concept.queryByRole("textbox")).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("has a chip that goes to the cited line and points it out", async () => {
    const { user } = await openApp(guidedView);
    await user.click(page().getByRole("button", { name: OPEN_LIFETIME }));
    const concept = within(page().getByRole("region", { name: "Absolute expiry" }));
    await user.click(concept.getByRole("button", { name: "Show the answer" }));
    await user.click(hunkEl(use));
    expect(currentPath()).toBe("src/use.ts");
    await user.click(concept.getByRole("button", { name: "session.ts:12" }));
    expect(currentPath()).toBe("src/session.ts");
    const cited = hunkEl(session).querySelectorAll(".is-cited");
    expect([...cited].map((each) => each.querySelector(".diff-code")?.textContent)).toEqual(["+const ttl = 30;"]);
  });
});

describe("a unit with no valid guide", () => {
  it("starts to write one when it opens, shows the progress and keeps the hunks in the order of the rules", async () => {
    const app = await openApp(live);
    expect(app.guides.map(({ body }) => JSON.parse(body))).toEqual([
      { ref: live.id, regenerate: false, automatic: true, writer: WRITER.choice },
    ]);
    await app.guides[0]!.send({ type: "progress", phase: "writing", chars: 420 });
    const progress = screen.getByText("Writing the guide…");
    expect(progress.compareDocumentPosition(hunkEl(session)) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(screen.getByRole("button", { name: /^auth \(/ })).toBeDefined();
  });

  it("does the same for an outdated and for an unreadable guide, and not for an open one", async () => {
    for (const [state, count] of [
      [{ state: "outdated" }, 1],
      [{ state: "unreadable" }, 1],
      [guide, 0],
    ] as const) {
      const app = await openApp({ ...live, guide: state });
      expect(app.guides).toHaveLength(count);
      app.unmount();
    }
  });

  it("becomes the guide when it is there", async () => {
    const app = await openApp(live, withGuideOn(guide));
    await app.guides[0]!.send(guideDone);
    await app.guides[0]!.end();
    await idle();
    expect(sectionNames()).toEqual(["1. Start at the callers", "2. Then the lifetime"]);
    expect(currentPath()).toBe("src/use.ts");
    expect(page().getByRole("button", { name: "Write it again" })).toBeDefined();
    expect(app.guides).toHaveLength(1);
  });

  it("keeps the hunk of a reader who has scrolled when the guide comes", async () => {
    const app = await openApp(live, withGuideOn(guide));
    await app.user.keyboard("jj");
    await app.user.keyboard("k");
    expect(currentPath()).toBe("src/util.ts");
    vi.spyOn(window, "scrollY", "get").mockReturnValue(800);
    vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    await app.guides[0]!.send(guideDone);
    await app.guides[0]!.end();
    await idle();
    expect(currentPath()).toBe("src/util.ts");
    expect(screen.getByLabelText("Diff of src/util.ts")).toBeDefined();
  });

  it("does not mark a hunk that the arriving guide put under the key", async () => {
    let at = 0;
    const app = await openApp(live, { ...withGuideOn(guide), now: () => at });
    at = 5000;
    await app.guides[0]!.send(guideDone);
    await app.guides[0]!.end();
    await idle();
    await app.user.keyboard("1");
    expect(app.marks()).toEqual([]);
    await frame();
    at = 6000;
    await app.user.keyboard("1");
    expect(app.marks()).toHaveLength(1);
  });

  it("starts once in strict mode and not again after a mark", async () => {
    const app = await openApp(live, { wrapper: StrictMode });
    expect(app.guides).toHaveLength(1);
    await app.user.keyboard("1");
    await idle();
    expect(app.guides).toHaveLength(1);
  });

  it("stays stopped after Stop, on this page and after a visit to the queue", async () => {
    const app = await openApp(live);
    await app.user.click(screen.getByRole("button", { name: "Stop" }));
    expect(app.guides[0]!.signal?.aborted).toBe(true);
    expect(await screen.findByText("Stopped.", { selector: ".live-stopped" })).toBeDefined();
    await app.user.keyboard("1");
    await idle();
    await app.queue();
    await app.back();
    expect(app.guides).toHaveLength(1);
    expect(screen.getByText("Stopped.", { selector: ".live-stopped" })).toBeDefined();
    await app.user.click(screen.getByRole("button", { name: "Write guide with Claude" }));
    expect(app.guides).toHaveLength(2);
  });

  it("stays stopped after the page is loaded again, until the reader starts it", async () => {
    const first = await openApp(live);
    await first.user.click(screen.getByRole("button", { name: "Stop" }));
    await screen.findByText("Stopped.", { selector: ".live-stopped" });
    first.unmount();
    const again = await openApp(live);
    expect(again.guides).toHaveLength(0);
    expect(screen.getByText("Stopped.", { selector: ".live-stopped" })).toBeDefined();
    await again.user.click(screen.getByRole("button", { name: "Write guide with Claude" }));
    expect(again.guides).toHaveLength(1);
    again.unmount();
    expect((await openApp(live)).guides).toHaveLength(1);
  });

  it("says that it failed, does not try again by itself and keeps the reason after a visit to the queue", async () => {
    const app = await openApp(live);
    await app.guides[0]!.send(guideFailed);
    await app.guides[0]!.end();
    expect(screen.getByText("stop 1: hunk h3 is missing")).toBeDefined();
    await app.queue();
    await app.back();
    expect(app.guides).toHaveLength(1);
    expect(screen.getByText("The guide did not pass the check.", { selector: ".live-error-text" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Write guide with Claude" })).toBeDefined();
  });

  it("starts again for new commits", async () => {
    const app = await openApp(live, {
      take: (view, action) =>
        action.action === "mark"
          ? { ...view, layers: view.layers.map((layer) => ({ ...layer, commit: `f${layer.commit.slice(1)}` })) }
          : view,
    });
    await app.guides[0]!.send(guideFailed);
    await app.guides[0]!.end();
    await app.user.keyboard("1");
    await idle();
    await waitFor(() => expect(app.guides).toHaveLength(2));
  });

  it("only stops to follow when the reader leaves, and follows the same guide after the way back", async () => {
    const app = await openApp(live, withGuideOn(guide));
    await app.queue();
    expect(app.guides[0]!.signal?.aborted).toBe(true);
    expect(app.stops).toEqual([]);
    await app.back();
    expect(app.guides).toHaveLength(2);
    expect(JSON.parse(app.guides[1]!.body)).toMatchObject({ automatic: true });
    await app.guides[1]!.send(guideDone);
    await app.guides[1]!.end();
    await idle();
    expect(sectionNames()).toHaveLength(2);
  });

  it("asks prg to end the guide only on Stop, and a click asks for a new one", async () => {
    const app = await openApp(live);
    await app.user.click(screen.getByRole("button", { name: "Stop" }));
    expect(app.stops.map((body) => JSON.parse(body))).toEqual([{ ref: live.id }]);
    await app.user.click(screen.getByRole("button", { name: "Write guide with Claude" }));
    expect(JSON.parse(app.guides[1]?.body ?? "null")).toEqual({ ref: live.id, regenerate: false, writer: WRITER.choice });
  });

  it("does not say that it was stopped when prg did not take the stop", async () => {
    const app = await openApp(live, { stopStatus: 500 });
    await app.user.click(screen.getByRole("button", { name: "Stop" }));
    expect(
      await screen.findByText("prg did not answer to Stop. The guide may still be written.", {
        selector: ".live-error-text",
      }),
    ).toBeDefined();
    await idle();
    expect(screen.queryByText("Stopped.", { selector: ".live-stopped" })).toBeNull();
  });

  it("says that it was stopped when another page stopped it, and stays stopped", async () => {
    const app = await openApp(live);
    await app.guides[0]!.send({ type: "stopped" });
    await app.guides[0]!.end();
    expect(screen.getByText("Stopped.", { selector: ".live-stopped" })).toBeDefined();
    expect(app.stops).toEqual([]);
    app.unmount();
    expect((await openApp(live)).guides).toHaveLength(0);
  });

  it("says that it waits while prg writes the guide of another unit", async () => {
    const app = await openApp(live);
    await app.guides[0]!.send({ type: "progress", phase: "waiting", chars: 0 });
    expect(screen.getByText("Waiting for the guide of another unit…")).toBeDefined();
  });

  it("starts nothing for a unit that has ended", async () => {
    const app = await openApp({ ...live, endState: "can_explain" });
    expect(app.guides).toHaveLength(0);
    await app.user.click(screen.getByRole("button", { name: "Write guide with Claude" }));
    expect(app.guides).toHaveLength(1);
  });

  it("starts nothing for a unit with no hunks", async () => {
    const app = await openApp({ ...live, layers: [], openHunks: 0, model: { ...MODEL, hunks: 0 } });
    expect(app.guides).toHaveLength(0);
  });
});

describe("a unit with no model route", () => {
  it("says so in one box that names the setting, then shows the order of the rules", async () => {
    const app = await openApp({ ...stackView, settingsFile: "/tmp/settings.json" });
    const box = screen.getByRole("region", { name: "No guide" });
    expect(box.textContent).toContain("add this line to settings.json and reload");
    expect(box.textContent).toContain(
      "It sends the changed code and the PR description to your writer. The default is Claude on your plan sign-in.",
    );
    expect(box.textContent).toContain("To pay with an API key, write api instead of cli.");
    expect(within(box).getByText("Where is this file?").closest("details")?.open).toBe(false);
    expect(within(box).getByText('"modelRoute": { "octo/widgets": "cli" }')).toBeDefined();
    expect(box.compareDocumentPosition(hunkEl(session)) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(screen.getByRole("button", { name: /^auth \(/ })).toBeDefined();
    expect(app.guides).toHaveLength(0);
    expect(document.getElementById(hunkId(session.part))).not.toBeNull();
  });

  it("names the settings file that prg reads", async () => {
    await openApp({ ...stackView, settingsFile: "/tmp/other\u202E/settings.json" });
    const box = screen.getByRole("region", { name: "No guide" });
    expect(within(box).getByText("/tmp/other\\u202E/settings.json")).toBeDefined();
    expect(box.textContent).not.toContain("~/.config");
  });

  it("does not say that the route is off when the settings do not say so", async () => {
    await openApp(stackView);
    const box = screen.getByRole("region", { name: "No guide" });
    expect(box.textContent).toContain("prg cannot use a model for this unit now.");
    expect(box.textContent).not.toContain("modelRoute");
  });

  it("shows no box when an imported guide is open", async () => {
    await openApp(guidedView);
    expect(screen.queryByRole("region", { name: "No guide" })).toBeNull();
  });

  it("ignores a stale guide_shown response that resolves after a mark", async () => {
    const app = await openApp(guidedView, {
      slow: ["guide_shown"],
      take: (view, action) =>
        action.action === "guide_shown"
          ? guidedView
          : action.action === "mark"
            ? withStatus(view, [action.part], action.mark === "skip" ? "skipped" : action.mark)
            : view,
    });
    await app.user.click(page().getByRole("button", { name: OPEN_LIFETIME }));
    await app.user.click(hunkEl(use));
    await app.user.keyboard("1");
    await idle();
    expect(app.marks()).toEqual([{ action: "mark", part: use.part, mark: "explained" }]);
    await app.next();
    await idle();
    expect(within(hunkEl(use)).getByText("I can explain this")).toBeDefined();
  });
});
