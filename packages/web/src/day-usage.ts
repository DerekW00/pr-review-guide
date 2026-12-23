import type { DayUsage } from "@prg/core";

export interface UsageOfDay {
  readonly day: string;
  readonly usage: DayUsage;
}

export function mergeUsage(known: UsageOfDay | null, usage: DayUsage, day: string): UsageOfDay {
  if (known === null || known.day !== day) return { day, usage };
  return { day, usage: { tokens: Math.max(known.usage.tokens, usage.tokens), limit: usage.limit } };
}

export function localDay(): string {
  return new Date().toDateString();
}
