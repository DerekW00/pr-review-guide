import { resolve } from "node:path";
import {
  caseRef,
  cardsView,
  caseView,
  caseWords,
  dayOf,
  eventsOfItem,
  foldCards,
  inTimeOrder,
  isOver,
  isUsedUp,
  ownShown,
  ownSituation,
  ownStep,
  runningSession,
  selectStudy,
  stillOffered,
  studyMatch,
  studySessions,
  studyView,
  UNREAD_TEXTS,
  type Card,
  type CardAction,
  type CardSituation,
  type HistoryEvent,
  type PublicCase,
  type RecordEvent,
  type SessionItem,
  type SkipCause,
  type StudyAction,
  type StudyCaseItem,
  type StudyEvent,
  type StudyItemView,
  type StudyOwnItem,
  type StudyReply,
  type StudySession,
  type StudySettings,
  type StudyView,
  type Teaching,
} from "@prg/core";
import { readAllRecords } from "./all-records.js";
import { parseRef } from "./args.js";
import { CASES_FILE, readCases } from "./case-store.js";
import { CARDS_DIR, readCards } from "./card-store.js";
import { localIso } from "./clock.js";
import { UserError } from "./errors.js";
import { GhError, loadHunkAt, loadHunkAtLine, type Runner } from "./gh.js";
import { appendEvents, type RecordFile } from "./record-store.js";
import { cardPackLoader, readCardPack } from "./rule-packs.js";
import { readSettings } from "./settings.js";
import { appendStudyEvents, readStudyLog } from "./study-log.js";
import { studyOf } from "./study-settings.js";
import { teachingOf } from "./teaching-settings.js";
import { createCardDesk } from "./unit-cards.js";

const STEP_REFUSED = "This item cannot take that step now. Reload the page.";
const NOTHING_TO_STUDY = "There is nothing to study now.";
const TEACHING_OFF = "Teaching is off in the settings, so there is nothing to study.";

export interface StudyDesk {
  view(): Promise<StudyView>;
  act(action: StudyAction): Promise<StudyReply>;
}

export interface StudyDeskOptions {
  readonly run: Runner;
  readonly configDir: string;
  readonly now: () => Date;
  readonly cardsDir?: string;
  readonly casesFile?: string;
}

interface Snapshot {
  readonly at: string;
  readonly teaching: Teaching;
  readonly study: StudySettings;
  readonly cards: ReadonlyMap<string, Card>;
  readonly cases: readonly PublicCase[];
  readonly records: readonly { readonly folder: string; readonly records: readonly RecordFile[] }[];
  readonly history: readonly HistoryEvent[];
  readonly log: readonly StudyEvent[];
  readonly sessions: readonly StudySession[];
}

interface Target {
  readonly session: string;
  readonly index: number;
  readonly entry: SessionItem;
}

type Cause = Exclude<SkipCause, "owner">;

interface Unshown {
  readonly kind: "unread";
  readonly cause: Cause;
}

interface OwnShown {
  readonly kind: "own";
  readonly item: StudyOwnItem;
  readonly situation: CardSituation;
  readonly code: string;
  readonly path: string;
}

interface CaseShown {
  readonly kind: "case";
  readonly item: StudyCaseItem;
  readonly each: PublicCase;
  readonly card: Card;
  readonly code: string;
  readonly headSha: string;
}

type Shown = OwnShown | CaseShown | Unshown;

type ItemAction = Exclude<StudyAction, { action: "start" | "end" }>;

function refusal(): UserError {
  return new UserError(STEP_REFUSED);
}

function unshown(cause: Cause): Unshown {
  return { kind: "unread", cause };
}

