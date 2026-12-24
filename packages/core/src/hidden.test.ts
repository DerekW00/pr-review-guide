import { describe, expect, it } from "vitest";
import { hiddenPrs, isHidden, moveUnit, type HiddenEvent } from "./hidden.js";
import type { QueueItem, QueueView } from "./views.js";

const at = "2026-12-23T10:00:00-08:00";
const event = (hidden: boolean, ...prs: string[]): HiddenEvent => ({ at, prs, hidden });
const ref = (number: number) => ({ owner: "Octo", repo: "Widgets", number });

describe("isHidden", () => {
  it("follows the last choice of each pull request, in any letter case", () => {
    const hidden = hiddenPrs([event(true, "octo/widgets#7", "octo/widgets#8"), event(false, "octo/widgets#8")]);
    expect(isHidden([ref(7)], hidden)).toBe(true);
    expect(isHidden([ref(8)], hidden)).toBe(false);
  });

  it("brings a stack back when a pull request joins it", () => {
    const hidden = hiddenPrs([event(true, "octo/widgets#7", "octo/widgets#8")]);
    expect(isHidden([ref(7), ref(8)], hidden)).toBe(true);
    expect(isHidden([ref(8)], hidden)).toBe(true);
    expect(isHidden([ref(7), ref(8), ref(9)], hidden)).toBe(false);
  });
});

describe("moveUnit", () => {
  const item = (number: number, highMinutes: number, fits: boolean): QueueItem => ({
    id: `octo/widgets#${number}`,
    depth: "Deep",
    timeBand: { lowMinutes: 1, highMinutes },
    createdAt: `2026-12-0${number}T00:00:00Z`,
    prs: [{ ref: ref(number), title: "A change" }],
    links: { github: `https://github.com/octo/widgets/pull/${number}` },
    fits,
    overridden: false,
  });
  const view: QueueView = {
    dailyMinutes: 60,
    items: [item(1, 50, true), item(2, 40, false)],
    hidden: [],
    closedUnits: 0,
    unread: 0,
    searchIncomplete: false,
  };
  const fit = ({ items }: QueueView) => items.map(({ id, fits }) => [id, fits]);

  it("gives the minutes of a hidden unit to the next one, and takes them back", () => {
    const hidden = moveUnit(view, "octo/widgets#1", true);
    expect(fit(hidden)).toEqual([["octo/widgets#2", true]]);
    expect(hidden.hidden.map(({ id }) => id)).toEqual(["octo/widgets#1"]);
    const back = moveUnit(hidden, "octo/widgets#1", false);
    expect(fit(back)).toEqual(fit(view));
    expect(back.hidden).toEqual([]);
  });
});
