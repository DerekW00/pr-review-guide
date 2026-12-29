import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { QueueView, StudyAction, UnitView } from "@prg/core";
import { beforeEach, describe, expect, it } from "vitest";
import type { Api } from "./api.js";
import { App } from "./app.js";
import { cardText, compareCard, glanceCard } from "./cards.fixtures.js";
import { codeLines } from "./layout.fixtures.js";
import { isStudy, STUDY_HASH, takeToken } from "./location.js";
import { createStudyApi, type StudyApi } from "./study-api.js";
import { StudyPage } from "./study-page.js";
import {
  caseItem,
  caseLine,
  itemLine,
  NEW_COMMIT,
  ownItem,
  ownLine,
  reply,
  reveal,
  running,
  scripted,
  startView,
} from "./study.fixtures.js";
import { unitView } from "./views.fixtures.js";

const SESSION = "2026-12-25-1";
const EXTRA = "Extra practice. This does not move the card forward: meetings count only on your own changes.";
const CHANGED = "This PR has changed since the case was written. The code below is from the commit in the case.";
const DONE = "Answer and points recorded.";
const QUESTION = compareCard.question;
const CASE_QUESTION = "Another user sends this id. What do they get?";

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

const queueView: QueueView = { items: [], hidden: [], unread: 0, searchIncomplete: false, askedUnread: false, closedUnits: 0 };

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

const pageText = () => document.body.textContent ?? "";
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const noButton = (name: string) => screen.queryByRole("button", { name });
const heading = (name: string) => screen.findByRole("heading", { name });
const field = (name: string) => screen.getByRole<HTMLTextAreaElement>("textbox", { name });
const boxes = () => screen.queryAllByRole<HTMLInputElement>("checkbox");

function noVerdict() {
  expect(pageText()).not.toMatch(/learned|LGTM|score|streak|\d\s*%/i);
}

function open(study: StudyApi) {
  render(<StudyPage study={study} />);
  return userEvent.setup();
}

async function tabTo(user: ReturnType<typeof userEvent.setup>, element: HTMLElement) {
  for (let step = 0; step < 100 && document.activeElement !== element; step++) await user.tab();
  expect(document.activeElement).toBe(element);
}

async function focused(name: string) {
  const found = await heading(name);
  await waitFor(() => expect(document.activeElement).toBe(found));
}

const two = running([itemLine(ownLine), itemLine(caseLine)]);
const firstDone = running([itemLine(ownLine, "done", DONE), itemLine(caseLine)]);

describe("the address of the study screen", () => {
  it("is read, and kept when the token is taken", () => {
    expect(isStudy(STUDY_HASH)).toBe(true);
    expect(isStudy("#token=abc&study")).toBe(true);
    expect(isStudy("#unit=octo%2Fstudy%231")).toBe(false);
    window.history.replaceState(null, "", "/#token=abc&study");
    expect(takeToken(window)).toBe("abc");
    expect(window.location.hash).toBe("#study");
  });

  it.each([
    ["", "Queue"],
    ["#study", "Study"],
    ["#unit=octo%2Fwidgets%237&study", "octo/widgets#7"],
  ])("shows the screen of %j", async (hash, name) => {
    window.history.replaceState(null, "", `/${hash}`);
    render(<App api={api} study={scripted(startView).study} />);
    expect(await screen.findByRole("heading", { level: 1, name })).toBeDefined();
  });
});

describe("the link on the queue", () => {
  it.each([2, 0])("names %i due", async (due) => {
    render(<App api={api} study={scripted({ ...startView, due }).study} />);
    const link = await screen.findByRole("link", { name: `Study (${due} due)` });
    expect(link.getAttribute("href")).toBe("#study");
  });

  it("is plain when the study view cannot be read", async () => {
    render(<App api={api} study={{ ...scripted(startView).study, view: () => Promise.reject(new Error("no")) }} />);
    expect(await screen.findByRole("link", { name: "Study" })).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not hold back the queue", async () => {
    render(<App api={api} study={{ ...scripted(startView).study, view: () => new Promise(() => {}) }} />);
    expect(await heading("Queue")).toBeDefined();
    expect(screen.queryByRole("link", { name: /Study/ })).toBeNull();
  });

  it("is absent without a study desk", async () => {
    render(<App api={api} />);
    expect(await heading("Queue")).toBeDefined();
    expect(screen.queryByRole("link", { name: /Study/ })).toBeNull();
  });
});

describe("createStudyApi", () => {
  it("sends the token, and the words in the body only", async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const fetcher = (async (path: string, init?: RequestInit) => {
      calls.push([path, init]);
      return new Response("{}");
    }) as typeof fetch;
    const study = createStudyApi("t0k", fetcher);
    const action: StudyAction = { action: "answer_case", session: SESSION, item: 1, words: "nothing" };
    await study.view();
    await study.act(action);
    expect(calls.map(([path]) => path)).toEqual(["/api/study", "/api/study/actions"]);
    expect(calls[0]?.[1]?.headers).toEqual({ "x-prg-token": "t0k" });
    expect(calls[1]?.[1]?.method).toBe("POST");
    expect(calls[1]?.[1]?.body).toBe(JSON.stringify({ action }));
  });
});

