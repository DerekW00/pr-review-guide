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

export const NO_PATCH_NOTE = "no patch text from GitHub (binary, too large, or a rename with no change)";

const TEST_PATH =
  /(^|\/)(tests?|__tests__|e2e|fixtures?|mocks?)\/|\.(test|spec)\.[a-z]+$|_test\.(go|py)$|(^|\/)test_[^/]*\.py$/i;
const GENERATED_PATH =
  /(^|\/)(dist|vendor)\/|(^|\/)(pnpm-lock\.yaml|package-lock\.json|go\.sum)$|\.(lock|snap|min\.js)$|\.generated\.[^/]+$/i;

export function isTestPath(path: string): boolean {
  return TEST_PATH.test(path);
}

export function isGeneratedPath(path: string): boolean {
  return GENERATED_PATH.test(path);
}

function oneBelow(depth: Depth): Depth {
  if (depth === "Critical") return "Deep";
  return depth === "Deep" ? "Standard" : depth;
}

export function hitDepth(hit: AreaHit, areaDepths?: Readonly<Record<string, Depth>>): Depth {
  const base = areaDepths?.[hit.area] ?? BUILT_IN_AREA_DEPTHS[hit.area] ?? UNKNOWN_AREA_DEPTH;
  if (hit.label === "Confirmed") return base;
  if (hit.label === "Likely") return oneBelow(base);
  return "Skim";
}

function depthOfSize(lines: number): Depth {
  if (lines >= DEEP_FROM_LINES) return "Deep";
  if (lines >= STANDARD_FROM_LINES) return "Standard";
  return "Skim";
}

export function changedLogicLines(files: readonly ChangedFile[]): number {
  return files
    .filter((f) => !isTestPath(f.path) && !isGeneratedPath(f.path))
    .reduce((sum, f) => sum + f.additions + f.deletions, 0);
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
  _hunks: readonly Hunk[],
  hits: readonly AreaHit[],
  areaDepths?: Readonly<Record<string, Depth>>,
): Triage {
  const lines = changedLogicLines(files);
  const depth = hits.map((hit) => hitDepth(hit, areaDepths)).reduce(maxDepth, depthOfSize(lines));
  const notChecked = files
    .filter((f) => f.patch === null)
    .map((f) => `${f.path}: ${NO_PATCH_NOTE}`);
  return { depth, timeBand: timeBand(depth, lines), hits, notChecked };
}
