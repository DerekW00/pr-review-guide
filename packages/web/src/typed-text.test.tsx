import type { UnitAction, UnitView } from "@prg/core";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api.js";
import { areaQuestion, glanceCard, withCards } from "./cards.fixtures.js";
import {
  currentPath,
  doneFrame,
  fixtureHunk,
  hunkEl,
  media,
  MODEL,
  openApp,
  panel,
  sentFrame,
} from "./unit-harness.fixtures.js";
import { stackView } from "./views.fixtures.js";

const session = fixtureHunk("src/session.ts");
const live: UnitView = { ...stackView, model: MODEL };
const withArea = withCards({ area: { ...areaQuestion, part: session.part } }, live);
const withoutModel = stackView;
const afterMark = (view: UnitView, { action }: UnitAction) => (action === "mark" ? withoutModel : view);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const textField = (name: string) => screen.getByRole<HTMLTextAreaElement | HTMLInputElement>("textbox", { name });
const answerField = () => textField("Your answer");
const unsaved = () => within(screen.getByRole("region", { name: "Text that is not saved" }));

describe("a text field that the page builds again", () => {
  it.each([
    ["answer", withArea, "Your answer"],
    ["guess", withCards({ open: { ...glanceCard, part: session.part } }, live), "Your guess (optional)"],
  ] as const)("gives the %s its focus and its caret back", async (_name, view, label) => {
    const screenWidth = media(1440);
    const page = await openApp(view);
    await page.user.type(textField(label), "gap");
    textField(label).setSelectionRange(1, 1);
    const before = textField(label);
    await screenWidth.resize(700);
    expect(textField(label)).not.toBe(before);
    expect(document.activeElement).toBe(textField(label));
    expect(textField(label).selectionStart).toBe(1);
    await page.user.keyboard("2");
    expect(page.marks()).toEqual([]);
    await screenWidth.resize(1440);
    expect(document.activeElement).toBe(textField(label));
  });
});

describe("a text field that goes away while the reader types", () => {
  async function loseTheQuestion() {
    const page = await openApp(live, { slow: ["mark"], take: afterMark });
    await page.user.keyboard("1");
    await page.user.keyboard("a");
    await page.user.keyboard("why");
    await page.next();
    expect(screen.queryByRole("textbox", { name: "Your question" })).toBeNull();
    return page;
  }

  it("pauses every key, says so, and shows no list of keys", async () => {
    const page = await loseTheQuestion();
    await page.user.keyboard("2j?");
    expect(page.marks()).toHaveLength(1);
    expect(currentPath()).toBe("src/session.ts");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(panel().getByText("The text field closed. Click or press Tab to use the keys again.")).toBeDefined();
  });

  it("takes the keys again after a click", async () => {
    const page = await loseTheQuestion();
    await page.user.click(hunkEl(session));
    await page.user.keyboard("j");
    expect(currentPath()).toBe("src/util.ts");
  });

  it("takes the keys again after Tab", async () => {
    const page = await loseTheQuestion();
    await page.user.tab();
    await page.user.keyboard("j");
    expect(currentPath()).toBe("src/util.ts");
  });

  it("does not pause the keys when the reader left the field before it closed", async () => {
    const page = await openApp(live, { slow: ["mark"], take: afterMark });
    await page.user.keyboard("1");
    await page.user.keyboard("a");
    await page.user.click(hunkEl(session));
    await page.next();
    await page.user.keyboard("k");
    expect(panel().queryByText(/The text field closed/)).toBeNull();
  });
});

