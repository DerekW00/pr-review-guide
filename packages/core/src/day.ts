import { DEPTHS, type Depth } from "./types.js";

export type QueueReason =
  | { readonly kind: "due"; readonly label: string; readonly due: string | null; readonly inDays: number }
  | { readonly kind: "asked"; readonly by: string | null }
  | { readonly kind: "waiting"; readonly prs: number }
  | { readonly kind: "age"; readonly days: number };

export interface RankKeys {
  readonly id: string;
  readonly depth: Depth;
  readonly createdAt: string;
  readonly reason: QueueReason;
  readonly waiting: number;
}

export interface TicketDue {
  readonly label: string;
  readonly due: string | null;
  readonly urgent: boolean;
}

export interface PrSignals {
  readonly due: TicketDue | null;
  readonly ask: { readonly by: string | null } | null;
}

type DueReason = Extract<QueueReason, { kind: "due" }>;

const DAY_MS = 86_400_000;
const DUE_WITHIN_DAYS = 1;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const byId = new Intl.Collator("en", { numeric: true });

function daysBetween(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;
}

function dueReason({ label, due, urgent }: TicketDue, today: string): DueReason | null {
  if (due === null) return urgent ? { kind: "due", label, due, inDays: 0 } : null;
  const inDays = daysBetween(today, due);
  return urgent || inDays <= DUE_WITHIN_DAYS ? { kind: "due", label, due, inDays } : null;
}

export function queueReason(prs: readonly PrSignals[], openedOn: string, today: string): QueueReason {
  const [due] = prs
    .flatMap((pr) => (pr.due && dueReason(pr.due, today)) ?? [])
    .sort((a, b) => a.inDays - b.inDays);
  if (due) return due;
  const ask = prs.find((pr) => pr.ask !== null)?.ask;
  if (ask) return { kind: "asked", by: ask.by };
  if (prs.length > 1) return { kind: "waiting", prs: prs.length - 1 };
  return { kind: "age", days: Math.max(0, daysBetween(openedOn, today)) };
}

export function shortDate(day: string): string {
  const [, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[(month ?? 0) - 1]}`;
}

function dueText({ label, due, inDays }: DueReason): string {
  if (due !== null && inDays < 0) return `overdue since ${shortDate(due)} (${label})`;
  if (due !== null && inDays === 0) return `due today (${label})`;
  if (due !== null && inDays === 1) return `due tomorrow (${label})`;
  return `urgent (${label})`;
}

function textOf(reason: QueueReason): string {
  switch (reason.kind) {
    case "due":
      return dueText(reason);
    case "asked":
      return reason.by === null ? "asks you or your team" : `${reason.by} asks for your review`;
    case "waiting":
      return reason.prs === 1 ? "1 PR waits for this" : `${reason.prs} PRs wait for this`;
    case "age":
      if (reason.days === 0) return "opened today";
      return reason.days === 1 ? "open for 1 day" : `open for ${reason.days} days`;
  }
}

export function queueReasonText(row: { readonly reason: QueueReason; readonly conflict: boolean }): string {
  return row.conflict ? `${textOf(row.reason)} · conflict` : textOf(row.reason);
}

function waitsRank({ kind }: QueueReason): number {
  if (kind === "due") return 0;
  return kind === "asked" ? 1 : 2;
}

function dueRank(reason: QueueReason): number {
  return reason.kind === "due" ? reason.inDays : 0;
}

function inRankOrder(a: RankKeys, b: RankKeys): number {
  return (
    waitsRank(a.reason) - waitsRank(b.reason) ||
    dueRank(a.reason) - dueRank(b.reason) ||
    DEPTHS.indexOf(b.depth) - DEPTHS.indexOf(a.depth) ||
    b.waiting - a.waiting ||
    a.createdAt.localeCompare(b.createdAt) ||
    byId.compare(a.id, b.id)
  );
}

export function rankUnits<T extends RankKeys>(units: readonly T[]): T[] {
  return [...units].sort(inRankOrder);
}

export function placeUnit<T extends RankKeys>(onScreen: readonly T[], unit: T): T[] {
  const next = onScreen.findIndex((each) => inRankOrder(unit, each) < 0);
  return next === -1 ? [...onScreen, unit] : onScreen.toSpliced(next, 0, unit);
}

export function keepOrder<T extends { readonly id: string }>(onScreen: readonly T[], ranked: readonly T[]): T[] {
  const byRow = new Map(ranked.map((unit) => [unit.id, unit]));
  const shown = new Set(onScreen.map(({ id }) => id));
  return [...onScreen.flatMap(({ id }) => byRow.get(id) ?? []), ...ranked.filter(({ id }) => !shown.has(id))];
}