describe("the start screen", () => {
  it("lists the planned items, gives waiting cards a heading, and sends nothing before the button", async () => {
    const { study, sent } = scripted({ ...startView, waiting: ["A card. Due since 2026-12-20."] });
    open(study);
    expect(await screen.findByText("Up to 2 items, about 10 minutes.")).toBeDefined();
    for (const line of [ownLine, caseLine]) {
      expect(screen.getByText(line.title)).toBeDefined();
      expect(screen.getByText(line.place)).toBeDefined();
      expect(screen.getByText(line.reason)).toBeDefined();
    }
    expect(screen.getByRole("heading", { name: "Waiting" })).toBeDefined();
    expect(screen.getByText("A card. Due since 2026-12-20.")).toBeDefined();
    expect(button("Start the session")).toBeDefined();
    expect(sent).toEqual([]);
    noVerdict();
  });

  it.each([
    [{ next: [], waiting: [] }, "Nothing is due, and no new card or case is left."],
    [{ next: [], waiting: ["A card."] }, "No item can be shown now."],
    [{ next: [], off: true }, "Teaching is off in the settings, so there is nothing to study."],
  ])("says why there is nothing: %j", async (over, text) => {
    open(scripted({ ...startView, ...over }).study);
    expect(await screen.findByText(text)).toBeDefined();
    expect(noButton("Start the session")).toBeNull();
    noVerdict();
  });

  it("shows a failed load with Try again and Dismiss, and names a stopped server", async () => {
    let calls = 0;
    const study: StudyApi = {
      ...scripted(startView).study,
      view: () => {
        calls++;
        if (calls === 1) return Promise.reject(new Error("the study log is broken"));
        if (calls === 2) return Promise.reject(new TypeError("Failed to fetch"));
        return Promise.resolve(startView);
      },
    };
    const user = open(study);
    expect((await screen.findByRole("alert")).textContent).toBe("the study log is broken");
    await user.click(button("Dismiss"));
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(button("Try again"));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "The prg server does not answer. Start it again with prg open.",
    );
    await user.click(button("Try again"));
    expect(await screen.findByRole("button", { name: "Start the session" })).toBeDefined();
  });
});

