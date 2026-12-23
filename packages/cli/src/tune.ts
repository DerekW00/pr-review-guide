import {
  DEPTHS,
  maxDepth,
  triage,
  type AreaHit,
  type Depth,
  type RulePack,
  type Triage,
} from "@prg/core";
import { describeFailure } from "./errors.js";
import { listMyPrs, type Runner } from "./gh.js";
import { loadPrs, PARTLY_READ, triageUnits } from "./load-units.js";
import { SEARCH_INCOMPLETE } from "./messages.js";
import { cardPackLoader, packLoader, readBasePack, readCardPack } from "./rule-packs.js";
import { cardLines } from "./tune-cards.js";

export interface TuneOptions {
  readonly limit: number;
  readonly configDir: string;
  readonly rules?: string;
}

export interface TuneResult {
  readonly exitCode: number;
  readonly text: string;
}

const TOP_RULES = 10;

function depthFromRules(hits: readonly AreaHit[], { areaDepths }: RulePack): Depth {
  return triage([], [], hits, areaDepths).depth;
}

function decidingRules({ hits }: Triage, pack: RulePack, depth: Depth): string[] {
  return hits.filter((hit) => depthFromRules([hit], pack) === depth).map((hit) => hit.ruleId);
}

function percentShares(counts: readonly number[]): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0) return counts.map(() => 0);
  const exact = counts.map((count) => (count * 100) / total);
  const shares = exact.map(Math.floor);
  const short = 100 - shares.reduce((sum, share) => sum + share, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { index } of byRemainder.slice(0, short)) shares[index] = (shares[index] ?? 0) + 1;
  return shares;
}

interface Summary {
  readonly prs: number;
  readonly depths: readonly Depth[];
  readonly fromSizeAlone: number;
  readonly decidedBy: ReadonlyMap<Depth, ReadonlyMap<string, number>>;
  readonly stacks: number;
  readonly partlyRead: number;
  readonly ruleHits: ReadonlyMap<string, number>;
  readonly unread: number;
  readonly incomplete: boolean;
  readonly cards: readonly string[];
}

function byCount(counts: ReadonlyMap<string, number>): [string, number][] {
  return [...counts].sort(([aName, a], [bName, b]) => b - a || aName.localeCompare(bName));
}

function increment(counts: Map<string, number>, name: string): void {
  counts.set(name, (counts.get(name) ?? 0) + 1);
}

function decidedByLines(decidedBy: Summary["decidedBy"]): string[] {
  return DEPTHS.filter((depth) => depth !== "Skim").map((depth) => {
    const entries = byCount(decidedBy.get(depth) ?? new Map()).map(([name, units]) => `${name} ${units}`);
    return `  ${depth.padEnd(8)}  ${entries.join(", ") || "none"}`;
  });
}

function render(summary: Summary): string {
  const { prs, depths, fromSizeAlone, decidedBy, stacks, partlyRead, ruleHits, unread, incomplete, cards } = summary;
  const counts = DEPTHS.map((depth) => depths.filter((each) => each === depth).length);
  const shares = percentShares(counts);
  const depthLines = DEPTHS.map(
    (depth, i) => `${depth.padEnd(8)}  ${String(counts[i]).padStart(4)}  ${String(shares[i]).padStart(3)}%`,
  );
  const top = byCount(ruleHits)
    .slice(0, TOP_RULES)
    .map(([id, hits]) => `  ${id}  ${hits}`);
  return [
    `Units: ${depths.length} (from ${prs} PRs)`,
    ...depthLines,
    `Depth from size alone: ${fromSizeAlone}`,
    "Decided by (units):",
    ...decidedByLines(decidedBy),
    `Stacks: ${stacks}`,
    `Partly read: ${partlyRead}`,
    `Could not read: ${unread}`,
    ...(incomplete ? [SEARCH_INCOMPLETE] : []),
    ...cards,
    "Top rules by hits:",
    ...(top.length === 0 ? ["  none"] : top),
  ].join("\n");
}

async function summarize(run: Runner, { limit, configDir, rules }: TuneOptions): Promise<Summary> {
  const packFor = packLoader(await readBasePack(rules), configDir);
  const cardPack = await readCardPack();
  const cardPackFor = cardPackLoader(cardPack, configDir);
  const { refs, incomplete } = await listMyPrs(run, limit, "all");
  for (const ref of refs) {
    await packFor(ref);
    await cardPackFor(ref);
  }
  const { loaded, unread } = await loadPrs(run, refs);

  const units = await triageUnits(loaded, packFor);
  const ruleHits = new Map<string, number>();
  const decidedBy = new Map<Depth, Map<string, number>>();
  let fromSizeAlone = 0;
  let partlyRead = 0;
  for (const { layers, depth } of units) {
    const rulesDepth = layers.reduce<Depth>(
      (deepest, layer) => maxDepth(deepest, depthFromRules(layer.triage.hits, layer.pack)),
      "Skim",
    );
    const bySize = depth !== rulesDepth;
    if (bySize) fromSizeAlone++;
    const deciders = bySize ? ["size"] : layers.flatMap((layer) => decidingRules(layer.triage, layer.pack, depth));
    const atDepth = decidedBy.get(depth) ?? new Map<string, number>();
    for (const name of new Set(deciders)) increment(atDepth, name);
    decidedBy.set(depth, atDepth);
    if (layers.some((layer) => layer.triage.notChecked.includes(PARTLY_READ))) partlyRead++;
    for (const { ruleId } of layers.flatMap((layer) => layer.triage.hits)) increment(ruleHits, ruleId);
  }
  return {
    prs: loaded.length,
    depths: units.map(({ depth }) => depth),
    fromSizeAlone,
    decidedBy,
    stacks: units.filter(({ unit }) => unit.kind === "stack").length,
    partlyRead,
    ruleHits,
    unread,
    incomplete,
    cards: await cardLines(units, cardPackFor, [...new Set(cardPack.rules.map((rule) => rule.area))]),
  };
}

export async function runTune(run: Runner, opts: TuneOptions): Promise<TuneResult> {
  try {
    return { exitCode: 0, text: render(await summarize(run, opts)) };
  } catch (error) {
    const text = describeFailure(error);
    if (text === null) throw error;
    return { exitCode: 2, text };
  }
}
