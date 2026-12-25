import { describe, expect, it } from "vitest";
import { hiddenPrs, isHidden, moveUnit, type HiddenEvent } from "./hidden.js";
import type { QueueUnit, QueueView } from "./views.js";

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
  const item = (number: number): QueueUnit => ({
    id: `octo/widgets#${number}`,
    depth: "Deep",
    timeBand: { lowMinutes: 1, highMinutes: 50 },
    minutes: { shown: 20, units: 0 },
    createdAt: `2026-12-0${number}T00:00:00Z`,
    prs: [{ ref: ref(number), title: "A change" }],
    links: { github: `https://github.com/octo/widgets/pull/${number}` },
    overridden: false,
    conflict: number === 1,
    reason: { kind: "age", days: 9 - number },
    waiting: 0,
  });
  const view: QueueView = {
    items: [item(1), item(2)],
    hidden: [],
    closedUnits: 0,
    unread: 0,
    searchIncomplete: false,
    askedUnread: false,
  };
  const open = ({ items }: QueueView) => items.map(({ id }) => id);

  it("takes a hidden unit out of the list and puts it back in its place", () => {
    const hidden = moveUnit(view, "octo/widgets#1", true);
    expect(open(hidden)).toEqual(["octo/widgets#2"]);
    expect(hidden.hidden.map(({ id }) => id)).toEqual(["octo/widgets#1"]);
    const back = moveUnit(hidden, "octo/widgets#1", false);
    expect(open(back)).toEqual(["octo/widgets#1", "octo/widgets#2"]);
    expect(back.hidden).toEqual([]);
  });

  it("keeps the reason and the flag of a unit that was hidden and shown again", () => {
    const back = moveUnit(moveUnit(view, "octo/widgets#1", true), "octo/widgets#1", false);
    expect(back).toEqual(view);
  });

  it("does not sort the rows on the screen when one leaves or comes back", () => {
    const kept = { ...view, items: [item(3), item(1), item(4), item(2)] };
    const hidden = moveUnit(kept, "octo/widgets#1", true);
    expect(open(hidden)).toEqual(["octo/widgets#3", "octo/widgets#4", "octo/widgets#2"]);
    const back = moveUnit(hidden, "octo/widgets#1", false);
    expect(open(back)).toEqual(["octo/widgets#1", "octo/widgets#3", "octo/widgets#4", "octo/widgets#2"]);
  });
});
