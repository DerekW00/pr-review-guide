import { WAYS_OUT, type QueueItem, type QueueView } from "@prg/core";
import { describe, expect, it } from "vitest";
import { renderQueue } from "./queue.js";

function item(number: number, fits: boolean, titles: readonly string[] = ["Add a widget"]): QueueItem {
  return {
    id: `octo/widgets#${number}`,
    depth: "Critical",
    timeBand: { lowMinutes: 29, highMinutes: 58 },
    createdAt: "2026-12-01T00:00:00Z",
    prs: titles.map((title, index) => ({ ref: { owner: "octo", repo: "widgets", number: number + index }, title })),
    links: { github: `https://github.com/octo/widgets/pull/${number}` },
    fits,
    overridden: false,
  };
}

function render(overrides: Partial<QueueView> = {}): string[] {
  const view = { dailyMinutes: 60, items: [], hidden: [], closedUnits: 0, unread: 0, searchIncomplete: false, ...overrides };
  return renderQueue(view).split("\n");
}

const INCOMPLETE = "Search incomplete: GitHub returned only part of the list";

describe("renderQueue", () => {
  it("prints one line per unit and the ways out under a unit that does not fit", () => {
    const lines = render({ items: [item(7, true), item(9, false, ["Bottom", "Top"])] });

    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^Critical +29 to 58 min +fits +octo\/widgets#7 +Add a widget$/);
    expect(lines[1]).toMatch(/^Critical +29 to 58 min +does not fit +octo\/widgets#9 +stack of 2 +Bottom$/);
    for (const way of WAYS_OUT) expect(lines[2]).toContain(way);
  });

  it("says which depth the owner changed", () => {
    const [line] = render({ items: [{ ...item(7, true), overridden: true }] });
    expect(line).toMatch(/^Critical +29 to 58 min +fits +octo\/widgets#7 +changed by you +Add a widget$/);
  });

  it("says how many PRs could not be read", () => {
    expect(render({ items: [item(7, true)], unread: 1 })).toContain("Could not read: 1");
    expect(render({ items: [item(7, true)] }).join("\n")).not.toContain("Could not read");
  });

  it("says when the search was incomplete, also with no unit", () => {
    expect(render({ items: [item(7, true)], searchIncomplete: true })).toContain(INCOMPLETE);
    expect(render({ searchIncomplete: true })).toEqual(["No open units.", INCOMPLETE]);
    expect(render()).toEqual(["No open units."]);
  });

  it("prints a title as plain characters", () => {
    const lines = render({ items: [item(7, true, ["a\u001b[2Jb\nc"])] });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("\u001b");
    expect(lines[0]).toContain("a\uFFFD[2Jb\uFFFDc");
  });
});
