import { showBidi, type CardAction, type UnitView } from "@prg/core";
import { useId, type MouseEvent, type RefObject } from "react";
import { hasNotes, HunkNotes, notesOf } from "./hunk-notes.js";
import type { LiveApi } from "./live-stream.js";
import { unitHash } from "./location.js";
import { FailedElsewhere, LastMarkedBar, MarkState } from "./mark-notes.js";
import {
  canSkip,
  fileNameOf,
  formatProgressCounts,
  lineLabel,
  MARKS,
  type LastMarked,
  type Mark,
  type UnitCounts,
} from "./marks.js";
import { hunkId } from "./parts.js";
import type { UnitAsks } from "./use-ask.js";
import { markPlace, type ActionError, type Place, type PlaceErrors } from "./use-unit-screen.js";

interface UnitCompanionProps {
  readonly unitId: string;
  readonly view: UnitView;
  readonly live: LiveApi | null;
  readonly asks: UnitAsks;
  readonly counts: UnitCounts;
  readonly placesCount: number;
  readonly activeIndex: number;
  readonly activePlace: Place | undefined;
  readonly isDrawerMode: boolean;
  readonly locked: boolean;
  readonly busy: boolean;
  readonly pendingPlace: string | null;
  readonly error: ActionError | null;
  readonly onDismissError: () => void;
  readonly savingMark: string | null;
  readonly markErrors: PlaceErrors;
  readonly markHint: string | null;
  readonly onDismissMarkError: (place: string) => void;
  readonly failedElsewhere: readonly Place[];
  readonly onGoToHunk: (hunk: string) => void;
  readonly askButtonRef: RefObject<HTMLButtonElement | null>;
  readonly lastMarked: LastMarked | null;
  readonly closedCards: ReadonlySet<string>;
  readonly wrapLines: boolean;
  readonly onMark: (mark: Mark) => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onJumpNextOpen: (event: MouseEvent) => void;
  readonly onGoBack: () => void;
  readonly onJumpToEnd: () => void;
  readonly onCardAction: (action: CardAction, place?: string) => Promise<boolean>;
  readonly onToggleCardFull: (cardId: string) => void;
}

export function UnitCompanion({
  unitId,
  view,
  live,
  asks,
  counts,
  placesCount,
  activeIndex,
  activePlace,
  isDrawerMode,
  locked,
  busy,
  pendingPlace,
  error,
  onDismissError,
  savingMark,
  markErrors,
  markHint,
  onDismissMarkError,
  failedElsewhere,
  onGoToHunk,
  askButtonRef,
  lastMarked,
  closedCards,
  wrapLines,
  onMark,
  onPrev,
  onNext,
  onJumpNextOpen,
  onGoBack,
  onJumpToEnd,
  onCardAction,
  onToggleCardFull,
}: UnitCompanionProps) {
  const skipNoteId = useId();
  const hunk = activePlace?.hunk;
  const shown = activePlace?.shown ?? false;

  if (!activePlace || !hunk) {
    return (
      <aside className="companion" aria-label="Current hunk companion">
        <div className="companion-body">
          <p className="note">No hunks in this unit.</p>
        </div>
      </aside>
    );
  }

  const skipAllowed = canSkip(hunk.status);
  const notes = notesOf(view, hunk, shown);
  const showNotes = hasNotes(notes);
  const fullPath = showBidi(hunk.part.path);
  const fileName = showBidi(fileNameOf(hunk.part.path));
  const showAsk = view.model !== undefined && live !== null && shown;
  const place = markPlace(hunkId(hunk.part));
  const showEndOffer = counts.unmarked === 0 && counts.total > 0 && view.endState === null;

  return (
    <aside className="companion" aria-label="Current hunk companion">
      <div className="companion-sticky">
        <div className="companion-head">
          <div className="companion-loc">
            <div className="companion-file" title={fullPath} aria-label={fullPath}>
              {fileName}
            </div>
            <div className="companion-pos nums">
              {`${lineLabel(hunk.oldRange, hunk.newRange)} · ${activeIndex + 1} of ${placesCount} · ${formatProgressCounts(counts)}`}
            </div>
          </div>
          <div className="companion-nav">
            <button
              type="button"
              className="btn btn-sm"
              disabled={activeIndex <= 0}
              aria-label="Previous hunk"
              onClick={onPrev}
            >
              Prev <kbd aria-hidden="true">k</kbd>
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={activeIndex >= placesCount - 1}
              aria-label="Next hunk"
              onClick={onNext}
            >
              Next <kbd aria-hidden="true">j</kbd>
            </button>
          </div>
        </div>

        {isDrawerMode && counts.unmarked > 0 && (
          <a href={unitHash(view.id)} className="btn btn-sm companion-next" onClick={onJumpNextOpen}>
            Next with no mark <kbd aria-hidden="true">n</kbd>
          </a>
        )}

        {!locked && (
          <div className="companion-marks-pinned">
            <div
              className="mark-stack"
              role="group"
              aria-label={showBidi(`Marks for ${hunk.part.path}, ${lineLabel(hunk.oldRange, hunk.newRange)}`)}
            >
              {MARKS.map(({ mark, status, label, key }) => {
                const unavailable = mark === "skip" && !skipAllowed;
                const pressed = hunk.status === status;
                return (
                  <button
                    key={mark}
                    type="button"
                    className="mark-btn"
                    aria-pressed={pressed}
                    aria-disabled={savingMark !== null || unavailable || undefined}
                    aria-describedby={unavailable ? skipNoteId : undefined}
                    onClick={() => {
                      if (!unavailable) onMark(mark);
                    }}
                  >
                    <span>{label}</span>
                    <kbd aria-hidden="true">{key}</kbd>
                  </button>
                );
              })}
            </div>
            {!skipAllowed && (
              <p id={skipNoteId} className="note">
                Skip is only available before a hunk is marked.
              </p>
            )}
            <MarkState
              saving={savingMark === place}
              error={markErrors.get(place)}
              hint={markHint}
              onDismiss={() => onDismissMarkError(place)}
            />

            {(lastMarked || failedElsewhere.length > 0 || showEndOffer) && (
              <div className="companion-after-marks">
                <FailedElsewhere places={failedElsewhere} onGoTo={onGoToHunk} />
                {lastMarked && <LastMarkedBar marked={lastMarked} onGoBack={onGoBack} />}
                {showEndOffer && (
                  <div className="end-offer">
                    <p>Every hunk has a mark.</p>
                    <button type="button" className="btn btn-sm btn-primary" onClick={onJumpToEnd}>
                      End this unit
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {(showNotes || showAsk) && (
        <div className="companion-body">
          {showNotes && (
            <HunkNotes
              unitId={unitId}
              notes={notes}
              busy={busy}
              pendingPlace={pendingPlace}
              error={error}
              onDismissError={onDismissError}
              closedCards={closedCards}
              wrapLines={wrapLines}
              sayWhereCardIs={true}
              onCardAction={onCardAction}
              onToggleCardFull={onToggleCardFull}
            />
          )}

          {showAsk && (
            <div className="companion-block">
              {asks.isOpen(hunk.part) ? (
                <div className="card-open-note">
                  <p>Your questions are below the hunk.</p>
                </div>
              ) : (
                <button
                  ref={askButtonRef}
                  type="button"
                  className="btn btn-sm ask-open-btn"
                  aria-expanded={false}
                  onClick={() => asks.openAndFocus(hunk.part)}
                >
                  <span>Ask about this hunk</span>
                  <kbd aria-hidden="true">a</kbd>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
