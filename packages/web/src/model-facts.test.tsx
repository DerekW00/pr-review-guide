import type { UnitView } from "@prg/core";
import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeUsage } from "./day-usage.js";
import { formatSentLine } from "./live-format.js";
import { doneFrame, idle, MODEL, openApp, sentFrame } from "./unit-harness.fixtures.js";
import { stackView } from "./views.fixtures.js";

const live: UnitView = { ...stackView, model: MODEL };
const REPLAY = "Follow-ups send earlier questions and full answers again.";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function askOnce(scope?: "This file") {
  const page = await openApp(live);
  await page.user.keyboard("a");
  if (scope) await page.user.click(screen.getByRole("radio", { name: scope }));
  await page.user.type(screen.getByRole("textbox", { name: "Your question" }), "Why?{Enter}");
  await waitFor(() => expect(page.asks).toHaveLength(1));
  return page;
}

describe("the line about what was sent", () => {
  const sent = (scope: "hunk" | "file" | "unit") => ({ scope, hunks: 1, listedOnly: 2 });
  const MARK_RULE = /opens after your first mark, answer or skip/;

  it.each([
    ["file", "hunk", false, "This file is too large for one question."],
    ["unit", "hunk", false, "The whole unit is too large for one question."],
    ["unit", "file", true, "The whole unit is too large for one question."],
  ] as const)("says that %s was narrowed to %s by size", (requested, scope, unitTooLarge, words) => {
    const line = formatSentLine(sent(scope), requested, unitTooLarge);
    expect(line).toContain(words);
    expect(line).not.toMatch(MARK_RULE);
  });

  it("names the first-mark rule when size is not the reason", () => {
    expect(formatSentLine(sent("file"), "unit", false)).toMatch(MARK_RULE);
    expect(formatSentLine(sent("file"), "unit", false)).not.toContain("too large");
  });

  it("takes the size from the unit on the page", async () => {
    const page = await openApp({ ...live, model: { ...MODEL, chars: MODEL.maxContextChars + 1 } });
    await page.user.keyboard("a");
    await page.user.click(screen.getByRole("radio", { name: "The whole unit" }));
    await page.user.type(screen.getByRole("textbox", { name: "Your question" }), "Why?{Enter}");
    await waitFor(() => expect(page.asks).toHaveLength(1));
    await page.asks[0]!.send(sentFrame("file"));
    expect(screen.getByText(/The whole unit is too large for one question/)).toBeDefined();
  });
});

describe("the line about follow-ups", () => {
  it("shows only when the next question continues the thread", async () => {
    const page = await askOnce();
    expect(screen.queryByText(REPLAY)).toBeNull();
    await page.asks[0]!.send(sentFrame(), doneFrame());
    await page.asks[0]!.end();
    expect(screen.getByText(REPLAY)).toBeDefined();
    await page.user.click(screen.getByRole("radio", { name: "This file" }));
    expect(screen.queryByText(REPLAY)).toBeNull();
    await page.user.click(screen.getByRole("radio", { name: "This hunk" }));
    expect(screen.getByText(REPLAY)).toBeDefined();
  });

  it("is not there after a stopped or a narrowed first question", async () => {
    const page = await askOnce("This file");
    await page.asks[0]!.send(sentFrame("hunk"), doneFrame());
    await page.asks[0]!.end();
    expect(screen.queryByText(REPLAY)).toBeNull();
  });
});

describe("the tokens of today", () => {
  it("never go back on one day, take the newest limit, and start again on the next day", () => {
    const high = { day: "a", usage: { tokens: 5000, limit: 10 } };
    expect(mergeUsage(high, { tokens: 1200, limit: 20 }, "a")).toEqual({ day: "a", usage: { tokens: 5000, limit: 20 } });
    expect(mergeUsage(high, { tokens: 6000, limit: 10 }, "a").usage.tokens).toBe(6000);
    expect(mergeUsage(high, { tokens: 3, limit: 10 }, "b")).toEqual({ day: "b", usage: { tokens: 3, limit: 10 } });
  });

  it("stay at the higher count when an older view arrives after an answer", async () => {
    const page = await openApp(live, {
      take: (view, { action }) =>
        action === "mark" ? { ...view, model: { ...MODEL, today: { tokens: 1200, limit: 1_000_000 } } } : view,
    });
    await page.user.keyboard("a");
    await page.user.keyboard("Why?{Enter}");
    await waitFor(() => expect(page.asks).toHaveLength(1));
    await page.asks[0]!.send(sentFrame(), doneFrame(5000));
    await page.user.click(document.body);
    screen.getByRole("radio", { name: "This hunk" }).focus();
    await page.user.keyboard("1");
    await idle();
    expect(page.marks()).toHaveLength(1);
    expect(screen.getAllByText(/^Today: /).map((each) => each.textContent)).toEqual(
      expect.arrayContaining(["Today: 5,000 of 1,000,000 tokens"]),
    );
    expect(screen.queryByText(/Today: 1,200/)).toBeNull();
  });
});

describe("the line about how long a thread lives", () => {
  it("names the page and the server", async () => {
    const page = await openApp(live);
    await page.user.keyboard("a");
    expect(
      screen.getByText(
        "This page shows it until you close or reload. prg forgets it after 30 minutes without a question, or when it stops.",
      ),
    ).toBeDefined();
  });
});
