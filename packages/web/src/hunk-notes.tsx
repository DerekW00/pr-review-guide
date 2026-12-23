import {
  showBidi,
  type AreaHit,
  type AreaQuestionView,
  type HunkView,
  type OpenCardView,
  type ReviewThread,
  type UnitView,
} from "@prg/core";
import { useEffect, useRef } from "react";
import { AreaQuestion } from "./area-question.js";
import { CardPanel } from "./card-panel.js";
import { isWideCard } from "./hunk-cards.js";
import { samePart } from "./parts.js";
import { ThreadList } from "./thread-list.js";
import type { ActionError, UnitScreenState } from "./use-unit-screen.js";

export interface NotesOfHunk {
  readonly hits: readonly AreaHit[];
  readonly threads: readonly ReviewThread[];
  readonly area: AreaQuestionView | null;
  readonly card: OpenCardView | null;
}

function hitsOf(view: UnitView, hunk: HunkView): AreaHit[] {
  const layer = view.layers.find((each) => each.ref.number === hunk.part.pr);
  if (!layer) return [];
  const oldEnd = hunk.oldRange.start + Math.max(0, hunk.oldRange.count - 1);
  const newEnd = hunk.newRange.start + Math.max(0, hunk.newRange.count - 1);
  return layer.hits.filter((hit) => {
    if (hit.path !== hunk.part.path) return false;
    if (hit.side === "file") return true;
    if (hit.side === "old") return hit.line >= hunk.oldRange.start && hit.line <= oldEnd;
    return hit.line >= hunk.newRange.start && hit.line <= newEnd;
  });
}

export function notesOf(view: UnitView, hunk: HunkView, shown: boolean): NotesOfHunk {
  const hits = hitsOf(view, hunk);
  if (!shown) return { hits, threads: [], area: null, card: null };
  const { area, open } = view.cards ?? {};
  return {
    hits,
    threads: hunk.threads,
    area: area && samePart(area.part, hunk.part) ? area : null,
    card: open && samePart(open.part, hunk.part) ? open : null,
  };
}

export function hasNotes({ hits, threads, area, card }: NotesOfHunk): boolean {
  return hits.length > 0 || threads.length > 0 || area !== null || card !== null;
}

interface HunkNotesProps {
  readonly unitId: string;
  readonly notes: NotesOfHunk;
  readonly busy: boolean;
  readonly pendingPlace: string | null;
  readonly error: ActionError | null;
  readonly onDismissError: () => void;
  readonly closedCards: ReadonlySet<string>;
  readonly wrapLines: boolean;
  readonly sayWhereCardIs: boolean;
  readonly onCardAction: UnitScreenState["onCardAction"];
  readonly onToggleCardFull: (cardId: string) => void;
}

export function HunkNotes({
  unitId,
  notes: { hits, threads, area, card },
  busy,
  pendingPlace,
  error,
  onDismissError,
  closedCards,
  wrapLines,
  sayWhereCardIs,
  onCardAction,
  onToggleCardFull,
}: HunkNotesProps) {
  const fullClosed = card !== null && closedCards.has(card.card);
  const cardFullOpen = card !== null && card.full !== null && !fullClosed;
  const cardIsWide = card !== null && isWideCard(card, fullClosed);
  const prevCardFullOpen = useRef(false);
  const justClosedCard = prevCardFullOpen.current && !cardFullOpen;

  useEffect(() => {
    prevCardFullOpen.current = cardFullOpen;
  }, [cardFullOpen]);

  return (
    <>
      {hits.length > 0 && (
        <div className="companion-section">
          <p className="companion-label">Reason</p>
          <ul className="companion-reasons">
            {hits.map((hit, index) => (
              <li key={index} className="reason-box">
                <span className="conf-label">{hit.label}</span> · {showBidi(hit.area)}: {showBidi(hit.reason)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {threads.length > 0 && (
        <div className="companion-section">
          <p className="companion-label">Threads</p>
          <ThreadList threads={threads} />
        </div>
      )}

      {area && (
        <div className="companion-block">
          <AreaQuestion
            key={area.area}
            unitId={unitId}
            question={area}
            busy={busy}
            saving={pendingPlace === "area"}
            error={error?.place === "area" ? error.message : null}
            onDismissError={onDismissError}
            onCard={(action, stillAgreed) => onCardAction(action, "area", stillAgreed)}
          />
        </div>
      )}

      {card && cardIsWide && sayWhereCardIs && (
        <div className="companion-block">
          <div className="card-open-note">
            <p>{cardFullOpen ? "Card open below the hunk." : "Card below the hunk."}</p>
          </div>
        </div>
      )}

      {card && !cardIsWide && (
        <div className="companion-block">
          <CardPanel
            key={card.card}
            unitId={unitId}
            card={card}
            busy={busy}
            saving={pendingPlace === "card"}
            error={error?.place === "card" ? error.message : null}
            onDismissError={onDismissError}
            onCard={(action, stillAgreed) => onCardAction(action, "card", stillAgreed)}
            fullClosed={fullClosed}
            onToggleFull={() => onToggleCardFull(card.card)}
            wrapLines={wrapLines}
            layout="companion"
            focusOpenButton={justClosedCard}
          />
        </div>
      )}
    </>
  );
}
