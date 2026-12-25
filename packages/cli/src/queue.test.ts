import type { QueueUnit, QueueView } from "@prg/core";
import { describe, expect, it } from "vitest";
import { renderQueue } from "./queue.js";

function item(number: number, titles: readonly string[] = ["Add a widget"]): QueueUnit {
  return {
    id: `octo/widgets#${number}`,
    depth: "Critical",
    timeBand: { lowMinutes: 29, highMinutes: 58 },
    createdAt: "2026-12-01T00:00:00Z",
    prs: titles.map((title, index) => ({ ref: { owner: "octo", repo: "widgets", number: number + index }, title })),
    links: { github: `https://github.com/octo/widgets/pull/${number}` },
    overridden: false,
  };
}

function render(overrides: Partial<QueueView> = {}): string[] {
  const view = { items: [], hidden: [], closedUnits: 0, unread: 0, searchIncomplete: false, ...overrides };
  return renderQueue(view).split("\n");
}

const INCOMPLETE = "Search incomplete: GitHub returned only part of the list";

describe("renderQueue", () => {
  it("prints one line per unit, in the order of the list", () => {
    const lines = render({ items: [item(7), item(9, ["Bottom", "Top"])] });

    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^Critical +29 to 58 min +octo\/widgets#7 +Add a widget$/);
    expect(lines[1]).toMatch(/^Critical +29 to 58 min +octo\/widgets#9 +stack of 2 +Bottom$/);
  });

  it("says which depth the owner changed", () => {
    const [line] = render({ items: [{ ...item(7), overridden: true }] });
    expect(line).toMatch(/^Critical +29 to 58 min +octo\/widgets#7 +changed by you +Add a widget$/);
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

  it("prints a title as plain characters", () => {
    const lines = render({ items: [item(7, ["a\u001b[2Jb\nc"])] });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("\u001b");
    expect(lines[0]).toContain("a\uFFFD[2Jb\uFFFDc");
  });
});
