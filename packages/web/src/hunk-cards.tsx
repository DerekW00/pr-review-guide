import type { CardsView, HunkView, OpenCardView } from "@prg/core";
import { CardPanel, type OnCard } from "./card-panel.js";
import { samePart } from "./parts.js";

export function isWideCard(card: OpenCardView, fullClosed: boolean): boolean {
  return card.meeting !== 1 || (card.full !== null && !fullClosed);
}

interface HunkCardsProps {
  readonly unitId?: string | undefined;
  readonly cards: CardsView;
  readonly hunk: HunkView;
  readonly busy: boolean;
  readonly saving?: boolean | undefined;
  readonly error?: string | null | undefined;
  readonly onDismissError?: (() => void) | undefined;
  readonly onCard: OnCard;
  readonly fullClosed?: boolean | undefined;
  readonly onToggleFull?: (() => void) | undefined;
  readonly wrapLines?: boolean | undefined;
}

export function HunkCards({
  unitId = "",
  cards: { open },
  hunk: { part },
  busy,
  saving = false,
  error = null,
  onDismissError,
  onCard,
  fullClosed = false,
  onToggleFull,
  wrapLines = false,
}: HunkCardsProps) {
  if (!open || !samePart(open.part, part) || !isWideCard(open, fullClosed)) return null;
  const layout = open.full && !fullClosed ? "spread" : "recall";
  return (
    <CardPanel
      key={open.card}
      unitId={unitId}
      card={open}
      busy={busy}
      saving={saving}
      error={error}
      onDismissError={onDismissError}
      onCard={onCard}
      fullClosed={fullClosed}
      onToggleFull={onToggleFull}
      wrapLines={wrapLines}
      layout={layout}
    />
  );
}
