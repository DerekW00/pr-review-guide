import { describe, expect, it } from "vitest";
import type { PrInfo } from "./types.js";
import {
  A,
  B,
  C,
  CRITICAL,
  CYCLE_A,
  CYCLE_B,
  FORK_MAIN,
  ON_CYCLE,
  ON_DELETED_BASE,
  ON_MAIN,
  ON_OWN_HEAD,
  ON_REUSED_A,
  ON_SECOND,
  OTHER_REPO_ON_A,
  REUSED_A,
  SECOND_ON_A,
  SKIM,
  STANDARD,
} from "./units.fixtures.js";
import { groupUnits, layersOf, refKey, unitDepth, unitId, unitTimeBand } from "./units.js";

function shape(...prs: PrInfo[]): number[][] {
  const units = groupUnits(prs);
  const grouped = units.flatMap(layersOf);
  expect(grouped).toHaveLength(prs.length);
  expect(new Set(grouped)).toEqual(new Set(prs));
  return units.map((unit) => {
    expect(unit.kind).toBe(layersOf(unit).length > 1 ? "stack" : "single");
    return layersOf(unit).map((pr) => pr.ref.number);
  });
}

describe("groupUnits", () => {
  it("stacks a chain bottom first, whatever the input order", () => {
    expect(shape(C, A, B)).toEqual([[1, 2, 3]]);
  });

  it("keeps two PRs on main apart", () => {
    expect(shape(A, ON_MAIN)).toEqual([[1], [4]]);
  });

  it("gives the bottom PR to the first child and starts a new unit at the second", () => {
    expect(shape(SECOND_ON_A, B, A)).toEqual([[1, 2], [5]]);
    expect(shape(A, B, SECOND_ON_A, ON_SECOND)).toEqual([[1, 2], [5, 6]]);
  });

  it("cuts a cycle and still stacks what sits on it", () => {
    expect(shape(CYCLE_A, CYCLE_B)).toEqual([[7], [8]]);
    expect(shape(CYCLE_A, CYCLE_B, ON_CYCLE)).toEqual([[7, 9], [8]]);
  });

  it("leaves a PR with a deleted base or its own head as base alone", () => {
    expect(shape(A, ON_DELETED_BASE, ON_OWN_HEAD)).toEqual([[1], [10], [13]]);
  });

  it("does not link branches across repositories", () => {
    expect(shape(A, OTHER_REPO_ON_A)).toEqual([[1], [11]]);
  });

  it("does not link branches of the same repository name under another owner", () => {
    const otherOwner: PrInfo = { ...B, ref: { ...B.ref, owner: "them" } };
    expect(shape(A, otherOwner)).toEqual([[1], [2]]);
  });

  it("does not stack on a branch of a fork", () => {
    expect(shape({ ...A, headOwner: "them" }, B)).toEqual([[1], [2]]);
    expect(shape({ ...A, headOwner: null }, B)).toEqual([[1], [2]]);
    expect(shape({ ...A, headOwner: "ME" }, B)).toEqual([[1, 2]]);
  });

  it("does not stack on a PR that was merged before the child was created", () => {
    const mergedBefore: PrInfo = { ...A, state: "merged", mergedAt: "2026-01-01T12:00:00Z" };
    expect(shape(mergedBefore, B)).toEqual([[1], [2]]);
    const mergedAfter: PrInfo = { ...A, state: "merged", mergedAt: "2026-01-03T00:00:00Z" };
    expect(shape(mergedAfter, B)).toEqual([[1, 2]]);
  });

  it("gives the child slot to an open or merged PR before a closed one", () => {
    const closedFirst: PrInfo = { ...B, state: "closed" };
    expect(shape(A, closedFirst, SECOND_ON_A)).toEqual([[1, 5], [2]]);
    const mergedSecond: PrInfo = { ...SECOND_ON_A, state: "merged", mergedAt: "2026-01-09T00:00:00Z" };
    expect(shape(A, closedFirst, mergedSecond)).toEqual([[1, 5], [2]]);
    expect(shape(A, closedFirst, { ...SECOND_ON_A, state: "closed" })).toEqual([[1, 2], [5]]);
    expect(shape(A, closedFirst)).toEqual([[1, 2]]);
  });

  it("does not stack on a PR whose head has the name of its base", () => {
    expect(shape(A, ON_MAIN, FORK_MAIN)).toEqual([[1], [4], [12]]);
  });

  it("stacks on the latest earlier PR when a branch name is reused", () => {
    expect(shape(A, B, REUSED_A, ON_REUSED_A)).toEqual([[1, 2], [14, 15]]);
    expect(shape(B, REUSED_A)).toEqual([[14, 2]]);
  });
});

describe("unitDepth", () => {
  it("is the highest depth of the layers", () => {
    expect(unitDepth([STANDARD, CRITICAL, SKIM])).toBe("Critical");
    expect(unitDepth([SKIM, SKIM])).toBe("Skim");
  });
});

describe("unitTimeBand", () => {
  it("adds the lows and the highs of the layers", () => {
    const layers = [
      { ...SKIM, timeBand: { lowMinutes: 1, highMinutes: 3 } },
      { ...SKIM, timeBand: { lowMinutes: 20, highMinutes: 45 } },
    ];
    expect(unitTimeBand(layers)).toEqual({ lowMinutes: 21, highMinutes: 48 });
  });
});

describe("refKey", () => {
  it("ignores the case of owner and repository", () => {
    expect(refKey({ owner: "Me", repo: "Tool", number: 7 })).toBe("me/tool#7");
  });
});

describe("unitId", () => {
  it("names a stack by its bottom PR", () => {
    expect(groupUnits([C, B, A, ON_MAIN]).map(unitId)).toEqual(["me/tool#1", "me/tool#4"]);
  });
});