describe("the link back to the queue", () => {
  const link = () => screen.getByRole("link", { name: "Queue" });

  function standsFirst() {
    expect(link().getAttribute("href")).toBe("#");
    const title = screen.getByRole("heading", { level: 1, name: "Study" });
    expect(link().compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  }

  it("is there while the page loads", () => {
    open({ ...scripted(startView).study, view: () => new Promise(() => {}) });
    expect(screen.getByText("Loading…")).toBeDefined();
    standsFirst();
  });

  it("is there after a failed load", async () => {
    open({ ...scripted(startView).study, view: () => Promise.reject(new Error("broken")) });
    await screen.findByRole("alert");
    standsFirst();
  });

  it.each([
    ["the start screen", startView, "Up to 2 items, about 10 minutes."],
    ["teaching off", { ...startView, off: true }, "Teaching is off in the settings, so there is nothing to study."],
    ["an item", two, compareCard.title],
    ["the end screen", running([itemLine(ownLine, "done", DONE)], true), "What was done"],
  ] as const)("is there on %s", async (_, view, text) => {
    open(scripted(view, [reply(two, ownItem())]).study);
    expect(await screen.findByText(text)).toBeDefined();
    standsFirst();
  });
});

describe("a session", () => {
  it("runs by keyboard alone", async () => {
    const marked = { state: "marked", points: cardText.points, outcome: "Meeting 2 of 3 recorded." } as const;
    const caseDone = `${DONE} Extra practice: no card moved forward.`;
    const over = running([itemLine(ownLine, "done", DONE), itemLine(caseLine, "done", caseDone)], true);
    const { study, sent } = scripted(startView, [
      reply(two),
      reply(two, ownItem()),
      reply(running([itemLine(ownLine, "answered"), itemLine(caseLine)]), ownItem({ state: "answered", points: cardText.points }, "answered")),
      reply(firstDone, ownItem(marked, "done")),
      reply(firstDone, caseItem()),
      reply(firstDone, caseItem({ reveal }, "answered")),
      reply(over, caseItem({ reveal }, "done")),
      reply(over),
    ]);
    const user = open(study);

    await screen.findByRole("button", { name: "Start the session" });
    await tabTo(user, button("Start the session"));
    await user.keyboard("{Enter}");
    await focused("Item 1 of 2");

    await screen.findByRole("textbox", { name: QUESTION });
    await tabTo(user, field(QUESTION));
    await user.keyboard("both lose the error");
    await tabTo(user, button("Save the answer"));
    await user.keyboard("{Enter}");
    await screen.findByRole("button", { name: "Save the points" });
    for (const box of boxes()) {
      await tabTo(user, box);
      await user.keyboard(" ");
    }
    await tabTo(user, button("Save the points"));
    await user.keyboard("{Enter}");
    await screen.findByRole("button", { name: "Next item" });
    await tabTo(user, button("Next item"));
    await user.keyboard("{Enter}");
    await focused("Item 2 of 2");

    await screen.findByRole("textbox", { name: CASE_QUESTION });
    await tabTo(user, field(CASE_QUESTION));
    await user.keyboard("any note");
    await tabTo(user, button("Save the answer"));
    await user.keyboard("{Enter}");
    await screen.findByRole("button", { name: "Save the points" });
    const [first] = boxes();
    if (!first) throw new Error("a point is expected");
    await tabTo(user, first);
    await user.keyboard(" ");
    await tabTo(user, button("Save the points"));
    await user.keyboard("{Enter}");
    await screen.findByRole("button", { name: "See what was done" });
    expect(screen.getByText(caseDone)).toBeDefined();
    await tabTo(user, button("See what was done"));
    await user.keyboard("{Enter}");
    await focused("What was done");

    const at = (item: number) => ({ session: SESSION, item });
    const card = compareCard.card;
    expect(sent).toEqual([
      { action: "start" },
      { action: "show", ...at(0) },
      { action: "step", ...at(0), step: { action: "answer_card", card, words: "both lose the error" } },
      { action: "step", ...at(0), step: { action: "self_mark", card, ticked: ["a", "b", "c"] } },
      { action: "show", ...at(1) },
      { action: "answer_case", ...at(1), words: "any note" },
      { action: "mark_case", ...at(1), ticked: ["a"] },
      { action: "end", session: SESSION },
    ]);
    expect(screen.getByText(ownLine.title)).toBeDefined();
    expect(screen.getByText(ownLine.place)).toBeDefined();
    expect(screen.getByText(DONE)).toBeDefined();
    expect(screen.getByText(caseDone)).toBeDefined();
    expect(screen.getByRole("link", { name: "Back to the queue" }).getAttribute("href")).toBe("#");
    expect(noButton("Start another session")).toBeNull();
    noVerdict();
  });

  it("starts at the first item that is not settled after a reload", async () => {
    const { study, sent } = scripted(firstDone, [reply(firstDone, caseItem())]);
    open(study);
    expect(await screen.findByText(EXTRA)).toBeDefined();
    expect(screen.getByRole("heading", { name: "Item 2 of 2" })).toBeDefined();
    expect(screen.getByText(caseLine.reason)).toBeDefined();
    expect(sent).toEqual([{ action: "show", session: SESSION, item: 1 }]);
  });

  it("goes to the end when the session was ended elsewhere, and not to an item that takes nothing", async () => {
    const over = running([itemLine(ownLine, "done", DONE), itemLine(caseLine)], true);
    const { study, sent } = scripted(two, [reply(firstDone, ownItem({ state: "marked" }, "done")), reply(over, caseItem())]);
    const user = open(study);
    await user.click(await screen.findByRole("button", { name: "Next item" }));
    await focused("What was done");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(noButton("Skip this item")).toBeNull();
    expect(sent).toHaveLength(2);
  });

  it("asks for the same item again after its first read failed", async () => {
    const { study, sent } = scripted(two, [new Error("gh is not signed in"), reply(two, ownItem())]);
    const user = open(study);
    expect((await screen.findByRole("alert")).textContent).toBe("gh is not signed in");
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("textbox", { name: QUESTION })).toBeDefined();
    expect(noButton("Try again")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    const show = { action: "show", session: SESSION, item: 0 };
    expect(sent).toEqual([show, show]);
  });

  it("asks once more before ending when items remain, and can be cancelled or confirmed", async () => {
    const over = running([itemLine(ownLine), itemLine(caseLine)], true, [caseLine]);
    const { study, sent } = scripted(two, [reply(two, ownItem()), reply(over), reply(two), reply(two, ownItem())]);
    const user = open(study);
    await screen.findByRole("textbox", { name: QUESTION });
    await user.click(button("End the session"));
    expect(sent.map((action) => action.action)).toEqual(["show"]);
    expect(button("End the session now")).toBeDefined();
    await user.click(button("Keep studying"));
    expect(noButton("End the session now")).toBeNull();

    await user.click(button("End the session"));
    await user.click(button("End the session now"));
    expect(await heading("What was done")).toBeDefined();
    expect(screen.getAllByText("Not reached.")).toHaveLength(2);
    await user.click(button("Start another session"));
    expect(await screen.findByRole("textbox", { name: QUESTION })).toBeDefined();
    expect(sent.map((action) => action.action)).toEqual(["show", "end", "start", "show"]);
  });

  it("ends directly without asking again when no items remain and no draft has text", async () => {
    const allSettled = running([itemLine(ownLine, "done", DONE), itemLine(caseLine, "done", DONE)]);
    const over = running([itemLine(ownLine, "done", DONE), itemLine(caseLine, "done", DONE)], true);
    const { study, sent } = scripted(two, [
      reply(allSettled, ownItem({ state: "marked", points: cardText.points }, "done")),
      reply(over),
    ]);
    const user = open(study);
    await screen.findByRole("button", { name: "End the session" });
    await user.click(button("End the session"));
    expect(await heading("What was done")).toBeDefined();
    expect(sent.map((action) => action.action)).toEqual(["show", "end"]);
  });

  it("mentions unsaved text when ending with a non-empty draft", async () => {
    const { study } = scripted(two, [reply(two, ownItem())]);
    const user = open(study);
    await user.type(await screen.findByRole("textbox", { name: QUESTION }), "draft note");
    await user.click(button("End the session"));
    expect(screen.getByText(/unsaved text/)).toBeDefined();
  });

  it("clears session drafts after ending so starting a new session has no stale draft warning", async () => {
    const over = running([itemLine(ownLine), itemLine(caseLine)], true, [caseLine]);
    const { study } = scripted(two, [
      reply(two, ownItem()),
      reply(over),
      reply(two),
      reply(two, ownItem()),
    ]);
    const user = open(study);
    await user.type(await screen.findByRole("textbox", { name: QUESTION }), "stale note");
    await user.click(button("End the session"));
    await user.click(button("End the session now"));
    expect(await heading("What was done")).toBeDefined();
    await user.click(button("Start another session"));
    expect((await screen.findByRole<HTMLTextAreaElement>("textbox", { name: QUESTION })).value).toBe("");
  });

  it("warns about unsaved draft when points are ticked even without typed text", async () => {
    const answered = ownItem({ state: "answered", points: cardText.points }, "answered");
    const { study } = scripted(two, [reply(two, answered)]);
    const user = open(study);
    const box = (await screen.findAllByRole("checkbox"))[0]!;
    await user.click(box);
    await user.click(button("End the session"));
    expect(screen.getByText(/unsaved text/)).toBeDefined();
  });

  it("shows what was done when the session of today is over", async () => {
    const { study, sent } = scripted(running([itemLine(ownLine, "done", DONE)], true));
    open(study);
    expect(await heading("What was done")).toBeDefined();
    expect(sent).toEqual([]);
  });

  it("says that teaching is off instead of showing an item of a running session", async () => {
    const { study, sent } = scripted({ ...two, off: true });
    open(study);
    expect(await screen.findByText("Teaching is off in the settings, so there is nothing to study.")).toBeDefined();
    expect(sent).toEqual([]);
  });

  it("keeps the typed words, keeps focus on the control, and shows a dismissible alert when a step is refused", async () => {
    const message = "This item cannot take that step now. Reload the page.";
    const { study } = scripted(two, [reply(two, ownItem()), new Error(message)]);
    const user = open(study);
    await user.type(await screen.findByRole("textbox", { name: QUESTION }), "kept words");
    const save = button("Save the answer");
    await user.click(save);
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(field(QUESTION).value).toBe("kept words");
    expect(document.activeElement).toBe(save);
    await user.click(button("Dismiss"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("marks only the acting button as Saving…, uses aria-disabled, ignores repeat clicks, and makes the field readOnly", async () => {
    const { study, sent } = scripted(two, [reply(two, ownItem()), new Promise(() => {})]);
    const user = open(study);
    const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: QUESTION });
    await user.type(box, "words");
    await user.click(button("Save the answer"));
    const acting = button("Saving…");
    expect(acting.disabled).toBe(false);
    expect(acting.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(acting);
    expect(box.readOnly).toBe(true);
    await user.type(box, " more");
    expect(box.value).toBe("words");
    await user.click(acting);
    expect(sent).toHaveLength(2);
    expect(button("End the session").getAttribute("aria-disabled")).toBe("true");
    for (const each of screen.getAllByRole<HTMLButtonElement>("button")) {
      expect(each.disabled || each.getAttribute("aria-disabled") === "true").toBe(true);
    }
  });

  it("moves focus to the replacement heading or result when a control disappears", async () => {
    const answered = ownItem({ state: "answered", points: cardText.points }, "answered");
    const opened = ownItem({ state: "answered", points: cardText.points, full: cardText }, "answered");
    const marked = ownItem({ state: "marked", points: cardText.points, full: cardText }, "done");
    const { study } = scripted(two, [
      reply(two, ownItem()),
      reply(running([itemLine(ownLine, "answered"), itemLine(caseLine)]), answered),
      reply(running([itemLine(ownLine, "answered"), itemLine(caseLine)]), opened),
      reply(firstDone, marked),
    ]);
    const user = open(study);
    await user.type(await screen.findByRole("textbox", { name: QUESTION }), "both lose it");
    await user.click(button("Save the answer"));
    const pointsGroup = await screen.findByRole("group", { name: "Which points did your answer cover?" });
    await waitFor(() => expect(document.activeElement).toBe(pointsGroup));

    await user.click(button("Open the card"));
    const problemHeading = await screen.findByRole("heading", { name: "Problem and solution" });
    await waitFor(() => expect(document.activeElement).toBe(problemHeading));

    await user.click(button("Save the points"));
    const fact = await screen.findByText(DONE);
    await waitFor(() => expect(document.activeElement).toBe(fact));
  });

  it("keeps points checkboxes unchanged and shows Saving… only on Save the points while saving", async () => {
    const { study, sent } = scripted(firstDone, [
      reply(firstDone, caseItem({ reveal }, "answered")),
      new Promise(() => {}),
    ]);
    const user = open(study);
    await screen.findByRole("button", { name: "Save the points" });
    const [firstBox] = boxes();
    if (!firstBox) throw new Error("a checkbox is expected");
    await user.click(firstBox);
    expect(firstBox.checked).toBe(true);

    await user.click(button("Save the points"));
    const saving = button("Saving…");
    expect(saving.getAttribute("aria-disabled")).toBe("true");
    expect(saving.disabled).toBe(false);
    expect(firstBox.getAttribute("aria-disabled")).toBe("true");
    await user.click(firstBox);
    expect(firstBox.checked).toBe(true);
    await user.click(saving);
    expect(sent).toHaveLength(2);
    expect(button("Skip this item").getAttribute("aria-disabled")).toBe("true");
  });

  it("moves focus to the fact when an item is skipped or a case answer is saved", async () => {
    const skipped = running([itemLine(ownLine, "done", DONE), itemLine(caseLine, "skipped", "Skipped.")], true);
    const { study } = scripted(firstDone, [
      reply(firstDone, caseItem()),
      reply(firstDone, caseItem({ reveal }, "answered")),
      reply(skipped, caseItem({ reveal }, "skipped")),
    ]);
    const user = open(study);
    await user.type(await screen.findByRole("textbox", { name: CASE_QUESTION }), "any answer");
    await user.click(button("Save the answer"));
    const recorded = await screen.findByText("Answer recorded.");
    await waitFor(() => expect(document.activeElement).toBe(recorded));

    await user.click(button("Skip this item"));
    const fact = await screen.findByText("Skipped.");
    await waitFor(() => expect(document.activeElement).toBe(fact));
  });

  it("keeps study drafts in memory when leaving Study and returning via App", async () => {
    const { study } = scripted(firstDone, [reply(firstDone, caseItem()), reply(firstDone, caseItem())]);
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/#study");
    render(<App api={api} study={study} />);
    expect(document.title).toBe("Study — prg");
    const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: CASE_QUESTION });
    await user.type(box, "remembered draft");

    window.location.hash = "";
    expect(await screen.findByRole("heading", { name: "Queue" })).toBeDefined();

    window.location.hash = "#study";
    const restored = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: CASE_QUESTION });
    expect(restored.value).toBe("remembered draft");
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
  });

  it("offers to skip an unread item, then goes on", async () => {
    const gone = "The code is no longer available.";
    const skipped = running([itemLine(ownLine, "skipped", "Not shown: the code is no longer available."), itemLine(caseLine)]);
    const unread = { kind: "unread", index: 0, state: "open", text: gone } as const;
    const { study, sent } = scripted(two, [
      reply(two, unread),
      reply(skipped, { ...unread, state: "skipped" }),
      reply(skipped, caseItem()),
    ]);
    const user = open(study);
    expect(await screen.findByText(gone)).toBeDefined();
    await user.click(button("Skip this item"));
    expect(await screen.findByText("Not shown: the code is no longer available.")).toBeDefined();
    expect(noButton("Skip this item")).toBeNull();
    await user.click(button("Next item"));
    expect(await screen.findByText(EXTRA)).toBeDefined();
    expect(sent[1]).toEqual({ action: "skip_item", session: SESSION, item: 0 });
  });
});

