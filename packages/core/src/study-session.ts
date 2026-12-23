import { dayOf, type HistoryEvent } from "./card-state.js";
import { sessionEvents, type CardEvent } from "./record.js";
import type { SkipCause, StudyEvent, StudyItem, StudyOwnItem } from "./study-record.js";

export type StudyItemState = "open" | "answered" | "done" | "skipped" | "not_applicable";

export interface SessionItem {
  readonly item: StudyItem;
  readonly state: StudyItemState;
  readonly at: string | null;
  readonly cause: SkipCause | null;
}

export interface StudySession {
  readonly id: string;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly items: readonly SessionItem[];
}

const RUNNING_MS = 12 * 60 * 60 * 1000;

interface Settling {
  readonly done: string | undefined;
  readonly notApplicable: string | undefined;
  readonly skipped: { readonly at: string; readonly cause: SkipCause } | undefined;
  readonly answered: boolean;
}

function settled({ done, notApplicable, skipped, answered }: Settling): Omit<SessionItem, "item"> {
  if (done !== undefined) return { state: "done", at: done, cause: null };
  if (notApplicable !== undefined) return { state: "not_applicable", at: notApplicable, cause: null };
  if (skipped) return { state: "skipped", at: skipped.at, cause: skipped.cause };
  return { state: answered ? "answered" : "open", at: null, cause: null };
}

export function eventsOfItem(
  history: readonly HistoryEvent[],
  session: string,
  item: StudyOwnItem,
): Extract<CardEvent, { card: string }>[] {
  const unit = item.unit.toLowerCase();
  return sessionEvents(
    history.map(({ event }) => event),
    session,
  ).filter(
    (event): event is Extract<CardEvent, { card: string }> =>
      "card" in event && event.card === item.card && event.unit.toLowerCase() === unit,
  );
}

function completes(event: CardEvent, { meeting }: StudyOwnItem): boolean {
  if (meeting === 1) return event.type === "card_shown" && event.view === "full";
  return event.type === "card_self_marked";
}

function ownSettling(item: StudyOwnItem, events: readonly CardEvent[]): Settling {
  const skip = events.find((event) => event.type === "prompt_skipped");
  return {
    done: events.find((event) => completes(event, item))?.at,
    notApplicable: events.find((event) => event.type === "card_not_applicable")?.at,
    skipped: skip && { at: skip.at, cause: "owner" },
    answered: events.some((event) => event.type === "prompt_answered"),
  };
}

function caseSettling(events: readonly StudyEvent[]): Settling {
  const skip = events.find((event) => event.type === "case_skipped");
  return {
    done: events.find((event) => event.type === "case_self_marked")?.at,
    notApplicable: undefined,
    skipped: skip && { at: skip.at, cause: "owner" },
    answered: events.some((event) => event.type === "case_answered"),
  };
}

export function caseWords(log: readonly StudyEvent[], session: string, index: number): string | null {
  const answered = log
    .filter((event) => event.type === "case_answered")
    .find((event) => event.session === session && event.item === index);
  return answered?.words ?? null;
}

function sessionItem(
  item: StudyItem,
  index: number,
  id: string,
  log: readonly StudyEvent[],
  history: readonly HistoryEvent[],
): SessionItem {
  const mine = log.filter((event) => event.session === id && "item" in event && event.item === index);
  const own = item.kind === "own" ? ownSettling(item, eventsOfItem(history, id, item)) : caseSettling(mine);
  const skip = mine.find((event) => event.type === "study_item_skipped");
  return { item, ...settled(skip ? { ...own, skipped: skip } : own) };
}

export function studySessions(log: readonly StudyEvent[], history: readonly HistoryEvent[]): StudySession[] {
  return log
    .filter((event) => event.type === "study_started")
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .map(({ session: id, at, items }) => ({
      id,
      startedAt: at,
      endedAt: log.find((event) => event.type === "study_ended" && event.session === id)?.at ?? null,
      items: items.map((item, index) => sessionItem(item, index, id, log, history)),
    }));
}

export function isSettled({ state }: SessionItem): boolean {
  return state !== "open" && state !== "answered";
}

export function isOver({ endedAt, items }: StudySession): boolean {
  return endedAt !== null || items.every(isSettled);
}

export function completedOn({ items }: StudySession): string | null {
  if (!items.every(isSettled) || !items.some((item) => item.state === "done")) return null;
  const last = items
    .flatMap((item) => (item.at === null ? [] : [item.at]))
    .sort((a, b) => Date.parse(a) - Date.parse(b))
    .at(-1);
  return last === undefined ? null : dayOf(last);
}

export function runningSession(sessions: readonly StudySession[], now: string): StudySession | null {
  return (
    sessions.findLast(
      (session) => !isOver(session) && Date.parse(now) - Date.parse(session.startedAt) < RUNNING_MS,
    ) ?? null
  );
}
