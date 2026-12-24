import type { Depth, PrInfo, Triage } from "./types.js";

function pr(number: number, headBranch: string, baseBranch: string, repo = "tool"): PrInfo {
  return {
    ref: { owner: "me", repo, number },
    title: `Change ${number}`,
    author: null,
    body: null,
    headOwner: "me",
    headBranch,
    baseBranch,
    headSha: `sha${number}`,
    state: "open",
    createdAt: `2026-01-${String(number).padStart(2, "0")}T00:00:00Z`,
    mergedAt: null,
    files: [],
  };
}

export const A = pr(1, "a", "main");
export const B = pr(2, "b", "a");
export const C = pr(3, "c", "b");
export const ON_MAIN = pr(4, "d", "main");
export const SECOND_ON_A = pr(5, "e", "a");
export const ON_SECOND = pr(6, "f", "e");
export const CYCLE_A = pr(7, "x", "y");
export const CYCLE_B = pr(8, "y", "x");
export const ON_CYCLE = pr(9, "z", "x");
export const ON_DELETED_BASE = pr(10, "g", "gone");
export const OTHER_REPO_ON_A = pr(11, "h", "a", "other");
export const FORK_MAIN = pr(12, "main", "main");
export const ON_OWN_HEAD = pr(13, "self", "self");
export const REUSED_A = pr(14, "a", "main");
export const ON_REUSED_A = pr(15, "i", "a");

function triage(depth: Depth): Triage {
  return { depth, timeBand: { lowMinutes: 1, highMinutes: 2 }, hits: [], notChecked: [] };
}

export const SKIM = triage("Skim");
export const STANDARD = triage("Standard");
export const CRITICAL = triage("Critical");
