import type { UnitView } from "@prg/core";
import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatSentLine } from "./live-format.js";
import { doneFrame, MODEL, openApp, sentFrame } from "./unit-harness.fixtures.js";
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

  it.each([
    ["file", "hunk", "This file is too large for one question."],
    ["unit", "hunk", "The whole unit is too large for one question."],
    ["unit", "file", "The whole unit is too large for one question."],
  ] as const)("says that %s was narrowed to %s by size", (requested, scope, words) => {
    expect(formatSentLine(sent(scope), requested)).toContain(words);
  });

  it("says nothing about size when all of it was sent", () => {
    expect(formatSentLine(sent("file"), "file")).not.toContain("too large");
  });

  it("says it on the page when less was sent than the reader chose", async () => {
    const page = await openApp(live);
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
