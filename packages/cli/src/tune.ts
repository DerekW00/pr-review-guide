import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  DEPTHS,
  groupUnits,
  maxDepth,
  matchRules,
  parseFile,
  parseRulePack,
  triage,
  unitDepth,
  type AreaHit,
  type Depth,
  type PrInfo,
  type PrRef,
  type RulePack,
  type Triage,
  type Unit,
} from "@prg/core";
import { z, ZodError } from "zod";
import { GhError, listMyPrs, loadPr, type Runner } from "./gh.js";

export interface TuneOptions {
  readonly limit: number;
  readonly configDir: string;
  readonly rules?: string;
}

export interface TuneResult {
  readonly exitCode: number;
  readonly text: string;
}

const DEFAULT_RULES = new URL("../../../rules/default.json", import.meta.url);
const PARTLY_READ = "partly read";
const TOP_RULES = 10;

class RuleFileError extends Error {}

const packShape = z.object({ rules: z.array(z.unknown()) });
const ruleShape = z.object({ id: z.string() });

function describeProblem(error: unknown, json: unknown): string {
  if (!(error instanceof ZodError)) return "it cannot be parsed";
  const [issue] = error.issues;
  if (!issue) return "it cannot be parsed";
  const [top, index, ...field] = issue.path;
  if (top !== "rules" || typeof index !== "number") {
    return `${issue.path.map(String).join(".") || "file"}: ${issue.message}`;
  }
  const rule = ruleShape.safeParse(packShape.safeParse(json).data?.rules[index]);
  const name = rule.success ? JSON.stringify(rule.data.id) : String(index + 1);
  return `rule ${name}: ${[...field.map(String), issue.message].join(": ")}`;
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function readPack(path: string | URL, what: string): Promise<RulePack | null> {
  let source: string;
  try {
    source = await readFile(path, "utf8");
  } catch (error) {
    if (isMissingFile(error)) return null;
    throw new RuleFileError(`cannot read ${what}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch {
    throw new RuleFileError(`${what} is not JSON`);
  }
  try {
    return parseRulePack(json);
  } catch (error) {
    throw new RuleFileError(`${what} is not valid: ${describeProblem(error, json)}`);
  }
}

async function readBasePack(path: string | undefined): Promise<RulePack> {
  const what = path === undefined ? "the default rules file" : "the --rules file";
  const pack = await readPack(path ?? DEFAULT_RULES, what);
  if (!pack) throw new RuleFileError(`cannot read ${what}`);
  return pack;
}

function mergePacks(base: RulePack, over: RulePack): RulePack {
  const rules = new Map([...base.rules, ...over.rules].map((rule) => [rule.id, rule]));
  return { areaDepths: { ...base.areaDepths, ...over.areaDepths }, rules: [...rules.values()] };
}

function packLoader(base: RulePack, configDir: string): (ref: PrRef) => Promise<RulePack> {
  const loaded = new Map<string, RulePack>();
  return async ({ owner, repo }) => {
    const name = `${owner}__${repo}.json`;
    let pack = loaded.get(name);
    if (!pack) {
      const own = await readPack(join(configDir, "rules", name), "a private rules file");
      pack = own ? mergePacks(base, own) : base;
      loaded.set(name, pack);
    }
    return pack;
  };
}

function triagePr(pr: PrInfo, partial: boolean, pack: RulePack): Triage {
  const files = [...pr.files];
  const hunks = files.flatMap(parseFile);
  const result = triage(files, hunks, matchRules(files, hunks, pack), pack.areaDepths);
  return partial ? { ...result, notChecked: [...result.notChecked, PARTLY_READ] } : result;
}

function depthFromRules(hits: readonly AreaHit[], { areaDepths }: RulePack): Depth {
  return triage([], [], hits, areaDepths).depth;
}

function decidingRules({ hits }: Triage, pack: RulePack, depth: Depth): string[] {
  return hits.filter((hit) => depthFromRules([hit], pack) === depth).map((hit) => hit.ruleId);
}

function layersOf(unit: Unit): readonly PrInfo[] {
  return unit.kind === "stack" ? unit.layers : [unit.pr];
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

function render({ prs, depths, fromSizeAlone, decidedBy, stacks, partlyRead, ruleHits }: Summary): string {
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
    "Top rules by hits:",
    ...(top.length === 0 ? ["  none"] : top),
  ].join("\n");
}

async function summarize(run: Runner, { limit, configDir, rules }: TuneOptions): Promise<Summary> {
  const packFor = packLoader(await readBasePack(rules), configDir);
  const partial = new Map<PrInfo, boolean>();
  const refs = await listMyPrs(run, limit);
  for (const ref of refs) await packFor(ref);
  for (const ref of refs) {
    const loaded = await loadPr(run, ref);
    partial.set(loaded.pr, loaded.partial);
  }

  const units = groupUnits([...partial.keys()]);
  const depths: Depth[] = [];
  const ruleHits = new Map<string, number>();
  const decidedBy = new Map<Depth, Map<string, number>>();
  let fromSizeAlone = 0;
  let partlyRead = 0;
  for (const unit of units) {
    const layers: { result: Triage; pack: RulePack }[] = [];
    let rulesDepth: Depth = "Skim";
    for (const pr of layersOf(unit)) {
      const pack = await packFor(pr.ref);
      const layer = triagePr(pr, partial.get(pr) ?? false, pack);
      layers.push({ result: layer, pack });
      rulesDepth = maxDepth(rulesDepth, depthFromRules(layer.hits, pack));
    }
    const results = layers.map(({ result }) => result);
    const depth = unitDepth(results);
    depths.push(depth);
    const bySize = depth !== rulesDepth;
    if (bySize) fromSizeAlone++;
    const deciders = bySize ? ["size"] : layers.flatMap(({ result, pack }) => decidingRules(result, pack, depth));
    const atDepth = decidedBy.get(depth) ?? new Map<string, number>();
    for (const name of new Set(deciders)) increment(atDepth, name);
    decidedBy.set(depth, atDepth);
    if (results.some((result) => result.notChecked.includes(PARTLY_READ))) partlyRead++;
    for (const { ruleId } of results.flatMap((result) => result.hits)) increment(ruleHits, ruleId);
  }
  return {
    prs: partial.size,
    depths,
    fromSizeAlone,
    decidedBy,
    stacks: units.filter((unit) => unit.kind === "stack").length,
    partlyRead,
    ruleHits,
  };
}

function ghFailure({ kind, message }: GhError): string {
  if (kind === "missing") return "gh is not installed or not on PATH";
  if (kind === "auth") return "gh is not logged in to GitHub. Run: gh auth login";
  const status = /HTTP \d{3}/.exec(message)?.[0];
  return status ? `gh request failed (${status})` : "gh request failed";
}

export async function runTune(run: Runner, opts: TuneOptions): Promise<TuneResult> {
  try {
    return { exitCode: 0, text: render(await summarize(run, opts)) };
  } catch (error) {
    if (error instanceof GhError) return { exitCode: 2, text: ghFailure(error) };
    if (error instanceof RuleFileError) return { exitCode: 2, text: error.message };
    throw error;
  }
}