describe("an own item", () => {
  async function show(item: ReturnType<typeof ownItem>, fact = "Not reached.") {
    const view = running([itemLine(ownLine, item.state, fact), itemLine(caseLine)]);
    const script = scripted(view, [reply(view, item)]);
    const user = open(script.study);
    await screen.findByRole("heading", { name: "src/session.ts (octo/widgets#7)" });
    return { ...script, user };
  }

  const newLines = () => codeLines("+new line of this change");

  it("shows the new code once beside a comparison, with the commit of the view", async () => {
    await show(ownItem());
    expect(newLines()).toHaveLength(1);
    expect(pageText()).toContain(`commit ${NEW_COMMIT.slice(0, 7)}`);
    expect(screen.getByText(ownLine.reason)).toBeDefined();
    expect(screen.getAllByText(ownLine.reason)).toHaveLength(1);
  });

  it("shows the code without a comparison", async () => {
    await show(ownItem({ meeting: 3, view: "closed", earlier: null }));
    expect(newLines()).toHaveLength(1);
  });

  it.each([
    ["skipped", "Skipped."],
    ["not_applicable", "Marked not applicable."],
  ] as const)("puts the fact in place of the card when %s", async (state, fact) => {
    await show(ownItem({}, state), fact);
    expect(screen.getByText(fact)).toBeDefined();
    expect(newLines()).toHaveLength(1);
    expect(screen.queryByRole("region", { name: compareCard.title })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getAllByRole<HTMLButtonElement>("button").map((each) => each.textContent)).toEqual([
      "Next item",
      "End the session",
    ]);
  });

  it("shows no form when done", async () => {
    await show(ownItem({ state: "marked", points: cardText.points, words: "both lose it" }, "done"), DONE);
    expect(screen.getByText("Your answer")).toBeDefined();
    expect(screen.getByText("both lose it")).toBeDefined();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(boxes()).toEqual([]);
    expect(noButton("Skip this item")).toBeNull();
    expect(button("Open the card")).toBeDefined();
    expect(button("Card does not apply here")).toBeDefined();
    expect(screen.getByText(DONE)).toBeDefined();
  });

  it("says that a done item was marked not applicable, and takes no second press", async () => {
    const item = ownItem({ state: "marked", points: cardText.points }, "done");
    const view = running([itemLine(ownLine, "done", DONE), itemLine(caseLine)]);
    const { study, sent } = scripted(view, [reply(view, item), new Error("refused"), reply(view, item)]);
    const user = open({ ...study, view: async () => two });
    await user.click(await screen.findByRole("button", { name: "Card does not apply here" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("Marked not applicable.")).toBeNull();
    await user.click(button("Card does not apply here"));
    expect(await screen.findByText("Marked not applicable.")).toBeDefined();
    expect(noButton("Card does not apply here")).toBeNull();
    expect(button("Next item")).toBeDefined();
    expect(sent.map((action) => action.action)).toEqual(["show", "step", "step"]);
  });

  it("has the guess field and one skip button at meeting 1", async () => {
    await show(ownItem({ ...glanceCard }));
    expect(field("Your guess (optional)")).toBeDefined();
    expect(screen.getAllByRole("button", { name: /^Skip/ }).map((each) => each.textContent)).toEqual([
      "Skip this item",
    ]);
  });

  it("makes the optional guess field readOnly while it is being saved", async () => {
    const view = running([itemLine(ownLine), itemLine(caseLine)]);
    const { study, sent } = scripted(view, [reply(view, ownItem({ ...glanceCard })), new Promise(() => {})]);
    const user = open(study);
    const guess = await screen.findByRole<HTMLInputElement>("textbox", { name: "Your guess (optional)" });
    await user.type(guess, "first idea");
    await user.click(button("Save and open the card"));

    expect(guess.readOnly).toBe(true);
    await user.type(guess, " added too late");
    expect(guess.value).toBe("first idea");
    expect(sent).toHaveLength(2);
  });

  it("asks once before skipping a study item when text has been typed, and clears the draft after confirmed skip", async () => {
    const skipped = running([itemLine(ownLine, "done", DONE), itemLine(caseLine, "skipped", "Skipped.")], true);
    const view = running([itemLine(ownLine, "done", DONE), itemLine(caseLine)]);
    const { study, sent } = scripted(view, [reply(view, caseItem()), reply(skipped, caseItem({ reveal }, "skipped"))]);
    const user = open(study);
    const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: CASE_QUESTION });
    await user.type(box, "half written");

    await user.click(button("Skip this item"));
    expect(sent).toHaveLength(1);
    expect(screen.getByText("Skip and discard your text?")).toBeDefined();

    await user.click(button("Keep writing"));
    expect(screen.queryByText("Skip and discard your text?")).toBeNull();
    expect(box.value).toBe("half written");
    expect(sent).toHaveLength(1);

    await user.click(button("Skip this item"));
    await user.click(button("Skip and discard"));
    await screen.findByText("Skipped.");
    expect(sent.at(-1)).toEqual({ action: "skip_item", session: SESSION, item: 1 });

    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
  });

  it("has one skip button at meeting 2, and sends the card step", async () => {
    const { sent, user } = await show(ownItem());
    expect(screen.getAllByRole("button", { name: /^Skip/ }).map((each) => each.textContent)).toEqual(["Skip"]);
    await user.click(button("Skip"));
    expect(sent.at(-1)).toEqual({
      action: "step",
      session: SESSION,
      item: 0,
      step: { action: "skip_card", card: compareCard.card },
    });
  });

  it.each([
    ["answered", ownItem({ state: "answered", points: cardText.points }, "answered")],
    ["without the earlier change", ownItem({ earlier: { state: "unread" } })],
  ])("offers to skip the item when the card is %s", async (_name, item) => {
    await show(item);
    expect(screen.getAllByRole("button", { name: /^Skip/ }).map((each) => each.textContent)).toEqual([
      "Skip this item",
    ]);
  });
});

