import {
  groupUnits,
  layersOf,
  matchRules,
  parseFile,
  triage,
  unitDepth,
  unitId,
  type Depth,
  type PrInfo,
  type PrRef,
  type RulePack,
  type Triage,
  type Unit,
} from "@prg/core";
import { GhError, loadPr, type LoadedPr, type Runner } from "./gh.js";
import type { PackLoader } from "./rule-packs.js";

export const PARTLY_READ = "partly read";
const READS_AT_ONCE = 6;

export interface TriagedLayer {
  readonly pr: PrInfo;
  readonly triage: Triage;
  readonly pack: RulePack;
  readonly repository: string | null;
  readonly conflict: boolean;
  readonly byPerson: boolean;
}

export interface TriagedUnit {
  readonly id: string;
  readonly unit: Unit;
  readonly layers: readonly TriagedLayer[];
  readonly depth: Depth;
}

export async function loadPrs(
  run: Runner,
  refs: readonly PrRef[],
): Promise<{ loaded: LoadedPr[]; unread: number }> {
  const read: (LoadedPr | null)[] = [];
  const waiting = refs.entries();
  async function readWaiting(): Promise<void> {
    for (const [index, ref] of waiting) {
      try {
        read[index] = await loadPr(run, ref);
      } catch (error) {
        if (!(error instanceof GhError) || error.kind !== "other") throw error;
        read[index] = null;
      }
    }
  }
  await Promise.all(Array.from({ length: READS_AT_ONCE }, readWaiting));
  const loaded = read.filter((each) => each !== null);
  return { loaded, unread: refs.length - loaded.length };
}

export function triagePr(pr: PrInfo, partial: boolean, pack: RulePack): Triage {
  const files = [...pr.files];
  const hunks = files.flatMap(parseFile);
  const result = triage(files, hunks, matchRules(files, hunks, pack), pack.areaDepths);
  return partial ? { ...result, notChecked: [...result.notChecked, PARTLY_READ] } : result;
}

export async function triageUnits(
  loaded: readonly LoadedPr[],
  packFor: PackLoader,
): Promise<TriagedUnit[]> {
  const byPr = new Map(loaded.map((each) => [each.pr, each]));
  const units: TriagedUnit[] = [];
  for (const unit of groupUnits([...byPr.keys()])) {
    const layers: TriagedLayer[] = [];
    for (const pr of layersOf(unit)) {
      const pack = await packFor(pr.ref);
      const { partial = false, repository = null, conflict = false, byPerson = false } = byPr.get(pr) ?? {};
      layers.push({ pr, triage: triagePr(pr, partial, pack), pack, repository, conflict, byPerson });
    }
    const depth = unitDepth(layers.map((layer) => layer.triage));
    units.push({ id: unitId(unit), unit, layers, depth });
  }
  return units;
}