describe("typed words without a field", () => {
  it.each([1440, 390])("stay readable, with copy and discard, at %i px", async (width) => {
    media(width);
    const page = await openApp(withArea, { slow: ["mark"], take: afterMark });
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    await page.user.type(answerField(), "half an <b>answer</b>");
    act(() => answerField().blur());
    await page.user.keyboard("1");
    await page.next();
    expect(unsaved().getByText("half an <b>answer</b>")).toBeDefined();
    expect(unsaved().getByText("Not saved")).toBeDefined();
    await page.user.click(unsaved().getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith("half an <b>answer</b>");
    await page.user.click(unsaved().getByRole("button", { name: "Discard" }));
    expect(screen.queryByRole("region", { name: "Text that is not saved" })).toBeNull();
  });

  it("shows a question to the model and drops it from the box too", async () => {
    const page = await openApp(live, {
      slow: ["mark"],
      take: afterMark,
    });
    await page.user.keyboard("1");
    await page.user.keyboard("a");
    await page.user.keyboard("why");
    await page.next();
    expect(unsaved().getByText("why")).toBeDefined();
    await page.user.click(unsaved().getByRole("button", { name: "Discard" }));
    page.server.view = live;
    await page.queue();
    await page.back();
    await page.user.keyboard("a");
    expect(textField("Your question").value).toBe("");
  });

  it("shows nothing while the field is one step away", async () => {
    const page = await openApp(withArea);
    await page.user.type(answerField(), "half");
    act(() => answerField().blur());
    await page.user.click(document.body);
    await page.user.keyboard("j");
    expect(screen.queryByRole("textbox", { name: "Your answer" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Text that is not saved" })).toBeNull();
  });
});

describe("a skip", () => {
  const skip = () => screen.getByRole("button", { name: "Skip the question" });

  async function openHint(view: UnitView) {
    const page = await openApp(view, { slow: ["mark", "skip_area"] });
    await page.user.keyboard("a");
    await page.user.keyboard("Why?{Enter}");
    await waitFor(() => expect(page.asks).toHaveLength(1));
    await page.asks[0]!.send(sentFrame(), { type: "hint" }, { type: "text", text: "Look at it." }, doneFrame());
    await page.asks[0]!.end();
    return page;
  }
  const hintSkip = () => screen.getByRole("button", { name: "Skip the tool's question and ask again" });

  it.each([
    ["on an empty field", ""],
    ["after the reader agreed to discard them", "old"],
  ])("is not sent when words were typed %s", async (_name, first) => {
    const page = await openHint(withArea);
    if (first !== "") await page.user.type(answerField(), first);
    await page.user.click(hunkEl(session));
    await page.user.keyboard("1");
    await page.user.click(hintSkip());
    if (first !== "") await page.user.click(screen.getByRole("button", { name: "Skip and discard" }));
    await page.user.type(answerField(), "new");
    await page.next();
    expect(screen.getByRole("alert").textContent).toMatch(/Your text changed, so the question was not skipped/);
    expect(page.cardActions).toEqual([]);
    expect(page.asks).toHaveLength(1);
    expect(answerField().value).toBe(`${first}new`);
  });

  it("cannot be taken back with Keep my text once it was sent", async () => {
    const page = await openApp(withArea, { slow: ["skip_area"] });
    await page.user.type(answerField(), "old");
    await page.user.click(skip());
    await page.user.click(screen.getByRole("button", { name: "Skip and discard" }));
    const keep = screen.getByRole("button", { name: "Keep my text" });
    expect(keep.getAttribute("aria-disabled")).toBe("true");
    await page.user.click(keep);
    expect(screen.getByRole("button", { name: "Keep my text" })).toBeDefined();
    await page.next();
    expect(screen.queryByText("old")).toBeNull();
  });

  it("keeps the words when the server refuses it", async () => {
    const page = await openApp(withArea, { slow: ["skip_area"] });
    await page.user.type(answerField(), "old");
    await page.user.click(skip());
    await page.user.click(screen.getByRole("button", { name: "Skip and discard" }));
    await page.next(({ fail }) => fail(new ApiError("Not now")));
    expect(answerField().value).toBe("old");
  });

  it("clears the discarded words also when the reader left the unit", async () => {
    const page = await openApp(withArea, { slow: ["skip_area"] });
    await page.user.type(answerField(), "old");
    await page.user.click(skip());
    await page.user.click(screen.getByRole("button", { name: "Skip and discard" }));
    await page.queue();
    await page.next();
    page.server.view = withArea;
    await page.back();
    expect(answerField().value).toBe("");
  });

  it("from the hint of an answer clears only the words that the reader agreed to discard", async () => {
    const page = await openHint(withArea);
    await page.user.type(answerField(), "mine");
    await page.user.click(hintSkip());
    await page.user.click(screen.getByRole("button", { name: "Skip and discard" }));
    expect(screen.getByRole("button", { name: "Keep my text" }).getAttribute("aria-disabled")).toBe("true");
    await page.next();
    await waitFor(() => expect(page.asks).toHaveLength(2));
    expect(screen.queryByText("mine")).toBeNull();
  });
});

describe("a question to the model", () => {
  it("keeps the same words typed again while the answer is written", async () => {
    const page = await openApp(live);
    await page.user.keyboard("a");
    await page.user.keyboard("Why?{Enter}");
    await waitFor(() => expect(page.asks).toHaveLength(1));
    await page.asks[0]!.send(sentFrame());
    expect(textField("Your question").value).toBe("");
    await page.user.type(textField("Your question"), "Why?");
    await page.asks[0]!.send(doneFrame());
    expect(textField("Your question").value).toBe("Why?");
  });
});