describe("a case", () => {
  async function show(item: ReturnType<typeof caseItem>, ...more: ReturnType<typeof reply>[]) {
    const view = running([itemLine(ownLine, "done", DONE), itemLine(caseLine, item.state)]);
    const script = scripted(view, [reply(view, item), ...more]);
    const user = open(script.study);
    await screen.findByText(EXTRA);
    return { ...script, user };
  }

  function hidden() {
    for (const text of [reveal.decision, reveal.look, reveal.limits ?? "", ...reveal.points.map((point) => point.text)]) {
      expect(pageText()).not.toContain(text);
    }
  }

  function shown() {
    for (const text of [reveal.decision, reveal.look, reveal.limits ?? "", ...reveal.points.map((point) => point.text)]) {
      expect(pageText()).toContain(text);
    }
  }

  it("shows where the code is from, and no decision before an answer", async () => {
    await show(caseItem());
    const link = screen.getByRole("link", { name: "octo/notes#31" });
    expect(link.getAttribute("href")).toBe("https://github.com/octo/notes/pull/31");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noreferrer");
    expect(pageText()).toContain("Repository octo/notes, license MIT");
    expect(pageText()).toContain("commit fedcba9");
    expect(codeLines("+return notes.find(id);")).toHaveLength(1);
    expect(field(CASE_QUESTION)).toBeDefined();
    expect(screen.queryByText(CHANGED)).toBeNull();
    expect(button("Skip this item")).toBeDefined();
    hidden();
    noVerdict();
  });

  it("renders numbered diff lines in study cases and own items, and explains why Save the answer is unavailable", async () => {
    const { user } = await show(caseItem());
    const diff = screen.getByLabelText("Diff of src/notes.ts");
    const gutters = [...diff.querySelectorAll(".diff-gutter")];
    expect(gutters).toHaveLength(2);
    expect(gutters.map((gutter) => [...gutter.children].map((cell) => cell.textContent))).toEqual([
      ["", ""],
      ["", "3"],
    ]);

    const save = button("Save the answer");
    expect(save.disabled).toBe(true);
    const hint = screen.getByText("Write an answer first.");
    expect(save.getAttribute("aria-describedby")).toBe(hint.id);

    await user.type(field(CASE_QUESTION), "the owner's row");
    expect(save.disabled).toBe(false);
    expect(screen.queryByText("Write an answer first.")).toBeNull();

    const css = readFileSync(resolve(import.meta.dirname, "tokens.css"), "utf8");
    const disabledRule = /button:disabled,\s*\.btn:disabled,\s*\.btn-primary:disabled \{([^}]*)\}/.exec(css)?.[1];
    expect(disabledRule).toContain("opacity: 1;");
    expect(disabledRule).toContain("color: var(--ink-muted);");
  });

  it("shows the decision once answered, with the points to tick", async () => {
    await show(caseItem({ reveal }, "answered"));
    shown();
    expect(screen.getByRole("heading", { name: "Limits" })).toBeDefined();
    expect(boxes()).toHaveLength(3);
    expect(button("Skip this item")).toBeDefined();
  });

  it("shows the saved words above the points, while ticking and after the points are saved", async () => {
    const saved = { reveal, words: "any user reads it" };
    const over = running([itemLine(ownLine, "done", DONE), itemLine(caseLine, "done", DONE)], true);
    const { user } = await show(caseItem(saved, "answered"), reply(over, caseItem(saved, "done")));
    const wordsStandAbove = () => {
      expect(screen.getByText("Your answer")).toBeDefined();
      const point = screen.getByText("what the caller receives");
      const words = screen.getByText("any user reads it");
      expect(words.compareDocumentPosition(point) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    };
    wordsStandAbove();
    await user.click(button("Save the points"));
    await screen.findByRole("button", { name: "See what was done" });
    expect(boxes()).toEqual([]);
    wordsStandAbove();
  });

  it("shows the decision after a skip, with nothing left to fill in", async () => {
    const skipped = running([itemLine(ownLine, "done", DONE), itemLine(caseLine, "skipped", "Skipped.")], true);
    const { sent, user } = await show(caseItem(), reply(skipped, caseItem({ reveal }, "skipped")));
    hidden();
    await user.click(button("Skip this item"));
    await screen.findByText("Skipped.");
    shown();
    expect(screen.queryByText("Your answer")).toBeNull();
    expect(boxes()).toEqual([]);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(noButton("Skip this item")).toBeNull();
    expect(button("See what was done")).toBeDefined();
    expect(sent.at(-1)).toEqual({ action: "skip_item", session: SESSION, item: 1 });
  });

  it("has no Limits heading without limits", async () => {
    await show(caseItem({ reveal: { ...reveal, limits: null } }, "answered"));
    expect(screen.queryByRole("heading", { name: "Limits" })).toBeNull();
  });

  it("says when the PR has changed", async () => {
    await show(caseItem({ changed: true }));
    expect(screen.getByText(CHANGED)).toBeDefined();
  });
});

