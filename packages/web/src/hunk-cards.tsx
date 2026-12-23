import type { CardsView, HunkView } from "@prg/core";
import { AreaQuestion } from "./area-question.js";
import { CardPanel, type OnCard } from "./card-panel.js";
import { samePart } from "./parts.js";

interface HunkCardsProps {
  readonly cards: CardsView;
  readonly hunk: HunkView;
  readonly commit: string;
  readonly busy: boolean;
  readonly onCard: OnCard;
}

export function HunkCards({ cards: { area, open }, hunk: { part, text }, commit, busy, onCard }: HunkCardsProps) {
  return (
    <>
      {area && samePart(area.part, part) && (
        <AreaQuestion key={area.area} question={area} busy={busy} onCard={onCard} />
      )}
      {open && samePart(open.part, part) && (
        <CardPanel key={open.card} card={open} newText={text} newCommit={commit} busy={busy} onCard={onCard} />
      )}
    </>
  );
}
