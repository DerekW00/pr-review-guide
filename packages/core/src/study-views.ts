import type { Card, CardPoint } from "./card-file.js";
import type { HistoryEvent } from "./card-state.js";
import type { OpenCardView } from "./card-views.js";
import type { PublicCase } from "./public-case.js";
import type { SkipCause, StudyItem } from "./study-record.js";
import type { StudyPlan } from "./study-select.js";
import {
  eventsOfItem,
  isOver,
  type SessionItem,
  type StudyItemState,
  type StudySession,
} from "./study-session.js";

export interface CaseView {
  readonly title: string;
  readonly draft: boolean;
  readonly question: string;
  readonly repo: string;
  readonly pr: number;
  readonly url: string;
  readonly license: string;
  readonly path: string;
  readonly commit: string;
  readonly code: string;
  readonly changed: boolean;
  readonly words: string | null;
  readonly reveal: {
    readonly decision: string;
    readonly look: string;
    readonly limits: string | null;
    readonly points: readonly CardPoint[];
  } | null;
}

export interface StudyLine {
  readonly kind: StudyItem["kind"];
  readonly title: string;
  readonly place: string;
  readonly reason: string;
}

export interface StudyItemLine extends StudyLine {
  readonly state: StudyItemState;
  readonly fact: string;
}

export interface StudyView {
  readonly off: boolean;
  readonly due: number;
  readonly waiting: readonly string[];
  readonly next: readonly StudyLine[];
  readonly session: {
    readonly id: string;
    readonly over: boolean;
    readonly items: readonly StudyItemLine[];
  } | null;
}

export type StudyItemView =
  | {
      readonly kind: "own";
      readonly index: number;
      readonly state: StudyItemState;
      readonly unit: string;
      readonly commit: string;
      readonly code: string;
      readonly card: OpenCardView;
    }
  | { readonly kind: "case"; readonly index: number; readonly state: StudyItemState; readonly case: CaseView }
  | { readonly kind: "unread"; readonly index: number; readonly state: StudyItemState; readonly text: string };

export interface StudyReply {
  readonly view: StudyView;
  readonly item: StudyItemView | null;
}

export const UNREAD_TEXTS: Readonly<Record<Exclude<SkipCause, "owner">, string>> = {
  unread: "The code could not be read.",
  gone: "The code is no longer available.",
  changed: "This card changed after the session started, so it is not asked here.",
};

const EXTRA_PRACTICE = " Extra practice: no card moved forward.";

interface StudyViewInput {
  readonly plan: StudyPlan;
  readonly off: boolean;
  readonly session: StudySession | null;
  readonly history: readonly HistoryEvent[];
  readonly cards: ReadonlyMap<string, Card>;
  readonly cases: readonly PublicCase[];
}

function titleOf({ cards }: StudyViewInput, card: string): string {
  return cards.get(card)?.title ?? card;
}

function lineOf(input: StudyViewInput, item: StudyItem): StudyLine {
  const { kind, card, reason } = item;
  const title = titleOf(input, card);
  if (item.kind === "own") return { kind, title, place: `${item.part.path} (${item.unit})`, reason };
  const found = input.cases.find((each) => each.id === item.case);
  return { kind, title, place: found ? `${found.repo}#${found.pr}` : item.case, reason };
}

function doneText(input: StudyViewInput, session: string, { item }: SessionItem): string {
  if (item.kind === "case") return "Answer and points recorded.";
  if (item.meeting === 1) return "Card opened.";
  const answered = eventsOfItem(input.history, session, item).some((event) => event.type === "prompt_answered");
  return answered ? "Answer and points recorded." : "Points recorded.";
}

function outcomeOf(input: StudyViewInput, session: string, each: SessionItem): string {
  switch (each.state) {
    case "done":
      return doneText(input, session, each);
    case "answered":
      return "Answer recorded, points not saved.";
    case "skipped":
      return each.cause === null || each.cause === "owner" ? "Skipped." : `Not shown: ${notShown(each.cause)}`;
    case "not_applicable":
      return "Marked not applicable.";
    case "open":
      return "Not reached.";
  }
}

function notShown(cause: Exclude<SkipCause, "owner">): string {
  const text = UNREAD_TEXTS[cause];
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function factOf(input: StudyViewInput, session: string, each: SessionItem): string {
  const practised = each.item.kind === "case" && (each.state === "done" || each.state === "answered");
  return `${outcomeOf(input, session, each)}${practised ? EXTRA_PRACTICE : ""}`;
}

function sessionView(input: StudyViewInput, session: StudySession): NonNullable<StudyView["session"]> {
  const items = session.items.map((each) => ({
    ...lineOf(input, each.item),
    state: each.state,
    fact: factOf(input, session.id, each),
  }));
  return { id: session.id, over: isOver(session), items };
}

export function studyView(input: StudyViewInput): StudyView {
  const { plan, off, session } = input;
  return {
    off,
    due: plan.due,
    waiting: plan.waiting.map(
      ({ card, dueOn }) =>
        `${titleOf(input, card)} Due since ${dueOn}. It waits for another closed change of yours with this decision.`,
    ),
    next: plan.items.map((item) => lineOf(input, item)),
    session: session && sessionView(input, session),
  };
}
