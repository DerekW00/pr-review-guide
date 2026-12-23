import {
  cardsView,
  checkClose,
  deriveState,
  effectiveOverride,
  isCardEvent,
  layersOf,
  matchedEvents,
  offerEvents,
  plainLine,
  planDay,
  END_STATE_LABELS,
  guideSource,
  refKey,
  renderRecordPage,
  stepEvents,
  unitTimeBand,
  withGuide,
  type CardAction,
  type CardSituation,
  type GuideSource,
  type GuideStopView,
  type HunkView,
  type LayerView,
  type PartKey,
  type PrRef,
  type QueueItem,
  type QueueView,
  type RecordEvent,
  type StoredGuideRead,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { CARDS_DIR } from "./card-store.js";
import { localIso } from "./clock.js";
import { UserError } from "./errors.js";
import { GhError, listMyPrs, loadHeadSha, loadPr, loadThreads, type Runner } from "./gh.js";
import { readGuide } from "./guide-store.js";
import { loadPrs, triageUnits, type TriagedUnit } from "./load-units.js";
import { appendEvents, findRecords, readRecords, recordPath, writeRecordPage, type RecordFile } from "./record-store.js";
import { packLoader, readBasePack } from "./rule-packs.js";
import { modelRouteFor, modelRouteOff, noRecordLocation, readSettings, recordDirFor } from "./settings.js";
import { createCardDesk } from "./unit-cards.js";
import { buildUnitView, currentParts, unitEvents, type LayerThreads } from "./unit-view.js";

const QUEUE_PRS = 100;
const PART_CHANGED = "This part changed on GitHub. Reload the page.";
const ALREADY_MARKED = "One of these hunks already has a mark, so none was changed. Reload the page.";
const STEP_REFUSED = "This card cannot take that step now. Reload the page.";
const NO_MODEL_ORDER = "The model order is not available. Reload the page.";

export interface WorkbenchOptions {
  readonly run: Runner;
  readonly configDir: string;
  readonly now: () => Date;
  readonly cardsDir?: string;
}

export interface Workbench {
  queue(): Promise<QueueView>;
  unit(ref: PrRef): Promise<UnitView>;
  act(ref: PrRef, action: UnitAction): Promise<UnitView>;
  cardAct(ref: PrRef, action: CardAction): Promise<UnitView>;
  recordPage(ref: PrRef): Promise<string>;
  guideSource(ref: PrRef): Promise<GuideSource>;
}

interface LoadedUnit {
  readonly triaged: TriagedUnit;
  readonly threads: readonly LayerThreads[];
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

function refsOf({ unit }: TriagedUnit): PrRef[] {
  return layersOf(unit).map((pr) => pr.ref);
}

function recordOf(records: readonly RecordFile[], dir: string, triaged: TriagedUnit) {
  const found = findRecords(records, refsOf(triaged));
  const history = found
    .flatMap((record) => record.events)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return {
    path: found[0]?.path ?? recordPath(dir, triaged.id),
    unit: found[0]?.unit ?? triaged.id,
    history,
  };
}

function candidate(
  { id, unit, layers, depth }: TriagedUnit,
  events: readonly RecordEvent[],
): Omit<QueueItem, "fits"> {
  const prs = layersOf(unit);
  const override = effectiveOverride(events, depth);
  return {
    id,
    depth: override?.depth ?? depth,
    overridden: override !== undefined,
    timeBand: unitTimeBand(layers.map((layer) => layer.triage)),
    createdAt: prs.map((pr) => pr.createdAt).reduce((oldest, each) => (each < oldest ? each : oldest)),
    prs: prs.map(({ ref, title }) => ({ ref, title })),
  };
}

function samePart(a: PartKey, b: PartKey): boolean {
  return a.pr === b.pr && a.path === b.path && a.contentHash === b.contentHash && a.occurrence === b.occurrence;
}

function samePrs(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((pr) => b.includes(pr));
}

function withCards(view: UnitView, situation: CardSituation | null): UnitView {
  return situation ? { ...view, cards: cardsView(situation) } : view;
}

function cardPart(situation: CardSituation, action: CardAction): PartKey | undefined {
  const { area, open, links } = situation.selection;
  const shown =
    "area" in action
      ? area?.area === action.area
        ? area.part
        : undefined
      : (open?.match.card === action.card ? open : links.find((link) => link.match.card === action.card))?.match.part;
  if (shown) return shown;
  const last = situation.own
    .filter(isCardEvent)
    .findLast((event) =>
      "area" in action ? "area" in event && event.area === action.area : "card" in event && event.card === action.card,
    );
  return last && { pr: last.pr, path: last.path, contentHash: last.contentHash, occurrence: last.occurrence };
}

function partsShown(action: UnitAction, view: UnitView): readonly PartKey[] {
  if (action.action === "guide_shown") return guideStop(view, action.stopId)?.hunks ?? [];
  if (action.action !== "shown") return [];
  const layer = view.layers.find((each) => each.ref.number === action.pr);
  const stop = layer?.stops.find((each) => each.id === action.stopId);
  return (stop?.hunks ?? []).map((hunk) => hunk.part);
}

function guideStop({ guide }: UnitView, stopId: string): GuideStopView | undefined {
  return guide?.state === "open" ? guide.stops.find((each) => each.id === stopId) : undefined;
}

function unshown(
  layer: LayerView,
  hunks: readonly HunkView[],
  events: readonly RecordEvent[],
  unit: string,
  at: string,
): RecordEvent[] {
  return hunks
    .filter(
      ({ part }) =>
        !events.some(
          (event) => event.type === "stop_shown" && event.commit === layer.commit && samePart(event, part),
        ),
    )
    .map(({ part, newRange }) => ({ type: "stop_shown", at, unit, commit: layer.commit, ...part, range: newRange }));
}

type Mark = Extract<UnitAction, { action: "mark" }>["mark"];

function hunkAt(view: UnitView, part: PartKey): { layer: LayerView; hunk: HunkView } {
  const layer = view.layers.find((each) => each.ref.number === part.pr);
  const hunk = layer?.stops.flatMap((stop) => stop.hunks).find((each) => samePart(each.part, part));
  if (!layer || !hunk) throw new UserError(PART_CHANGED);
  return { layer, hunk };
}

function markEvent(
  { layer, hunk }: { layer: LayerView; hunk: HunkView },
  mark: Mark,
  unit: string,
  at: string,
): RecordEvent {
  const fields = { at, unit, commit: layer.commit, ...hunk.part, range: hunk.newRange };
  if (mark === "skip") return { type: "skipped", ...fields };
  if (mark === "not_applicable") return { type: "not_applicable", ...fields };
  return { type: "self_marked", ...fields, result: mark };
}

function newEvents(
  action: UnitAction,
  triaged: TriagedUnit,
  unit: string,
  view: UnitView,
  events: readonly RecordEvent[],
  at: string,
): RecordEvent[] {
  const prs = view.layers.map((layer) => layer.ref.number);
  const commit = view.layers.at(-1)?.commit ?? "";
  switch (action.action) {
    case "opened": {
      const opened = events.some(
        (event) => event.type === "unit_opened" && event.commit === commit && samePrs(event.prs, prs),
      );
      return opened ? [] : [{ type: "unit_opened", at, unit, commit, prs }];
    }
    case "shown": {
      const layer = view.layers.find((each) => each.ref.number === action.pr);
      const stop = layer?.stops.find((each) => each.id === action.stopId);
      if (!layer || !stop) throw new UserError(PART_CHANGED);
      return unshown(layer, stop.hunks, events, unit, at);
    }
    case "guide_shown": {
      const stop = guideStop(view, action.stopId);
      if (!stop) throw new UserError(NO_MODEL_ORDER);
      return view.layers.flatMap((layer) => {
        const hunks = layer.stops
          .flatMap((each) => each.hunks)
          .filter((hunk) => stop.hunks.some((part) => samePart(part, hunk.part)));
        return unshown(layer, hunks, events, unit, at);
      });
    }
    case "mark":
      return [markEvent(hunkAt(view, action.part), action.mark, unit, at)];
    case "mark_parts": {
      const found = action.parts.map((part) => hunkAt(view, part));
      if (found.some(({ hunk }) => hunk.status !== "open")) throw new UserError(ALREADY_MARKED);
      return found.map((each) => markEvent(each, action.mark, unit, at));
    }
    case "override":
      return [
        { type: "depth_overridden", at, unit, commit, depth: action.depth, from: view.ruleDepth, reason: action.reason },
      ];
    case "close": {
      const parts = currentParts(triaged);
      const check = checkClose(events, parts, action.endState);
      if (!check.ok) {
        const hunks = view.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
        const open = hunks
          .filter((hunk) => check.open.some((part) => samePart(part, hunk.part)))
          .map((hunk) => plainLine(`${hunk.part.path}:${hunk.newRange.start}`));
        throw new UserError(
          `Still open, so this cannot end as "${END_STATE_LABELS[action.endState]}": ${open.join(", ")}`,
        );
      }
      return [{ type: "unit_closed", at, unit, commit, endState: action.endState, prs, parts }];
    }
  }
}

export function createWorkbench({
  run,
  configDir,
  now,
  cardsDir = CARDS_DIR,
}: WorkbenchOptions): Workbench {
  const desk = createCardDesk({ run, configDir, cardsDir, now });
  const held = new Map<string, LoadedUnit>();
  let lastAct: Promise<unknown> = Promise.resolve();

  async function recordDirOf(ref: PrRef): Promise<string> {
    const dir = recordDirFor(await readSettings(configDir), ref);
    if (dir === null) throw noRecordLocation(configDir, ref);
    return dir;
  }

  async function threadsOf(ref: PrRef): Promise<LayerThreads> {
    try {
      return await loadThreads(run, ref);
    } catch (error) {
      if (!(error instanceof GhError) || error.kind !== "other") throw error;
      return null;
    }
  }

  async function storedGuide(ref: PrRef, unit: string): Promise<StoredGuideRead> {
    return modelRouteFor(await readSettings(configDir), ref) === "agent" ? readGuide(configDir, unit) : null;
  }

  function guidedView(
    { triaged, threads }: LoadedUnit,
    stored: StoredGuideRead,
    history: readonly RecordEvent[],
  ): UnitView {
    return withGuide(buildUnitView(triaged, threads, history), stored, unitEvents(triaged, history));
  }

  function hold(loaded: LoadedUnit): void {
    for (const member of refsOf(loaded.triaged)) held.set(refKey(member), loaded);
  }

  async function load(ref: PrRef): Promise<LoadedUnit> {
    const packFor = packLoader(await readBasePack(), configDir);
    const wanted = refKey(ref);
    const holdsRef = (each: TriagedUnit) => refsOf(each).some((member) => refKey(member) === wanted);
    const { refs } = await listMyPrs(run, QUEUE_PRS, "open");
    for (const each of refs) await packFor(each);
    const listed = (await triageUnits((await loadPrs(run, refs)).loaded, packFor)).find(holdsRef);
    const members = listed ? refsOf(listed) : [ref];
    const fresh = await Promise.all(members.map((member) => loadPr(run, member)));
    const triaged = (await triageUnits(fresh, packFor)).find(holdsRef);
    if (!triaged) throw new Error(`no unit holds ${wanted}`);
    return { triaged, threads: await Promise.all(refsOf(triaged).map(threadsOf)) };
  }

  async function current(ref: PrRef): Promise<LoadedUnit> {
    return held.get(refKey(ref)) ?? load(ref);
  }

  async function movedSince({ triaged }: LoadedUnit, wanted: (pr: number) => boolean): Promise<boolean> {
    const checked = layersOf(triaged.unit).filter((pr) => wanted(pr.ref.number));
    const heads = await Promise.all(checked.map((pr) => loadHeadSha(run, pr.ref)));
    return checked.some((pr, index) => heads[index] !== pr.headSha);
  }

  async function pushedSince(loaded: LoadedUnit, action: UnitAction): Promise<boolean> {
    switch (action.action) {
      case "close":
        return movedSince(loaded, () => true);
      case "mark":
        return movedSince(loaded, (pr) => pr === action.part.pr);
      case "mark_parts":
        return movedSince(loaded, (pr) => action.parts.some((part) => part.pr === pr));
      default:
        return false;
    }
  }

  function situationOf({ triaged, threads }: LoadedUnit, history: readonly RecordEvent[], dir: string) {
    return desk.at(triaged, buildUnitView(triaged, threads, history).depth, dir);
  }

  async function viewOf(
    loaded: LoadedUnit,
    stored: StoredGuideRead,
    history: readonly RecordEvent[],
    dir: string,
  ): Promise<UnitView> {
    const view = guidedView(loaded, stored, history);
    return withCards(view, await desk.at(loaded.triaged, view.depth, dir));
  }

  async function apply(ref: PrRef, action: UnitAction): Promise<UnitView> {
    const dir = await recordDirOf(ref);
    let loaded = await current(ref);
    if (await pushedSince(loaded, action)) loaded = await load(ref);
    const { triaged } = loaded;
    const { path, unit, history } = recordOf(await readRecords(dir), dir, triaged);
    const stored = await storedGuide(ref, triaged.id);
    const view = guidedView(loaded, stored, history);
    const at = localIso(now());
    const added = newEvents(action, triaged, unit, view, unitEvents(triaged, history), at);
    const parts = partsShown(action, view);
    if (action.action === "opened" || parts.length > 0) {
      const situation = await desk.at(triaged, view.depth, dir);
      if (situation && action.action === "opened") added.push(...matchedEvents(situation, at));
      else if (situation) added.push(...offerEvents(situation, parts, at));
    }
    hold(loaded);
    if (added.length === 0) return viewOf(loaded, stored, history, dir);
    await appendEvents(path, added);
    const after = [...history, ...added];
    if (action.action === "close") await writeRecordPage(path, renderRecordPage(after));
    return viewOf(loaded, stored, after, dir);
  }

  async function applyCard(ref: PrRef, action: CardAction): Promise<UnitView> {
    const dir = await recordDirOf(ref);
    let loaded = await current(ref);
    let record = recordOf(await readRecords(dir), dir, loaded.triaged);
    let situation = await situationOf(loaded, record.history, dir);
    const part = situation ? cardPart(situation, action) : undefined;
    if (part && (await movedSince(loaded, (pr) => pr === part.pr))) {
      loaded = await load(ref);
      record = recordOf(await readRecords(dir), dir, loaded.triaged);
      situation = await situationOf(loaded, record.history, dir);
    }
    hold(loaded);
    if (part && !currentParts(loaded.triaged).some((each) => samePart(each, part))) {
      throw new UserError(PART_CHANGED);
    }
    const step = situation ? stepEvents(situation, action, localIso(now())) : null;
    if (!step?.ok) throw new UserError(STEP_REFUSED);
    if (step.events.length > 0) await appendEvents(record.path, step.events);
    const stored = await storedGuide(ref, loaded.triaged.id);
    return viewOf(loaded, stored, [...record.history, ...step.events], dir);
  }

  function inTurn<T>(turn: () => Promise<T>): Promise<T> {
    const result = lastAct.then(turn, turn);
    lastAct = result;
    return result;
  }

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
        const [bottom] = refsOf(unit);
        const dir = bottom ? recordDirFor(settings, bottom) : null;
        const events = dir === null ? [] : unitEvents(unit, recordOf(await read(dir), dir, unit).history);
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

    async unit(ref) {
      const dir = await recordDirOf(ref);
      const loaded = await load(ref);
      hold(loaded);
      const { triaged } = loaded;
      const { history } = recordOf(await readRecords(dir), dir, triaged);
      return viewOf(loaded, await storedGuide(ref, triaged.id), history, dir);
    },

    act(ref, action) {
      return inTurn(() => apply(ref, action));
    },

    cardAct(ref, action) {
      return inTurn(() => applyCard(ref, action));
    },

    async recordPage(ref) {
      const dir = await recordDirOf(ref);
      const { triaged } = await current(ref);
      return renderRecordPage(recordOf(await readRecords(dir), dir, triaged).history);
    },

    async guideSource(ref) {
      if (modelRouteFor(await readSettings(configDir), ref) === "off") throw modelRouteOff(configDir, ref);
      const { triaged } = await load(ref);
      const layers = triaged.layers.map(({ pr, triage }) => ({ pr, hits: triage.hits, notChecked: triage.notChecked }));
      const source = guideSource(triaged.id, triaged.depth, layers);
      if (source.hunks.length === 0) throw new UserError(`${triaged.id} has no hunk to guide`);
      return source;
    },
  };
}
