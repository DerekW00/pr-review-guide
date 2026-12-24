export const DEPTHS = ["Skim", "Standard", "Deep", "Critical"] as const;
export type Depth = (typeof DEPTHS)[number];

export function maxDepth(a: Depth, b: Depth): Depth {
  return DEPTHS.indexOf(a) >= DEPTHS.indexOf(b) ? a : b;
}

export const END_STATES = [
  "can_explain",
  "open_gaps",
  "need_person",
  "not_read_closely",
] as const;
export type EndState = (typeof END_STATES)[number];

export const MATCH_LABELS = ["Confirmed", "Likely", "Possible"] as const;
export type MatchLabel = (typeof MATCH_LABELS)[number];

export type ContentHash = string & { readonly __brand: "ContentHash" };

export interface PrRef {
  readonly owner: string;
  readonly repo: string;
  readonly number: number;
}

export type FileStatus = "added" | "modified" | "removed" | "renamed";

export interface ChangedFile {
  readonly path: string;
  readonly previousPath: string | null;
  readonly status: FileStatus;
  readonly patch: string | null;
  readonly additions: number;
  readonly deletions: number;
}

export type PrState = "open" | "merged" | "closed";

export interface PrInfo {
  readonly ref: PrRef;
  readonly title: string;
  readonly author: string | null;
  readonly body: string | null;
  readonly headOwner: string | null;
  readonly headBranch: string;
  readonly baseBranch: string;
  readonly headSha: string;
  readonly state: PrState;
  readonly createdAt: string;
  readonly mergedAt: string | null;
  readonly files: readonly ChangedFile[];
}

export interface LineRange {
  readonly start: number;
  readonly count: number;
}

export interface Hunk {
  readonly path: string;
  readonly oldRange: LineRange;
  readonly newRange: LineRange;
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly contentHash: ContentHash;
  readonly occurrence: number;
}

export type HitSide = "old" | "new" | "file";

export interface AreaHit {
  readonly area: string;
  readonly label: MatchLabel;
  readonly path: string;
  readonly line: number;
  readonly side: HitSide;
  readonly ruleId: string;
  readonly reason: string;
}

export interface TimeBand {
  readonly lowMinutes: number;
  readonly highMinutes: number;
}

export interface Triage {
  readonly depth: Depth;
  readonly timeBand: TimeBand;
  readonly hits: readonly AreaHit[];
  readonly notChecked: readonly string[];
}

export interface Stop {
  readonly id: string;
  readonly title: string;
  readonly hunks: readonly HunkKey[];
}

export interface HunkKey {
  readonly path: string;
  readonly contentHash: ContentHash;
  readonly occurrence: number;
}

export type PlanCheckResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly missing: readonly HunkKey[];
      readonly duplicated: readonly HunkKey[];
    };

export type Unit =
  | { readonly kind: "single"; readonly pr: PrInfo }
  | {
      readonly kind: "stack";
      readonly layers: readonly [PrInfo, PrInfo, ...PrInfo[]];
    };
