import { type Depth, maxDepth, type PrInfo, type PrRef, type TimeBand, type Triage, type Unit } from "./types.js";

function branchKey(pr: PrInfo, branch: string): string {
  return JSON.stringify([pr.ref.owner, pr.ref.repo, branch]);
}

function oldestFirst(a: PrInfo, b: PrInfo): number {
  return a.createdAt.localeCompare(b.createdAt) || a.ref.number - b.ref.number;
}

function findParents(sorted: readonly PrInfo[]): Map<PrInfo, PrInfo> {
  const byHead = new Map<string, PrInfo[]>();
  for (const pr of sorted) {
    if (pr.headBranch === pr.baseBranch) continue;
    if (pr.headOwner?.toLowerCase() !== pr.ref.owner.toLowerCase()) continue;
    const key = branchKey(pr, pr.headBranch);
    byHead.set(key, [...(byHead.get(key) ?? []), pr]);
  }
  const parents = new Map<PrInfo, PrInfo>();
  for (const pr of sorted) {
    const candidates = (byHead.get(branchKey(pr, pr.baseBranch)) ?? []).filter(
      (other) => other !== pr && (other.mergedAt === null || other.mergedAt >= pr.createdAt),
    );
    const parent = candidates.findLast((other) => oldestFirst(other, pr) < 0) ?? candidates[0];
    if (parent) parents.set(pr, parent);
  }
  return parents;
}

function isOnCycle(pr: PrInfo, parents: ReadonlyMap<PrInfo, PrInfo>): boolean {
  const seen = new Set<PrInfo>();
  let current = parents.get(pr);
  while (current && current !== pr && !seen.has(current)) {
    seen.add(current);
    current = parents.get(current);
  }
  return current === pr;
}

export function groupUnits(prs: PrInfo[]): Unit[] {
  const sorted = [...prs].sort(oldestFirst);
  const parents = findParents(sorted);
  const onCycle = new Set(sorted.filter((pr) => isOnCycle(pr, parents)));
  const childOf = new Map<PrInfo, PrInfo>();
  const stacked = new Set<PrInfo>();
  const closedLast = [...sorted].sort((a, b) => Number(a.state === "closed") - Number(b.state === "closed"));
  for (const pr of closedLast) {
    const parent = parents.get(pr);
    if (!parent || onCycle.has(pr) || childOf.has(parent)) continue;
    childOf.set(parent, pr);
    stacked.add(pr);
  }
  return sorted
    .filter((pr) => !stacked.has(pr))
    .map((bottom): Unit => {
      const above: PrInfo[] = [];
      for (let next = childOf.get(bottom); next; next = childOf.get(next)) above.push(next);
      const [second, ...rest] = above;
      return second
        ? { kind: "stack", layers: [bottom, second, ...rest] }
        : { kind: "single", pr: bottom };
    });
}

export function layersOf(unit: Unit): readonly PrInfo[] {
  return unit.kind === "stack" ? unit.layers : [unit.pr];
}

export function refKey({ owner, repo, number }: PrRef): string {
  return `${owner}/${repo}#${number}`.toLowerCase();
}

export function unitId(unit: Unit): string {
  const { ref } = unit.kind === "stack" ? unit.layers[0] : unit.pr;
  return `${ref.owner}/${ref.repo}#${ref.number}`;
}

export function unitDepth(layers: Triage[]): Depth {
  return layers.reduce<Depth>((depth, layer) => maxDepth(depth, layer.depth), "Skim");
}

export function unitTimeBand(layers: readonly Triage[]): TimeBand {
  return layers.reduce<TimeBand>(
    (sum, { timeBand }) => ({
      lowMinutes: sum.lowMinutes + timeBand.lowMinutes,
      highMinutes: sum.highMinutes + timeBand.highMinutes,
    }),
    { lowMinutes: 0, highMinutes: 0 },
  );
}