describe("text from a repository or a case", () => {
  const bidi = "\u202E";
  const hostile = `<img src=x onerror=alert(1)>${bidi}`;

  function noMarkup() {
    expect(document.querySelector("img")).toBeNull();
    expect(pageText()).not.toContain(bidi);
    expect(pageText()).toContain("<img src=x onerror=alert(1)>\\u202E");
  }

  it("is text on the start screen and at the end", async () => {
    const line = { ...ownLine, title: hostile, place: hostile, reason: hostile };
    open(scripted({ ...startView, next: [line], waiting: [hostile] }).study);
    await screen.findByRole("button", { name: "Start the session" });
    noMarkup();
  });

  it("is text in an own item", async () => {
    const own = ownItem();
    if (own.kind !== "own") throw new Error("an own item is expected");
    const item = { ...own, code: `+${hostile}`, unit: hostile, card: { ...own.card, earlier: null, part: { ...own.card.part, path: hostile } } };
    open(scripted(two, [reply(two, item)]).study);
    await screen.findByRole("textbox", { name: QUESTION });
    noMarkup();
  });

  it("is text in a case", async () => {
    const item = caseItem(
      { repo: hostile, path: hostile, code: `+${hostile}`, words: hostile, reveal: { ...reveal, decision: hostile } },
      "answered",
      0,
    );
    const view = running([itemLine(caseLine, "answered")]);
    open(scripted(view, [reply(view, item)]).study);
    await screen.findByText(EXTRA);
    noMarkup();
  });
});

