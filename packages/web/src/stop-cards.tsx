import type { CardsView, PartKey, StopView } from "@prg/core";
import { AreaQuestion } from "./area-question.js";
import { CardPanel, type OnCard } from "./card-panel.js";

interface StopCardsProps {
  readonly cards: CardsView;
  readonly stop: StopView;
  readonly commit: string;
  readonly busy: boolean;
  readonly onCard: OnCard;
}

function hunkOf(stop: StopView, { pr, path, contentHash, occurrence }: PartKey) {
  return stop.hunks.find(
    ({ part }) =>
      part.pr === pr && part.path === path && part.contentHash === contentHash && part.occurrence === occurrence,
  );
}

export function StopCards({ cards: { area, open }, stop, commit, busy, onCard }: StopCardsProps) {
  const current = open && hunkOf(stop, open.part);
  return (
    <>
      {area && hunkOf(stop, area.part) && <AreaQuestion key={area.area} question={area} busy={busy} onCard={onCard} />}
      {open && current && (
        <CardPanel key={open.card} card={open} newText={current.text} newCommit={commit} busy={busy} onCard={onCard} />
      )}
    </>
  );
}
