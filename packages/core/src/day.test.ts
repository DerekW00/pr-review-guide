import { describe, expect, expectTypeOf, it } from "vitest";
import {
  keepOrder,
  queueReason,
  queueReasonText,
  rankUnits,
  type PrSignals,
  type QueueReason,
  type RankKeys,
  type TicketDue,
} from "./day.js";
import type { Depth } from "./types.js";

const TODAY = "2026-12-25";
const NONE: PrSignals = { due: null, ask: null };
const MONA: PrSignals = { due: null, ask: { by: "mona" } };

function ticket(due: string | null, urgent = false): TicketDue {
  return { label: "W-9", due, urgent };
}

function reasonOf(due: TicketDue): QueueReason {
  return queueReason([{ ...NONE, due }], TODAY, TODAY);
}

function text(reason: QueueReason): string {
  return queueReasonText({ reason, conflict: false });
}

function unit(number: number, depth: Depth, day: string, prs: readonly PrSignals[] = [NONE], conflict = false) {
  return {
    id: `octo/widgets#${number}`,
    depth,
    createdAt: `${day}T12:00:00Z`,
    reason: queueReason(prs, day, TODAY),
    waiting: prs.length - 1,
    conflict,
  };
}

function numbers(units: readonly RankKeys[]): number[] {
  return units.map(({ id }) => Number(id.split("#")[1]));
}

describe("the worked example", () => {
  const units = (due: TicketDue | null) => [
    unit(29, "Deep", "2026-12-18", [NONE], true),
    unit(38, "Critical", "2026-12-19"),
    unit(41, "Deep", "2026-12-22", [NONE, NONE, NONE, NONE]),
    unit(47, "Standard", "2026-12-23"),
    unit(50, "Critical", "2026-12-23", [NONE, NONE]),
    unit(52, "Standard", "2026-12-24", [MONA]),
    unit(55, "Skim", "2026-12-24", [{ ...NONE, due }]),
    unit(60, "Skim", "2026-12-25"),
  ];

  it("has this order and these reasons with ticket data", () => {
    const ranked = rankUnits(units(ticket("2026-12-26")));
    expect(ranked.map((each) => [...numbers([each]), queueReasonText(each)])).toEqual([
      [55, "due tomorrow (W-9)"],
      [52, "mona asks for your review"],
      [50, "1 PR waits for this"],
      [38, "open for 6 days"],
      [41, "3 PRs wait for this"],
      [29, "open for 7 days · conflict"],
      [47, "open for 2 days"],
      [60, "opened today"],
    ]);
  });

  it("has this order without ticket data", () => {
    expect(numbers(rankUnits(units(null)))).toEqual([52, 50, 38, 41, 29, 47, 55, 60]);
  });
});

describe("rankUnits", () => {
  it("can see no time, mark or habit", () => {
    expectTypeOf<keyof RankKeys>().toEqualTypeOf<"id" | "depth" | "createdAt" | "reason" | "waiting">();
    expectTypeOf(rankUnits<RankKeys>).parameters.toEqualTypeOf<[readonly RankKeys[]]>();
  });

  it("puts the earliest due date first, before depth, and an urgent ticket with no date at today", () => {
    const due = (number: number, depth: Depth, signals: TicketDue) =>
      unit(number, depth, "2026-12-20", [{ ...NONE, due: signals }]);
    const units = [
      due(1, "Critical", ticket("2027-01-20", true)),
      due(2, "Critical", ticket("2026-12-26")),
      due(3, "Skim", ticket(null, true)),
      due(4, "Deep", ticket("2026-12-25")),
      due(5, "Skim", ticket("2026-12-24")),
    ];
    expect(numbers(rankUnits(units))).toEqual([5, 4, 3, 2, 1]);
  });

  it("puts the older of two equal units first, then the lower number", () => {
    expect(numbers(rankUnits([unit(1, "Deep", "2026-12-02"), unit(2, "Deep", "2026-12-01")]))).toEqual([2, 1]);
    expect(numbers(rankUnits([unit(10, "Deep", "2026-12-01"), unit(9, "Deep", "2026-12-01")]))).toEqual([9, 10]);
  });
});

describe("queueReason", () => {
  it.each([
    [ticket("2026-12-23"), "overdue since 23 Dec (W-9)"],
    [ticket("2026-12-25"), "due today (W-9)"],
    [ticket("2026-12-26"), "due tomorrow (W-9)"],
    [ticket("2026-12-27"), "opened today"],
    [ticket(null, true), "urgent (W-9)"],
    [ticket("2026-12-26", true), "due tomorrow (W-9)"],
    [ticket("2027-01-20", true), "urgent (W-9)"],
  ])("says for the ticket %j: %s", (due, expected) => {
    expect(text(reasonOf(due))).toBe(expected);
  });

  it("counts a stack as due or asked when one of its PRs is, by the earliest date", () => {
    const later = { ...NONE, due: ticket("2026-12-26") };
    const earlier = { ...NONE, due: { ...ticket("2026-12-25"), label: "W-12" } };
    expect(text(queueReason([NONE, MONA], TODAY, TODAY))).toBe("mona asks for your review");
    expect(text(queueReason([MONA, later, earlier], TODAY, TODAY))).toBe("due today (W-12)");
  });

  it("says that a request can be for the team when nobody knows", () => {
    expect(text(queueReason([{ ...NONE, ask: { by: null } }], TODAY, TODAY))).toBe("asks you or your team");
  });

  it.each([
    ["2026-12-25", "opened today"],
    ["2026-12-24", "open for 1 day"],
    ["2026-11-25", "open for 30 days"],
    ["2026-12-26", "opened today"],
  ])("says for a PR opened on %s: %s", (openedOn, expected) => {
    expect(text(queueReason([NONE], openedOn, TODAY))).toBe(expected);
  });
});

describe("keepOrder", () => {
  it("keeps the rows on the screen in place with their new data, drops gone ones and adds new ones at the end", () => {
    const row = (id: string, load: number) => ({ id, load });
    const onScreen = [row("c", 1), row("gone", 1), row("a", 1)];
    const ranked = [row("new-1", 2), row("a", 2), row("new-2", 2), row("c", 2)];
    expect(keepOrder(onScreen, ranked)).toEqual([row("c", 2), row("a", 2), row("new-1", 2), row("new-2", 2)]);
  });
});
