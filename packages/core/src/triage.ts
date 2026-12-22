import {
  DEPTHS,
  maxDepth,
  type AreaHit,
  type ChangedFile,
  type Depth,
  type Hunk,
  type TimeBand,
  type Triage,
} from "./types.js";

const BUILT_IN_AREA_DEPTHS: Readonly<Record<string, Depth>> = {
  ci: "Critical",
  auth: "Critical",
  money: "Critical",
  "stored-data": "Deep",
  "public-api": "Deep",
  "tests-weakened": "Deep",
};

const UNKNOWN_AREA_DEPTH: Depth = "Standard";
const STANDARD_FROM_LINES = 50;
const DEEP_FROM_LINES = 800;
const FAST_LINES_PER_HOUR = 400;
const SLOW_LINES_PER_HOUR = 200;
const MIN_BAND: Readonly<Record<Depth, TimeBand>> = {
  Skim: { lowMinutes: 1, highMinutes: 3 },
  Standard: { lowMinutes: 5, highMinutes: 10 },
  Deep: { lowMinutes: 15, highMinutes: 30 },
  Critical: { lowMinutes: 20, highMinutes: 45 },
};

const TEST_PATH =
  /(^|\/)(tests?|__tests__|e2e|fixtures?|mocks?)\/|\.(test|spec)\.[a-z]+$|_test\.(go|py)$|(^|\/)test_[^/]*\.py$/i;
const GENERATED_PATH =
  /(^|\/)(dist|vendor)\/|(^|\/)(pnpm-lock\.yaml|package-lock\.json|go\.sum)$|\.(lock|snap|min\.js)$|\.generated\.[^/]+$/i;

function oneBelow(depth: Depth): Depth {
  const lower = DEPTHS[DEPTHS.indexOf(depth) - 1];
  return lower === undefined || lower === "Skim" ? "Standard" : lower;
}

function depthOfHit(hit: AreaHit, areaDepths: Readonly<Record<string, Depth>>): Depth {
  const base = areaDepths[hit.area] ?? UNKNOWN_AREA_DEPTH;
  if (hit.label === "Confirmed") return base;
  if (hit.label === "Likely") return oneBelow(base);
  return "Skim";
}

function depthOfSize(lines: number): Depth {
  if (lines >= DEEP_FROM_LINES) return "Deep";
  if (lines >= STANDARD_FROM_LINES) return "Standard";
  return "Skim";
}

export function changedLogicLines(hunks: readonly Hunk[]): number {
  return hunks
    .filter((h) => !TEST_PATH.test(h.path) && !GENERATED_PATH.test(h.path))
    .reduce((sum, h) => sum + h.added.length + h.removed.length, 0);
}

function timeBand(depth: Depth, lines: number): TimeBand {
  const floor = MIN_BAND[depth];
  return {
    lowMinutes: Math.max(floor.lowMinutes, Math.ceil((lines / FAST_LINES_PER_HOUR) * 60)),
    highMinutes: Math.max(floor.highMinutes, Math.ceil((lines / SLOW_LINES_PER_HOUR) * 60)),
  };
}

export function triage(
  files: readonly ChangedFile[],
  hunks: readonly Hunk[],
  hits: readonly AreaHit[],
  areaDepths?: Readonly<Record<string, Depth>>,
): Triage {
  const lines = changedLogicLines(hunks);
  const depths = { ...BUILT_IN_AREA_DEPTHS, ...areaDepths };
  const depth = hits.map((hit) => depthOfHit(hit, depths)).reduce(maxDepth, depthOfSize(lines));
  const notChecked = files
    .filter((f) => f.patch === null && f.status !== "removed")
    .map((f) => `${f.path}: no patch text from GitHub (binary, too large, or a rename with no change)`);
  return { depth, timeBand: timeBand(depth, lines), hits, notChecked };
}
