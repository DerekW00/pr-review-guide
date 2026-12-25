import type { ModelView } from "./model.js";
import type { CardsView } from "./card-views.js";
import type { AboutView } from "./context.js";
import type { RankKeys } from "./day.js";
import type { Minutes } from "./estimate.js";
import type { GuideView } from "./guide-view.js";
import type { ReadingView } from "./reading-time.js";
import type { PartKey, PartStatus } from "./record.js";
import type { ReviewThread } from "./threads.js";
import type { AreaHit, Depth, EndState, LineRange, PrRef, TimeBand } from "./types.js";

export interface PrSummary {
  readonly ref: PrRef;
  readonly title: string;
}

export interface PrLinks {
  readonly github: string;
  readonly linear?: string;
}

export interface QueueUnit extends RankKeys {
  readonly timeBand: TimeBand;
  readonly minutes: Minutes;
  readonly prs: readonly PrSummary[];
  readonly links: PrLinks;
  readonly overridden: boolean;
  readonly conflict: boolean;
}

export interface QueueView {
  readonly items: readonly QueueUnit[];
  readonly hidden: readonly QueueUnit[];
  readonly closedUnits: number;
  readonly unread: number;
  readonly searchIncomplete: boolean;
  readonly askedUnread: boolean;
  readonly ticketNotices?: readonly string[];
}

export interface HunkView {
  readonly part: PartKey;
  readonly oldRange: LineRange;
  readonly newRange: LineRange;
  readonly text: string;
  readonly status: PartStatus;
  readonly threads: readonly ReviewThread[];
}

export interface StopView {
  readonly id: string;
  readonly title: string;
  readonly hunks: readonly HunkView[];
}

export interface LayerView {
  readonly ref: PrRef;
  readonly links: PrLinks;
  readonly title: string;
  readonly commit: string;
  readonly depth: Depth;
  readonly timeBand: TimeBand;
  readonly hits: readonly AreaHit[];
  readonly logicLines: number;
  readonly sizeDecides: boolean;
  readonly notChecked: readonly string[];
  readonly stops: readonly StopView[];
  readonly otherThreads: readonly ReviewThread[];
}

export interface UnitView {
  readonly id: string;
  readonly depth: Depth;
  readonly ruleDepth: Depth;
  readonly override: { readonly depth: Depth; readonly reason: string } | null;
  readonly timeBand: TimeBand;
  readonly minutes: Minutes;
  readonly layers: readonly LayerView[];
  readonly openHunks: number;
  readonly endState: EndState | null;
  readonly cards?: CardsView;
  readonly guide?: GuideView;
  readonly model?: ModelView;
  readonly settingsFile?: string;
  readonly about?: AboutView;
  readonly reading?: ReadingView;
}
