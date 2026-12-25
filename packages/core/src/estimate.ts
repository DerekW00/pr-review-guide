import { isReadToEnd, type TimeFile } from "./reading-time.js";
import type { Depth } from "./types.js";

export interface UnitSize {
  readonly depth: Depth;
  readonly lines: number;
  readonly prs: number;
}

export interface ReadUnit {
  readonly kind: "light" | "heavy";
  readonly y: number;
  readonly day: string;
}

export interface Minutes {
  readonly shown: number | "over_90";
  readonly units: number;
}

const START_MINUTES: Readonly<Record<Depth, number>> = { Skim: 1, Standard: 5, Deep: 10, Critical: 15 };
const MINUTES_PER_EXTRA_PR = 2;
const FASTEST_MINUTES_PER_LINE = 0.15;
const Y_LIMIT = Math.log(8);
const C_LIMIT = Math.log(3);
const FEWEST_UNITS = 5;
const MOST_UNITS = 12;
const SHOWN_STEPS = [1, 2, 3, 5, 7, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 90];

function kindOf(depth: Depth): ReadUnit["kind"] {
  return depth === "Deep" || depth === "Critical" ? "heavy" : "light";
}

function startMinutes({ depth, prs }: UnitSize): number {
  return START_MINUTES[depth] + MINUTES_PER_EXTRA_PR * (prs - 1);
}

function sizeMinutes(lines: number): number {
  return Math.max(0.8 * lines ** 0.7, FASTEST_MINUTES_PER_LINE * lines);
}

export function sizeGuess(size: UnitSize): number {
  return startMinutes(size) + sizeMinutes(size.lines);
}

function readUnit(file: TimeFile, today: string): ReadUnit | null {
  const read = file.sections.filter((section) => section.first !== null && isReadToEnd(section));
  const readLines = read.reduce((sum, section) => sum + section.lines, 0);
  const day = file.sections.reduce((latest, section) => (section.day > latest ? section.day : latest), "");
  if (file.lines === 0 || readLines < file.lines / 2 || day >= today) return null;
  const top = file.sections.filter((section) => section.first === null);
  const real = [...top, ...read].reduce((sum, section) => sum + section.seconds, 0) / 60;
  const part = startMinutes(file) + sizeMinutes(file.lines) * Math.min(1, readLines / file.lines);
  const y = Math.max(-Y_LIMIT, Math.min(Y_LIMIT, Math.log(real / part)));
  return { kind: kindOf(file.depth), y, day };
}

export function readUnits(files: readonly TimeFile[], today: string): readonly ReadUnit[] {
  return files.flatMap((file) => readUnit(file, today) ?? []).sort((a, b) => b.day.localeCompare(a.day));
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const low = sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
  const high = sorted[Math.ceil((sorted.length - 1) / 2)] ?? 0;
  return (low + high) / 2;
}

function shownMinutes(minutes: number): Minutes["shown"] {
  return SHOWN_STEPS.find((step) => minutes <= step) ?? "over_90";
}

export function minutesText({ shown }: Minutes): string {
  return shown === "over_90" ? "more than 90 min" : `about ${shown} min`;
}

export function minutesFor(size: UnitSize, read: readonly ReadUnit[]): Minutes {
  const guess = sizeGuess(size);
  const kind = kindOf(size.depth);
  const same = read
    .filter((unit) => unit.kind === kind)
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, MOST_UNITS);
  const n = same.length;
  if (n < FEWEST_UNITS) return { shown: shownMinutes(guess), units: 0 };
  const c = Math.min(C_LIMIT, (n / (n + 2)) * median(same.map((unit) => unit.y)));
  const own = guess * Math.exp(c);
  if (kind === "light") {
    return { shown: shownMinutes(Math.max(own, FASTEST_MINUTES_PER_LINE * size.lines, 1)), units: n };
  }
  return own > guess ? { shown: shownMinutes(own), units: n } : { shown: shownMinutes(guess), units: 0 };
}
