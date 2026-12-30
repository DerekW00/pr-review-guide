import { createHash } from "node:crypto";
import { hostname } from "node:os";
import { isDeepStrictEqual } from "node:util";
import {
  aboutOf,
  cardsView,
  checkClose,
  dayOf,
  deriveState,
  effectiveOverride,
  flaggedLines,
  isCardEvent,
  isHidden,
  knownTime,
  layersOf,
  matchedEvents,
  modelSourceChars,
  offerEvents,
  plainLine,
  queueReason,
  END_STATE_LABELS,
  groupUnits,
  guideSource,
  hasStandingMark,
  rankUnits,
  readingView,
  readUnits,
  refKey,
  renderRecordPage,
  stepEvents,
  withGuide,
  type AskScope,
  type CardAction,
  type CardSituation,
  type CardsView,
  type CommandAnswer,
  type CommandState,
  type ContextInput,
  type GuideSource,
  type GuideStopView,
  type GuideView,
  type HunkView,
  type LayerView,
  type ModelView,
  type PartKey,
  type PrRef,
  type PrSignals,
  type QueueUnit,
  type QueueView,
  type ReadingTimeRequest,
  type ReadingView,
  type ReadUnit,
  type RecordEvent,
  type StoredGuide,
  type StoredGuideRead,
  type TimeFile,
  type TimeRequest,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { recordFolders } from "./all-records.js";
import { CARDS_DIR } from "./card-store.js";
import { localIso } from "./clock.js";
import { runContextCommand } from "./context-command.js";
import { UserError } from "./errors.js";
import {
  GhError,
  listDirectAsks,
  listMyPrs,
  loadPr,
  loadStanding,
  loadThreads,
  type PrStanding,
  type Runner,
} from "./gh.js";
import { readGuide, writeGuide } from "./guide-store.js";
import { appendHidden, readHidden } from "./hidden-store.js";
import { loadPrs, triageUnits, type TriagedLayer, type TriagedUnit } from "./load-units.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { usageToday } from "./model-usage.js";
import { providerKits } from "./provider-kits.js";
import { readQueueHints, type QueueHints } from "./queue-hints.js";
import { appendEvents, findRecords, readRecords, recordPath, writeRecordPage, type RecordFile } from "./record-store.js";
import { packLoader, readBasePack } from "./rule-packs.js";
import {
  contextCommandFor,
  linksFor,
  liveRouteFor,
  modelRouteFor,
  modelRouteOff,
  namesRepository,
  noRecordLocation,
  otherRepository,
  readSettings,
  recordDirFor,
  settingsPath,
  sharesRecordDir,
  underHome,
  type ContextProgram,
  type Settings,
} from "./settings.js";
import { deleteTimes, keepTime, readingIsOn, readTime, readTimes, turnReading, type TimeRead } from "./time-store.js";
import { createCardDesk } from "./unit-cards.js";
import { buildUnitView, currentParts, unitEvents, unitMinutes, withLinks, type LayerThreads } from "./unit-view.js";
import { writerToShow, writerView, type Kits } from "./writer.js";

const QUEUE_PRS = 100;
export const PART_CHANGED = "This part changed on GitHub. Reload the page.";
const ALREADY_MARKED = "One of these hunks already has a mark, so none was changed. Reload the page.";
const NO_MARK = "One of these hunks has no mark to take back, so none was changed. Reload the page.";
const STEP_REFUSED = "This card cannot take that step now. Reload the page.";
const SHARED_RECORD_DIR = "Ticket dates not used: the record folder is set for more than one repository";
const NO_MODEL_ORDER = "The model order is not available. Reload the page.";

export interface WorkbenchOptions {
  readonly run: Runner;
  readonly configDir: string;
  readonly now: () => Date;
  readonly cardsDir?: string;
  readonly kits?: Kits;
}

export interface AskMoment {
  readonly cards: CardsView | null;
}

export interface AskedTurn {
  readonly scope: AskScope;
  readonly turn: number;
}

export interface ModelUnit {
  readonly ref: PrRef;
  readonly version: string;
  readonly source: GuideSource;
  readonly guide: GuideView | undefined;
  confirm(): Promise<void>;
  asked<T extends AskedTurn>(part: PartKey, prepare: (moment: AskMoment) => T): Promise<T>;
  storeGuide(guide: StoredGuide, signal: AbortSignal): Promise<void>;
}

export interface Workbench {
  queue(): Promise<QueueView>;
  hide(refs: readonly PrRef[], hidden: boolean): Promise<void>;
  unit(ref: PrRef): Promise<UnitView>;
  context(ref: PrRef, again: boolean, signal: AbortSignal): Promise<CommandAnswer>;
  act(ref: PrRef, action: UnitAction): Promise<UnitView>;
  cardAct(ref: PrRef, action: CardAction): Promise<UnitView>;
  time(ref: PrRef, spent: Omit<TimeRequest, "ref">): Promise<ReadingView | null>;
  readingTime(request: ReadingTimeRequest): Promise<void>;
  recordPage(ref: PrRef): Promise<string>;
  guideSource(ref: PrRef): Promise<GuideSource>;
  modelUnit(ref: PrRef): Promise<ModelUnit>;
}

interface LoadedUnit {
  readonly triaged: TriagedUnit;
  readonly threads: readonly LayerThreads[];
  readonly listed: ReadonlySet<string>;
}

interface UnitRecord {
  readonly unit: string;
  readonly history: readonly RecordEvent[];
}

interface ModelSide {
  readonly guide: StoredGuideRead;
  readonly model: ModelView | null;
  readonly live: boolean;
}

interface ContextCall {
  readonly program: ContextProgram;
  readonly input: string;
  readonly key: string;
}

type ContextAsk =
  | { readonly command: Exclude<CommandState, { state: "set" }>; readonly call: null }
  | { readonly command: CommandState; readonly call: ContextCall };

interface ContextRun {
  readonly answer: Promise<CommandAnswer>;
  readonly stop: AbortController;
  waiters: number;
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

function standingOf({ pr, repository }: TriagedLayer): PrStanding {
  const { headSha, baseBranch, state } = pr;
  return { repository, headSha, baseBranch, state };
}

function versionOf({ id, layers }: TriagedUnit): string {
  return JSON.stringify([id, layers.map((layer) => [layer.pr.ref.number, standingOf(layer)])]);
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

async function ticketHints(settings: Settings, dir: string, at: Date): Promise<QueueHints> {
  const hints = await readQueueHints(dir, at);
  if (hints.dues.size === 0 || !sharesRecordDir(settings, dir)) return hints;
  return { dues: new Map(), notice: SHARED_RECORD_DIR };
}

function localDay(at: Date): string {
  return dayOf(localIso(at));
}

function candidate(
  triaged: TriagedUnit,
  events: readonly RecordEvent[],
  settings: Settings,
  signals: readonly PrSignals[],
  today: string,
  read: readonly ReadUnit[],
): QueueUnit {
  const { id, unit, layers, depth } = triaged;
  const prs = layersOf(unit);
  const [links] = layers.map(({ pr, repository }) => linksFor(settings, pr.ref, repository));
  if (links === undefined) throw new Error(`${id} has no pull request`);
  const override = effectiveOverride(events, depth);
  const shownDepth = override?.depth ?? depth;
  const createdAt = prs.map((pr) => pr.createdAt).reduce((oldest, each) => (each < oldest ? each : oldest));
  return {
    id,
    depth: shownDepth,
    reason: queueReason(signals, localDay(new Date(createdAt)), today),
    waiting: prs.length - 1,
    conflict: layers[0]?.conflict ?? false,
    overridden: override !== undefined,
    minutes: unitMinutes(triaged, shownDepth, read),
    createdAt,
    prs: prs.map(({ ref, title }) => ({ ref, title })),
    links,
  };
}

function readingOf(
  view: UnitView,
  { layers }: TriagedUnit,
  unit: string,
  dir: string,
  time: TimeRead,
  all: readonly TimeFile[],
): ReadingView {
  const broken = time === "unreadable";
  const flagged = broken ? [] : flaggedLines(view, layers[0]?.pack.areaDepths);
  const reading = readingView(broken ? null : time, view, flagged, {
    keptIn: { host: hostname(), folder: underHome(dir) },
    others: all.filter((file) => file.unit !== unit),
  });
  return broken ? { ...reading, unreadable: true } : reading;
}

function hunksOf(view: UnitView): HunkView[] {
  return view.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
}

function sourceOf({ id, depth, layers }: TriagedUnit): GuideSource {
  return guideSource(
    id,
    depth,
    layers.map(({ pr, triage }) => ({ pr, hits: triage.hits, notChecked: triage.notChecked })),
  );
}

function contextInput({ id, layers }: TriagedUnit): ContextInput {
  const [bottom] = layers;
  const repository = bottom?.repository ?? "";
  return {
    version: 1,
    repository,
    unit: id,
    prs: layers.map(({ pr }) => ({
      number: pr.ref.number,
      url: `https://github.com/${repository}/pull/${pr.ref.number}`,
      title: pr.title,
      body: pr.body,
      author: pr.author,
      headBranch: pr.headBranch,
      baseBranch: pr.baseBranch,
      headSha: pr.headSha,
      files: pr.files.map(({ path, previousPath, status, additions, deletions }) => ({
        path,
        previousPath,
        status,
        additions,
        deletions,
      })),
    })),
  };
}

function contextAsk(settings: Settings, triaged: TriagedUnit): ContextAsk {
  const found = contextCommandFor(settings, triaged.layers);
  if (found.state !== "set") return { command: found, call: null };
  const { program } = found;
  const input = JSON.stringify(contextInput(triaged));
  const key = createHash("sha256").update(JSON.stringify([program.command, input])).digest("hex");
  return { command: { state: "set", name: program.name, key }, call: { program, input, key } };
}

function untilLeft<T>(wanted: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const leave = () => reject(signal.reason);
    signal.addEventListener("abort", leave, { once: true });
    void wanted.then(resolve, reject).finally(() => signal.removeEventListener("abort", leave));
  });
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

interface FoundHunk {
  readonly layer: LayerView;
  readonly hunk: HunkView;
}

function hunkAt(view: UnitView, part: PartKey): FoundHunk {
  const layer = view.layers.find((each) => each.ref.number === part.pr);
  const hunk = layer?.stops.flatMap((stop) => stop.hunks).find((each) => samePart(each.part, part));
  if (!layer || !hunk) throw new UserError(PART_CHANGED);
  return { layer, hunk };
}

function placedAt({ layer, hunk }: FoundHunk, unit: string, at: string) {
  return { at, unit, commit: layer.commit, ...hunk.part, range: hunk.newRange };
}

function markEvent(found: FoundHunk, mark: Mark, unit: string, at: string): RecordEvent {
  const fields = placedAt(found, unit, at);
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
    case "refresh":
      return [];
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
    case "mark": {
      const found = hunkAt(view, action.part);
      if (action.mark === "skip" && found.hunk.status !== "open") throw new UserError(ALREADY_MARKED);
      return [markEvent(found, action.mark, unit, at)];
    }
    case "mark_parts": {
      const found = action.parts.map((part) => hunkAt(view, part));
      if (found.some(({ hunk }) => hunk.status !== "open")) throw new UserError(ALREADY_MARKED);
      return found.map((each) => markEvent(each, action.mark, unit, at));
    }
    case "withdraw": {
      const found = action.parts.map((part) => hunkAt(view, part));
      if (!action.parts.every((part) => hasStandingMark(events, part))) throw new UserError(NO_MARK);
      return found.map((each) => ({ type: "mark_withdrawn", ...placedAt(each, unit, at) }));
    }
    case "override":
      return [
        { type: "depth_overridden", at, unit, commit, depth: action.depth, from: view.ruleDepth, reason: action.reason },
      ];
    case "close": {
      const parts = currentParts(triaged);
      const check = checkClose(events, parts, action.endState);
      if (!check.ok) {
        const open = hunksOf(view)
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
  kits = providerKits(configDir),
}: WorkbenchOptions): Workbench {
  const desk = createCardDesk({ run, configDir, cardsDir, now });
  const held = new Map<string, LoadedUnit>();
  let lastAct: Promise<unknown> = Promise.resolve();
  const answered = new Map<string, CommandAnswer>();
  const running = new Map<string, ContextRun>();
  const wanted = new Map<string, string>();

  function startRun(unit: string, { program, input, key }: ContextCall): ContextRun {
    const stop = new AbortController();
    const answer = runContextCommand(program, input, stop.signal).then((result): CommandAnswer => {
      const given = { ...result, key };
      if (given.state === "ok" && wanted.get(unit) === key) answered.set(unit, given);
      return given;
    });
    const run = { answer, stop, waiters: 0 };
    const forget = () => {
      if (running.get(key) === run) running.delete(key);
    };
    running.set(key, run);
    void answer.then(forget, forget);
    return run;
  }

  async function joinedRun(unit: string, call: ContextCall, signal: AbortSignal): Promise<CommandAnswer> {
    signal.throwIfAborted();
    const run = running.get(call.key) ?? startRun(unit, call);
    run.waiters++;
    try {
      return await untilLeft(run.answer, signal);
    } finally {
      run.waiters--;
      if (run.waiters === 0) {
        if (running.get(call.key) === run) running.delete(call.key);
        run.stop.abort();
      }
    }
  }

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

  async function guideFor(settings: Settings, ref: PrRef, { id }: TriagedUnit): Promise<StoredGuideRead> {
    return modelRouteFor(settings, ref) === "off" ? null : readGuide(configDir, id);
  }

  async function modelSide(ref: PrRef, triaged: TriagedUnit): Promise<ModelSide> {
    const settings = await readSettings(configDir);
    if (modelRouteFor(settings, ref) === "off") return { guide: null, model: null, live: false };
    const guide = await guideFor(settings, ref, triaged);
    const source = sourceOf(triaged);
    const named = triaged.layers.every(({ pr, repository }) => namesRepository(pr.ref, repository));
    const live = liveRouteFor(settings, ref) !== null;
    const shown = live && named && source.hunks.length > 0 ? await writerToShow(configDir, settings, ref, kits) : null;
    if (shown === null) return { guide, model: null, live };
    const { maxContextChars, dailyTokens } = settings.model;
    const { writer, chosen } = shown;
    return {
      guide,
      live,
      model: {
        writer: writerView(writer, chosen),
        model: writer.model,
        askEffort: writer.askEffort,
        guideEffort: writer.guideEffort,
        hunks: source.hunks.length,
        chars: modelSourceChars(source, "all"),
        maxContextChars,
        today: await usageToday(configDir, dailyTokens, now()),
        host: writer.goesTo,
      },
    };
  }

  function guidedView(
    { triaged, threads }: LoadedUnit,
    { guide, model, live }: ModelSide,
    history: readonly RecordEvent[],
  ): UnitView {
    const view = withGuide(buildUnitView(triaged, threads, history), guide);
    if (model) return { ...view, model };
    return live ? view : { ...view, settingsFile: settingsPath(configDir) };
  }

  function sentSource({ triaged }: LoadedUnit): GuideSource {
    const other = triaged.layers.find(({ pr, repository }) => !namesRepository(pr.ref, repository));
    if (other) throw otherRepository(configDir, other.pr.ref, other.repository);
    const source = sourceOf(triaged);
    if (source.hunks.length === 0) throw new UserError(`${triaged.id} has no hunk to guide`);
    return source;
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
    const threads = await Promise.all(refsOf(triaged).map(threadsOf));
    return { triaged, threads, listed: new Set(refs.map(refKey)) };
  }

  async function current(ref: PrRef): Promise<LoadedUnit> {
    return held.get(refKey(ref)) ?? load(ref);
  }

  async function movedSince({ triaged }: LoadedUnit, wanted: (pr: number) => boolean): Promise<boolean> {
    const checked = triaged.layers.filter(({ pr }) => wanted(pr.ref.number));
    const now = await Promise.all(checked.map(({ pr }) => loadStanding(run, pr.ref)));
    return checked.some(
      ({ pr, repository }, index) => now[index]?.headSha !== pr.headSha || now[index]?.repository !== repository,
    );
  }

  async function joined({ triaged, listed }: LoadedUnit): Promise<boolean> {
    const members = layersOf(triaged.unit);
    const [bottom] = members;
    if (!bottom) return false;
    const inRepo = (ref: PrRef) => refKey({ ...ref, number: 0 }) === refKey({ ...bottom.ref, number: 0 });
    const { refs } = await listMyPrs(run, QUEUE_PRS, "open");
    const added = refs.filter((ref) => inRepo(ref) && !listed.has(refKey(ref)));
    if (added.length === 0) return false;
    const { loaded } = await loadPrs(run, added);
    const units = groupUnits([...members, ...loaded.map(({ pr }) => pr)]);
    return !units.some((unit) => isDeepStrictEqual(layersOf(unit), members));
  }

  async function stands(loaded: LoadedUnit): Promise<boolean> {
    const { layers } = loaded.triaged;
    const [grown, ...now] = await Promise.all([
      joined(loaded),
      ...layers.map(({ pr }) => loadStanding(run, pr.ref)),
    ]);
    return !grown && isDeepStrictEqual(now, layers.map(standingOf));
  }

  async function confirm(loaded: LoadedUnit): Promise<void> {
    if (!(await stands(loaded))) throw new ModelFailure("moved");
  }

  async function standing(ref: PrRef, tries: readonly ((ref: PrRef) => Promise<LoadedUnit>)[]): Promise<LoadedUnit> {
    for (const read of tries) {
      const loaded = await read(ref);
      if (await stands(loaded)) return loaded;
    }
    throw new ModelRefusal("moved", new ModelFailure("moved").view().error);
  }

  async function pushedSince(loaded: LoadedUnit, action: UnitAction): Promise<boolean> {
    switch (action.action) {
      case "close":
        return movedSince(loaded, () => true);
      case "mark":
        return movedSince(loaded, (pr) => pr === action.part.pr);
      case "mark_parts":
      case "withdraw":
        return movedSince(loaded, (pr) => action.parts.some((part) => part.pr === pr));
      default:
        return false;
    }
  }

  function situationOf({ triaged, threads }: LoadedUnit, history: readonly RecordEvent[], dir: string) {
    return desk.at(triaged, buildUnitView(triaged, threads, history).depth, dir);
  }

  async function withReading(
    view: UnitView,
    settings: Settings,
    triaged: TriagedUnit,
    unit: string,
    dir: string,
  ): Promise<UnitView> {
    if (!(await readingIsOn(configDir))) return view;
    const all = await readTimes(recordFolders(settings));
    return {
      ...view,
      minutes: unitMinutes(triaged, view.depth, readUnits(all, localDay(now()))),
      reading: readingOf(view, triaged, unit, dir, await readTime(dir, unit), all),
    };
  }

  async function viewOf(
    loaded: LoadedUnit,
    side: ModelSide,
    { unit, history }: UnitRecord,
    dir: string,
  ): Promise<UnitView> {
    const { triaged } = loaded;
    const settings = await readSettings(configDir);
    const view = await withReading(guidedView(loaded, side, history), settings, triaged, unit, dir);
    const { command } = contextAsk(settings, triaged);
    return withCards(
      { ...withLinks(view, settings, triaged), about: aboutOf(layersOf(triaged.unit), command) },
      await desk.at(triaged, view.depth, dir),
    );
  }

  async function addTime(ref: PrRef, spent: Omit<TimeRequest, "ref">): Promise<ReadingView | null> {
    if (!(await readingIsOn(configDir))) return null;
    const dir = await recordDirOf(ref);
    const loaded = await current(ref);
    const { triaged, threads } = loaded;
    if (!refsOf(triaged).some((member) => held.has(refKey(member)))) hold(loaded);
    const settings = await readSettings(configDir);
    const { unit, history } = recordOf(await readRecords(dir), dir, triaged);
    const view = withGuide(buildUnitView(triaged, threads, history), await guideFor(settings, ref, triaged));
    const size = {
      unit,
      depth: view.depth,
      lines: view.layers.reduce((sum, layer) => sum + layer.logicLines, 0),
      prs: view.layers.length,
    };
    const time = await keepTime(configDir, dir, size, knownTime(view, spent), localDay(now()));
    if (time === "off") return null;
    return readingOf(view, triaged, unit, dir, time, await readTimes(recordFolders(settings)));
  }

  async function apply(ref: PrRef, action: UnitAction): Promise<UnitView> {
    const dir = await recordDirOf(ref);
    let loaded = await current(ref);
    if (await pushedSince(loaded, action)) loaded = await load(ref);
    const { triaged } = loaded;
    const { path, unit, history } = recordOf(await readRecords(dir), dir, triaged);
    const side = await modelSide(ref, triaged);
    const view = guidedView(loaded, side, history);
    const at = localIso(now());
    const added = newEvents(action, triaged, unit, view, unitEvents(triaged, history), at);
    const parts = partsShown(action, view);
    if (action.action === "opened" || parts.length > 0) {
      const situation = await desk.at(triaged, view.depth, dir);
      if (situation && action.action === "opened") added.push(...matchedEvents(situation, at));
      else if (situation) added.push(...offerEvents(situation, parts, at));
    }
    hold(loaded);
    if (added.length === 0) return viewOf(loaded, side, { unit, history }, dir);
    await appendEvents(path, added);
    const after = [...history, ...added];
    if (action.action === "close") await writeRecordPage(path, renderRecordPage(after));
    return viewOf(loaded, side, { unit, history: after }, dir);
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
    const side = await modelSide(ref, loaded.triaged);
    if (step.events.length > 0) await appendEvents(record.path, step.events);
    return viewOf(loaded, side, { unit: record.unit, history: [...record.history, ...step.events] }, dir);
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
      const { refs, requested, incomplete } = await listMyPrs(run, QUEUE_PRS, "open");
      const direct = await listDirectAsks(run, QUEUE_PRS);
      const asked = new Set((direct ?? requested).map(refKey));
      const hints = new Map<string, QueueHints>();
      const signalsOf = ({ pr, byPerson }: TriagedLayer, dir: string | null): PrSignals => ({
        due: (dir === null ? undefined : hints.get(dir)?.dues.get(pr.ref.number)) ?? null,
        ask: byPerson && asked.has(refKey(pr.ref)) ? { by: direct === null ? null : pr.author } : null,
      });
      for (const ref of refs) await packFor(ref);
      const { loaded, unread } = await loadPrs(run, refs);
      const read = recordReader();
      const hiddenKeys = await readHidden(configDir);
      const at = now();
      const today = localDay(at);
      const times = (await readingIsOn(configDir)) ? await readTimes(recordFolders(settings)) : [];
      const ownPace = readUnits(times, today);
      const open: QueueUnit[] = [];
      const hidden: QueueUnit[] = [];
      let closedUnits = 0;
      for (const unit of await triageUnits(loaded, packFor)) {
        const [bottom] = refsOf(unit);
        const dir = bottom ? recordDirFor(settings, bottom) : null;
        const events = dir === null ? [] : unitEvents(unit, recordOf(await read(dir), dir, unit).history);
        if (deriveState(events, currentParts(unit)).endState !== null) {
          closedUnits++;
          continue;
        }
        if (dir !== null && !hints.has(dir)) hints.set(dir, await ticketHints(settings, dir, at));
        const signals = unit.layers.map((layer) => signalsOf(layer, dir));
        const shown = candidate(unit, events, settings, signals, today, ownPace);
        (isHidden(refsOf(unit), hiddenKeys) ? hidden : open).push(shown);
      }
      const ticketNotices = [...new Set([...hints.values()].flatMap(({ notice }) => notice ?? []))];
      return {
        items: rankUnits(open),
        hidden,
        closedUnits,
        unread,
        searchIncomplete: incomplete,
        askedUnread: direct === null,
        ...(ticketNotices.length > 0 && { ticketNotices }),
      };
    },

    hide: (refs, hidden) => appendHidden(configDir, now(), refs, hidden),

    async unit(ref) {
      const dir = await recordDirOf(ref);
      const loaded = await load(ref);
      hold(loaded);
      const { triaged } = loaded;
      const record = recordOf(await readRecords(dir), dir, triaged);
      return viewOf(loaded, await modelSide(ref, triaged), record, dir);
    },

    async context(ref, again, signal) {
      const { triaged } = await current(ref);
      const { call } = contextAsk(await readSettings(configDir), triaged);
      if (call === null) throw new UserError(`no context command runs for ${triaged.id}. Reload the page.`);
      wanted.set(triaged.id, call.key);
      const kept = answered.get(triaged.id);
      if (!again && kept?.key === call.key) return kept;
      return joinedRun(triaged.id, call, signal);
    },

    act(ref, action) {
      return inTurn(() => apply(ref, action));
    },

    cardAct(ref, action) {
      return inTurn(() => applyCard(ref, action));
    },

    time: addTime,

    async readingTime(request) {
      if ("on" in request) await turnReading(configDir, request.on);
      else await deleteTimes(configDir, recordFolders(await readSettings(configDir)));
    },

    async recordPage(ref) {
      const dir = await recordDirOf(ref);
      const { triaged } = await current(ref);
      return renderRecordPage(recordOf(await readRecords(dir), dir, triaged).history);
    },

    async guideSource(ref) {
      if (modelRouteFor(await readSettings(configDir), ref) === "off") throw modelRouteOff(configDir, ref);
      return sentSource(await standing(ref, [load, load]));
    },

    async modelUnit(ref) {
      const dir = await recordDirOf(ref);
      const loaded = await standing(ref, [current, load, load]);
      hold(loaded);
      const { triaged, threads } = loaded;
      const source = sentSource(loaded);
      const { history } = recordOf(await readRecords(dir), dir, triaged);
      return {
        ref: refsOf(triaged)[0] ?? ref,
        version: versionOf(triaged),
        source,
        guide: guidedView(loaded, await modelSide(ref, triaged), history).guide,
        confirm: () => confirm(loaded),
        asked: (part, prepare) =>
          inTurn(async () => {
            const { path, unit, history } = recordOf(await readRecords(dir), dir, triaged);
            const view = buildUnitView(triaged, threads, history);
            const situation = await desk.at(triaged, view.depth, dir);
            const turn = prepare({ cards: situation && cardsView(situation) });
            const { layer, hunk } = hunkAt(view, part);
            const place = { ...hunk.part, commit: layer.commit, range: hunk.newRange };
            await appendEvents(path, [
              { type: "question_asked", at: localIso(now()), unit, ...place, scope: turn.scope, turn: turn.turn },
            ]);
            return turn;
          }),
        storeGuide: (guide, signal) =>
          inTurn(async () => {
            await confirm(loaded);
            await writeGuide(configDir, guide, signal);
          }),
      };
    },
  };
}
