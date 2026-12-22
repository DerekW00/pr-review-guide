import type { DayCandidate } from "./day.js";
import type { PrRef } from "./types.js";

export interface PrSummary {
  readonly ref: PrRef;
  readonly title: string;
}

export interface QueueItem extends DayCandidate {
  readonly prs: readonly PrSummary[];
  readonly fits: boolean;
}

export interface QueueView {
  readonly dailyMinutes: number;
  readonly items: readonly QueueItem[];
  readonly closedUnits: number;
  readonly unread: number;
  readonly searchIncomplete: boolean;
}
