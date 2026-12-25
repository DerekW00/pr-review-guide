import type { QueueReason, QueueUnit, QueueView } from "@prg/core";
import { describe, expect, it } from "vitest";
import { renderQueue } from "./queue.js";

function item(number: number, titles: readonly string[] = ["Add a widget"]): QueueUnit {
  return {
    id: `octo/widgets#${number}`,
    depth: "Critical",
    timeBand: { lowMinutes: 29, highMinutes: 58 },
    minutes: { shown: 40, units: 0 },
    createdAt: "2026-12-01T00:00:00Z",
    prs: titles.map((title, index) => ({ ref: { owner: "octo", repo: "widgets", number: number + index }, title })),
    links: { github: `https://github.com/octo/widgets/pull/${number}` },
    overridden: false,
    conflict: false,
    reason: titles.length > 1 ? { kind: "waiting", prs: titles.length - 1 } : { kind: "age", days: 2 },
    waiting: titles.length - 1,
  };
}

function render(overrides: Partial<QueueView> = {}): string[] {
  const view = { items: [], hidden: [], closedUnits: 0, unread: 0, searchIncomplete: false, askedUnread: false, ...overrides };
  return renderQueue(view).split("\n");
}

const INCOMPLETE = "Search incomplete: GitHub returned only part of the list";

describe("renderQueue", () => {
  it("prints one line per unit, in the order of the list", () => {
    const lines = render({ items: [item(7), item(9, ["Bottom", "Top"])] });

    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^Critical +about 40 min +octo\/widgets#7 +open for 2 days +Add a widget$/);
    expect(lines[1]).toMatch(/^Critical +about 40 min +octo\/widgets#9 +1 PR waits for this +Bottom$/);
  });

  it("says which depth the owner changed", () => {
    const [line] = render({ items: [{ ...item(7), overridden: true }] });
    expect(line).toMatch(/^Critical +about 40 min +octo\/widgets#7 +changed by you +open for 2 days +Add a widget$/);
  });

  it("names the size of a stack when the reason is not the stack itself, and the conflict", () => {
    const stack = item(9, ["Bottom", "Top"]);
    const [line] = render({ items: [{ ...stack, reason: { kind: "asked", by: "mona" }, conflict: true }] });
    expect(line).toMatch(/octo\/widgets#9 +stack of 2 +mona asks for your review · conflict +Bottom$/);
  });

  it("says above the list when the direct review requests were not read", () => {
    const [notice, line] = render({ items: [item(7)], askedUnread: true });
    expect(notice).toBe("Direct review requests not read");
    expect(line).toContain("octo/widgets#7");
  });

  it("prints a ticket label as plain characters", () => {
    const reason: QueueReason = { kind: "due", label: "W\u001b[2J\n9", due: null, inDays: 0 };
    const lines = render({ items: [{ ...item(7), reason }] });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("urgent (W\uFFFD[2J\uFFFD9)");
  });

  it("shows the rounded minutes and names the limit above them", () => {
    const lines = render({ items: [item(7), { ...item(9), minutes: { shown: "over_90", units: 0 } }] });
    expect(lines[1]).toMatch(/^Critical +more than 90 min +octo\/widgets#9 /);
    expect(lines.map((line) => line.indexOf("octo/widgets"))).toEqual([28, 28]);
  });

  it("says above the list why ticket dates were not used", () => {
    const lines = render({ items: [item(7)], ticketNotices: ["Ticket dates not used: the file is from 21 Dec"] });
    expect(lines[0]).toBe("Ticket dates not used: the file is from 21 Dec");
    expect(lines).toHaveLength(2);
  });

  it("says how many PRs could not be read", () => {
    expect(render({ items: [item(7)], unread: 1 })).toContain("Could not read: 1");
    expect(render({ items: [item(7)] }).join("\n")).not.toContain("Could not read");
  });

  it("says when the search was incomplete, also with no unit", () => {
    expect(render({ items: [item(7)], searchIncomplete: true })).toContain(INCOMPLETE);
    expect(render({ searchIncomplete: true })).toEqual(["No open units.", INCOMPLETE]);
    expect(render()).toEqual(["No open units."]);
  });

  it.each<QueueReason>([
    { kind: "due", label: "W-9", due: "2026-12-23", inDays: -2 },
    { kind: "due", label: "W-9", due: "2026-12-25", inDays: 0 },
    { kind: "due", label: "W-9", due: "2026-12-26", inDays: 1 },
    { kind: "due", label: "W-9", due: null, inDays: 0 },
    { kind: "asked", by: "mona" },
    { kind: "asked", by: null },
    { kind: "waiting", prs: 1 },
    { kind: "waiting", prs: 3 },
    { kind: "age", days: 0 },
    { kind: "age", days: 1 },
    { kind: "age", days: 6 },
  ])("has no verdict, score or claim in a line: %o", (reason) => {
    const minutes = [{ shown: 12, units: 5 }, { shown: "over_90", units: 0 }] as const;
    const items = minutes.map((each) => ({ ...item(7), minutes: each, reason, conflict: true }));
    const text = render({ items, askedUnread: true, searchIncomplete: false }).join("\n");
    expect(text).not.toMatch(/%|\b(approved|lgtm|score|streak|learned|understand|faster|slower|only|safe|ready)\b/i);
  });

  it("prints a title as plain characters", () => {
    const lines = render({ items: [item(7, ["a\u001b[2Jb\nc"])] });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("\u001b");
    expect(lines[0]).toContain("a\uFFFD[2Jb\uFFFDc");
  });
});
