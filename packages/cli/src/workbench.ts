import {
  deriveState,
  eventsForPrs,
  layersOf,
  parseFile,
  planDay,
  unitTimeBand,
  type PartKey,
  type QueueItem,
  type QueueView,
  type RecordEvent,
} from "@prg/core";
import { listMyPrs, type Runner } from "./gh.js";
import { loadPrs, triageUnits, type TriagedUnit } from "./load-units.js";
import { findRecords, readRecords, type RecordFile } from "./record-store.js";
import { packLoader, readBasePack } from "./rule-packs.js";
import { readSettings, recordDirFor, type Settings } from "./settings.js";

const QUEUE_PRS = 100;

export interface WorkbenchOptions {
  readonly run: Runner;
  readonly configDir: string;
  readonly now: () => Date;
}

export interface Workbench {
  queue(): Promise<QueueView>;
}

type RecordReader = (dir: string) => Promise<readonly RecordFile[]>;

function recordReader(): RecordReader {
  const read = new Map<string, Promise<RecordFile[]>>();
  return (dir) => {
    const records = read.get(dir) ?? readRecords(dir);
    read.set(dir, records);
    return records;
  };
}

function currentParts({ unit }: TriagedUnit): PartKey[] {
  return layersOf(unit).flatMap((pr) =>
    pr.files.flatMap(parseFile).map(({ path, contentHash, occurrence }) => ({
      pr: pr.ref.number,
      path,
      contentHash,
      occurrence,
    })),
  );
}

async function unitEvents({ unit }: TriagedUnit, settings: Settings, read: RecordReader): Promise<RecordEvent[]> {
  const refs = layersOf(unit).map((pr) => pr.ref);
  const [bottom] = refs;
  const dir = bottom ? recordDirFor(settings, bottom) : null;
  if (dir === null) return [];
  const events = findRecords(await read(dir), refs)
    .flatMap((record) => record.events)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return eventsForPrs(
    events,
    refs.map((ref) => ref.number),
  );
}

function candidate(
  { id, unit, layers, depth }: TriagedUnit,
  events: readonly RecordEvent[],
): Omit<QueueItem, "fits"> {
  const override = events.findLast((event) => event.type === "depth_overridden");
  const prs = layersOf(unit);
  return {
    id,
    depth: override?.depth ?? depth,
    timeBand: unitTimeBand(layers.map((layer) => layer.triage)),
    createdAt: prs.map((pr) => pr.createdAt).reduce((oldest, each) => (each < oldest ? each : oldest)),
    prs: prs.map(({ ref, title }) => ({ ref, title })),
  };
}

export function createWorkbench({ run, configDir }: WorkbenchOptions): Workbench {
  return {
    async queue() {
      const settings = await readSettings(configDir);
      const packFor = packLoader(await readBasePack(), configDir);
      const { refs, incomplete } = await listMyPrs(run, QUEUE_PRS, "open");
      for (const ref of refs) await packFor(ref);
      const { loaded, unread } = await loadPrs(run, refs);
      const read = recordReader();
      const open: Omit<QueueItem, "fits">[] = [];
      let closedUnits = 0;
      for (const unit of await triageUnits(loaded, packFor)) {
        const events = await unitEvents(unit, settings, read);
        if (deriveState(events, currentParts(unit)).endState === null) open.push(candidate(unit, events));
        else closedUnits++;
      }
      return {
        dailyMinutes: settings.dailyMinutes,
        items: planDay(open, settings.dailyMinutes),
        closedUnits,
        unread,
        searchIncomplete: incomplete,
      };
    },
  };
}
