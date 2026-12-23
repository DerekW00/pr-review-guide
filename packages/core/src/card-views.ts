import type { CardPoint, CardSource } from "./card-file.js";
import type { CardBlock } from "./card-markdown.js";
import type { CardMeeting, EarlierMissing, PartKey } from "./record.js";
import type { HitSide } from "./types.js";

export interface CardText {
  readonly problem: readonly CardBlock[];
  readonly notWhen: readonly CardBlock[];
  readonly check: readonly CardBlock[];
  readonly apply: string;
  readonly points: readonly CardPoint[];
  readonly sources: readonly CardSource[];
}

export interface CardMatchView {
  readonly card: string;
  readonly title: string;
  readonly glance: string;
  readonly draft: boolean;
  readonly cause: string;
  readonly path: string;
  readonly side: HitSide;
  readonly line: number;
  readonly text: string;
}

export interface CardLinkView extends CardMatchView {
  readonly note: string | null;
  readonly full: CardText | null;
}

export type EarlierView =
  | {
      readonly state: "shown";
      readonly path: string;
      readonly pr: number;
      readonly commit: string;
      readonly text: string;
    }
  | { readonly state: "missing"; readonly reason: EarlierMissing }
  | { readonly state: "unread" };

export interface OpenCardView extends CardMatchView {
  readonly part: PartKey;
  readonly meeting: CardMeeting;
  readonly reason: string;
  readonly noQuestion: string | null;
  readonly guess: boolean;
  readonly view: "glance" | "compare" | "closed";
  readonly question: string;
  readonly asks: boolean;
  readonly state: "open" | "answered" | "marked" | "skipped";
  readonly words: string | null;
  readonly points: readonly CardPoint[] | null;
  readonly earlier: EarlierView | null;
  readonly full: CardText | null;
  readonly outcome: string | null;
}

export interface AreaQuestionView {
  readonly area: string;
  readonly part: PartKey;
  readonly state: "open" | "answered" | "skipped";
  readonly words: string | null;
}

export function areaQuestionText(area: string): string {
  return `${area}: what is this part for?`;
}

export interface CardsView {
  readonly area: AreaQuestionView | null;
  readonly open: OpenCardView | null;
  readonly links: readonly CardLinkView[];
}