describe("study control styling and topbar due refresh", () => {
  it("styles End the session as a visible control", async () => {
    open(scripted(two, [reply(two, ownItem())]).study);
    const endBtn = await screen.findByRole("button", { name: "End the session" });
    expect(endBtn.className).toContain("btn-quiet");
    expect(endBtn.className).not.toContain("btn-ghost");
  });

  it("refreshes Study (n due) in the top bar after study items end", async () => {
    const startWithTwo = { ...startView, due: 2 };
    const twoDue = { ...two, due: 2 };
    const oneDue = { ...firstDone, due: 1 };
    const zeroDue = {
      ...running([itemLine(ownLine, "done", DONE), itemLine(caseLine, "skipped", "Skipped.")], true),
      due: 0,
    };
    const { study } = scripted(startWithTwo, [
      reply(twoDue),
      reply(twoDue, ownItem()),
      reply(
        { ...running([itemLine(ownLine, "answered"), itemLine(caseLine)]), due: 2 },
        ownItem({ state: "answered", points: cardText.points }, "answered"),
      ),
      reply(oneDue, ownItem({ state: "marked", points: cardText.points, outcome: "Recorded." }, "done")),
      reply(oneDue, caseItem()),
      reply(zeroDue, caseItem({ reveal }, "skipped")),
    ]);

    window.history.replaceState(null, "", "/#study");
    render(<App api={api} study={study} />);
    const user = userEvent.setup();

    expect(await screen.findByRole("link", { name: "Study (2 due)" })).toBeDefined();
    await user.click(await screen.findByRole("button", { name: "Start the session" }));
    await screen.findByRole("textbox", { name: QUESTION });
    await user.type(field(QUESTION), "The caller checks the expiry.");
    await user.click(button("Save the answer"));
    await screen.findByRole("button", { name: "Save the points" });
    await user.click(button("Save the points"));

    expect(await screen.findByRole("link", { name: "Study (1 due)" })).toBeDefined();

    await user.click(await screen.findByRole("button", { name: "Next item" }));
    await screen.findByRole("button", { name: "Skip this item" });
    await user.click(button("Skip this item"));

    expect(await screen.findByRole("link", { name: "Study (0 due)" })).toBeDefined();
  });

  it("refreshes Study (n due) in the top bar after a unit is ended", async () => {
    let due = 0;
    const study: StudyApi = {
      view: async () => ({ ...startView, due }),
      act: () => Promise.reject(new Error("not used")),
    };
    const closedUnit: UnitView = { ...unitView, endState: "open_gaps" };
    const unitApi: Api = {
      ...api,
      act: async (_id, action) => {
        if (action.action === "close") {
          due = 1;
          return closedUnit;
        }
        return unitView;
      },
    };

    window.history.replaceState(null, "", "/#unit=octo%2Fwidgets%237");
    render(<App api={unitApi} study={study} />);
    const user = userEvent.setup();

    expect(await screen.findByRole("link", { name: "Study (0 due)" })).toBeDefined();
    await screen.findByRole("button", { name: "End the unit" });
    await user.click(screen.getByRole("radio", { name: "I have open gaps" }));
    await user.click(screen.getByRole("button", { name: "End the unit" }));

    expect(await screen.findByRole("link", { name: "Study (1 due)" })).toBeDefined();
  });
});