function sameId(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function recordHolding({ records }: Snapshot, item: StudyOwnItem) {
  const { card, unit, commit, part } = item;
  return records
    .flatMap(({ folder, records: files }) => files.map((file) => ({ folder, file })))
    .find(({ file }) =>
      file.events.some(
        (event) =>
          event.type === "card_matched" &&
          event.card === card &&
          event.commit === commit &&
          sameId(event.unit, unit) &&
          event.pr === part.pr &&
          event.path === part.path &&
          event.contentHash === part.contentHash &&
          event.occurrence === part.occurrence,
      ),
    );
}

function itemView(
  shown: Shown,
  { session, index, entry: { state } }: Target,
  log: readonly StudyEvent[],
): StudyItemView {
  if (shown.kind === "unread") return { kind: "unread", index, state, text: UNREAD_TEXTS[shown.cause] };
  if (shown.kind === "case") {
    const { each, card, code, headSha } = shown;
    const words = caseWords(log, session, index);
    const view = caseView({ each, card, text: code, changed: headSha !== each.headSha, state, words });
    return { kind: "case", index, state, case: view };
  }
  const { item, situation, code } = shown;
  const card = cardsView(situation).open;
  if (!card) return { kind: "unread", index, state, text: UNREAD_TEXTS.unread };
  return { kind: "own", index, state, unit: item.unit, commit: item.commit, code, card };
}

export function createStudyDesk({
  run,
  configDir,
  now,
  cardsDir = CARDS_DIR,
  casesFile = CASES_FILE,
}: StudyDeskOptions): StudyDesk {
  const cardDesk = createCardDesk({ run, configDir, cardsDir, now });
  const hunks = new Map<string, string | null>();
  const caseHunks = new Map<string, { text: string; headSha: string } | null>();
  let lastAct: Promise<unknown> = Promise.resolve();

  async function snapshot(): Promise<Snapshot> {
    const settings = await readSettings(configDir);
    const records = await readAllRecords(settings);
    const history = inTimeOrder(
      records.flatMap(({ folder, records: files }): HistoryEvent[] =>
        files.flatMap((file) => file.events.map((event) => ({ folder, event }))),
      ),
    );
    const log = await readStudyLog(configDir);
    return {
      at: localIso(now()),
      teaching: teachingOf(settings),
      study: studyOf(settings),
      cards: await readCards(cardsDir),
      cases: await readCases(casesFile),
      records,
      history,
      log,
      sessions: studySessions(log, history),
    };
  }

  function planOf({ at, history, log, cards, cases, teaching, study }: Snapshot) {
    return selectStudy({ now: at, history, log, cards: [...cards.values()], cases, teaching, study });
  }

  function viewOf(shot: Snapshot, session: StudySession | null): StudyView {
    const { teaching, history, cards, cases } = shot;
    return studyView({ plan: planOf(shot), off: !teaching.teaching, session, history, cards, cases });
  }

  function currentSession({ at, sessions }: Snapshot): StudySession | null {
    return (
      runningSession(sessions, at) ??
      sessions.findLast((session) => isOver(session) && dayOf(session.startedAt) === dayOf(at)) ??
      null
    );
  }

  function find({ sessions }: Snapshot, id: string): StudySession {
    const session = sessions.find((each) => each.id === id);
    if (!session) throw refusal();
    return session;
  }

  function targetOf(session: StudySession, index: number): Target {
    const entry = session.items[index];
    if (!entry) throw refusal();
    return { session: session.id, index, entry };
  }

  async function hunkOf(key: string, item: StudyOwnItem): Promise<string | null | Unshown> {
    const held = hunks.get(key);
    if (held !== undefined) return held;
    const ref = parseRef(item.unit);
    let text: string | null = null;
    try {
      if (ref) text = await loadHunkAt(run, { ...ref, number: item.part.pr }, item.commit, item.part);
    } catch (error) {
      if (!(error instanceof GhError) || error.kind !== "other") throw error;
      return unshown("unread");
    }
    hunks.set(key, text);
    return text;
  }

  async function loadOwn(
    shot: Snapshot,
    target: Target,
    item: StudyOwnItem,
    before: OwnShown | null,
  ): Promise<Shown> {
    const { session, index, entry } = target;
    const { history, teaching, cards, at } = shot;
    const states = foldCards(history, teaching.gapDays);
    if (entry.state === "open") {
      const mine = new Set<RecordEvent>(eventsOfItem(history, session, item));
      const elsewhere = history.filter(({ event }) => !mine.has(event));
      const offered = stillOffered(item, states, at) && !isUsedUp(item, elsewhere, teaching.promptCap);
      if (!offered) return unshown("changed");
    }
    const found = recordHolding(shot, item);
    const ref = parseRef(item.unit);
    if (!found || !ref) return unshown("gone");
    if (!cards.has(item.card)) return unshown("unread");
    const code = await hunkOf(`${session}/${index}`, item);
    if (code === null) return unshown("gone");
    if (typeof code !== "string") return code;

    const pack = await cardPackLoader(await readCardPack(), configDir)(ref);
    const folder = resolve(found.folder);
    const anchor = item.meeting === 2 ? states.get(item.card)?.anchor : null;
    const earlier = before ? before.situation.earlier : anchor ? await cardDesk.earlier(anchor, folder) : null;
    const situation = ownSituation({
      session,
      item,
      match: studyMatch(item, code, pack),
      folder,
      history,
      cards,
      states,
      earlier,
      teaching,
    });
    return { kind: "own", item, situation, code, path: found.file.path };
  }

  async function loadCase(shot: Snapshot, { session, index }: Target, item: StudyCaseItem): Promise<Shown> {
    const each = shot.cases.find((other) => other.id === item.case);
    if (!each) return unshown("gone");
    const card = shot.cards.get(item.card);
    if (!card) return unshown("unread");

    const key = `${session}/${index}`;
    let held = caseHunks.get(key);
    if (held === undefined) {
      try {
        const { headSha, path, line, side } = each;
        held = await loadHunkAtLine(run, caseRef(each), headSha, { path, line, side });
      } catch (error) {
        if (!(error instanceof GhError) || error.kind !== "other") throw error;
        return unshown("unread");
      }
      caseHunks.set(key, held);
    }
    if (held === null) return unshown("gone");
    return { kind: "case", item, each, card, code: held.text, headSha: held.headSha };
  }

  async function load(shot: Snapshot, target: Target, before: Shown | null = null): Promise<Shown> {
    const { item, cause } = target.entry;
    if (cause !== null && cause !== "owner") return unshown(cause);
    if (before?.kind === "unread") return before;
    if (item.kind === "case") return loadCase(shot, target, item);
    return loadOwn(shot, target, item, before?.kind === "own" ? before : null);
  }

  async function reply(id: string, index: number | null, before: Shown | null = null): Promise<StudyReply> {
    const shot = await snapshot();
    const session = find(shot, id);
    const view = viewOf(shot, session);
    if (index === null) return { view, item: null };
    const target = targetOf(session, index);
    return { view, item: itemView(await load(shot, target, before), target, shot.log) };
  }

  async function append(events: StudyEvent[]): Promise<void> {
    await appendStudyEvents(configDir, events);
  }

  async function start(): Promise<StudyReply> {
    const shot = await snapshot();
    if (!shot.teaching.teaching) throw new UserError(TEACHING_OFF);
    const running = runningSession(shot.sessions, shot.at);
    if (running) return reply(running.id, null);

    const { items } = planOf(shot);
    if (items.length === 0) throw new UserError(NOTHING_TO_STUDY);
    const day = dayOf(shot.at);
    const id = `${day}-${shot.sessions.filter((each) => dayOf(each.startedAt) === day).length + 1}`;
    await append([{ type: "study_started", at: shot.at, session: id, items: [...items] }]);
    return reply(id, null);
  }

  async function end(id: string): Promise<StudyReply> {
    const shot = await snapshot();
    if (find(shot, id).endedAt === null) await append([{ type: "study_ended", at: shot.at, session: id }]);
    return reply(id, null);
  }

  async function record({ path }: OwnShown, events: readonly RecordEvent[]): Promise<void> {
    if (events.length > 0) await appendEvents(path, events);
  }

  function mayTake(shown: OwnShown, { session, entry }: Target, history: readonly HistoryEvent[], step: CardAction) {
    if (entry.state === "skipped" || entry.state === "not_applicable") return false;
    if (entry.state !== "done") return true;
    if (step.action === "open_card") return true;
    return (
      step.action === "card_not_applicable" &&
      !eventsOfItem(history, session, shown.item).some((event) => event.type === "card_not_applicable")
    );
  }

  async function skip(shot: Snapshot, target: Target, shown: Shown): Promise<void> {
    const { session, index, entry } = target;
    if (entry.state !== "open" && entry.state !== "answered") throw refusal();
    const base = { at: shot.at, session, item: index };
    if (shown.kind === "unread") return append([{ type: "study_item_skipped", ...base, cause: shown.cause }]);
    if (shown.kind === "own") {
      const step = ownStep(shown.situation, session, { action: "skip_card", card: shown.item.card }, shot.at);
      if (step.ok && step.events.length > 0) return record(shown, step.events);
    } else if (entry.state === "open") {
      const { case: name, card } = shown.item;
      return append([{ type: "case_skipped", ...base, case: name, card, commit: shown.each.headSha }]);
    }
    return append([{ type: "study_item_skipped", ...base, cause: "owner" }]);
  }

  async function take(shot: Snapshot, target: Target, shown: Shown, action: ItemAction): Promise<void> {
    const { session, index, entry } = target;
    const { at, history } = shot;
    switch (action.action) {
      case "show":
        if (shown.kind === "own" && entry.state === "open") {
          await record(shown, ownShown(shown.situation, session, at));
        }
        return;
      case "skip_item":
        return skip(shot, target, shown);
      case "step": {
        if (shown.kind !== "own" || !mayTake(shown, target, history, action.step)) throw refusal();
        const step = ownStep(shown.situation, session, action.step, at);
        if (!step.ok) throw refusal();
        return record(shown, step.events);
      }
      case "answer_case": {
        if (shown.kind !== "case" || entry.state !== "open") throw refusal();
        const { case: name, card } = shown.item;
        const fields = { at, session, item: index, case: name, card, commit: shown.each.headSha };
        return append([{ type: "case_answered", ...fields, words: action.words }]);
      }
      case "mark_case": {
        if (shown.kind !== "case" || entry.state !== "answered") throw refusal();
        const { points, version } = shown.card;
        if (!action.ticked.every((id) => points.some((point) => point.id === id))) throw refusal();
        const { case: name, card } = shown.item;
        return append([
          {
            type: "case_self_marked",
            at,
            session,
            item: index,
            case: name,
            card,
            commit: shown.each.headSha,
            cardVersion: version,
            points: Object.fromEntries(points.map((point) => [point.id, action.ticked.includes(point.id)])),
          },
        ]);
      }
    }
  }

  async function apply(action: StudyAction): Promise<StudyReply> {
    if (action.action === "start") return start();
    if (action.action === "end") return end(action.session);
    const shot = await snapshot();
    const session = find(shot, action.session);
    const target = targetOf(session, action.item);
    if (session.endedAt !== null && action.action !== "show") throw refusal();
    if (!shot.teaching.teaching) throw new UserError(TEACHING_OFF);
    const shown = await load(shot, target);
    if (session.endedAt === null) await take(shot, target, shown, action);
    return reply(session.id, action.item, shown);
  }

  return {
    async view() {
      const shot = await snapshot();
      return viewOf(shot, currentSession(shot));
    },

    act(action) {
      const turn = () => apply(action);
      const result = lastAct.then(turn, turn);
      lastAct = result;
      return result;
    },
  };
}
