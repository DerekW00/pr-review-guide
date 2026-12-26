import { showBidi, type UnitView } from "@prg/core";
import { useId, type MouseEvent, type RefObject } from "react";
import type { GuidePart } from "./guide-parts.js";
import { hasNotes, HunkNotes, notesOf } from "./hunk-notes.js";
import type { LiveApi } from "./live-stream.js";
import { unitHash } from "./location.js";
import { MarkButtons, SkipNote } from "./mark-buttons.js";
import { FailedElsewhere, LastMarkedBar, MarkState, TakeBack } from "./mark-notes.js";
import {
  fileNameOf,
  lineLabel,
  type LastMarked,
  type Mark,
  type UnitCounts,
} from "./marks.js";
import { hunkId } from "./parts.js";
import { SectionNote } from "./section-note.js";
import { UnsavedWords, type UnsavedText } from "./unsaved-words.js";
import type { UnitAsks } from "./use-ask.js";
import { markPlace, type ActionError, type FailedMark, type Place, type PlaceErrors, type UnitScreenState } from "./use-unit-screen.js";

interface UnitCompanionProps {
  readonly unitId: string;
  readonly view: UnitView;
  readonly live: LiveApi | null;
  readonly asks: UnitAsks;
  readonly counts: UnitCounts;
  readonly counter: string;
  readonly placesCount: number;
  readonly activeIndex: number;
  readonly activePlace: Place | undefined;
  readonly atEnd: boolean;
  readonly notePart: GuidePart | null;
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
  readonly failedElsewhere: readonly FailedMark[];
  readonly onGoToHunk: (hunk: string) => void;
  readonly askButtonRef: RefObject<HTMLButtonElement | null>;
  readonly lastMarked: LastMarked | null;
  readonly takenBack: string | null;
  readonly onUndo: () => void;
  readonly onTakeBack: () => void;
  readonly closedCards: ReadonlySet<string>;
  readonly wrapLines: boolean;
  readonly onMark: (mark: Mark) => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onJumpNextOpen: (event: MouseEvent) => void;
  readonly onGoBack: () => void;
  readonly onJumpToEnd: () => void;
  readonly onCardAction: UnitScreenState["onCardAction"];
  readonly unsaved: readonly UnsavedText[];
  readonly onToggleCardFull: (cardId: string) => void;
}

export function UnitCompanion({
  unitId,
  view,
  live,
  asks,
  counts,
  counter,
  placesCount,
  activeIndex,
  activePlace,
  atEnd,
  notePart,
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
  takenBack,
  onUndo,
  onTakeBack,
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
  unsaved,
}: UnitCompanionProps) {
  const skipNoteId = useId();
  const hunk = activePlace?.hunk;
  const shown = activePlace?.shown ?? false;

  if (!activePlace || !hunk) {
    return (
      <aside className="companion" aria-label="Current hunk companion">
        <div className="companion-body">
          {!locked && (
            <>
              <FailedElsewhere marks={failedElsewhere} onGoTo={onGoToHunk} />
              <LastMarkedBar
                marked={lastMarked}
                takenBack={takenBack}
                saving={savingMark !== null}
                onUndo={onUndo}
                onGoBack={onGoBack}
              />
            </>
          )}
          <UnsavedWords texts={unsaved} />
          <p className="note">{placesCount > 0 ? "No section is open." : "No hunks in this unit."}</p>
        </div>
      </aside>
    );
  }

  const notes = notesOf(view, hunk, shown);
  const showNotes = hasNotes(notes);
  const fullPath = showBidi(hunk.part.path);
  const fileName = showBidi(fileNameOf(hunk.part.path));
  const showAsk = view.model !== undefined && live !== null && shown;
  const place = markPlace(hunkId(hunk.part));
  const showEndOffer = !atEnd && counts.unmarked === 0 && counts.total > 0 && view.endState === null;

  return (
    <aside className="companion" aria-label="Current hunk companion">
      <div className="companion-sticky">
        <div className="companion-head">
          <div className="companion-loc">
            <div className="companion-file" title={fullPath} aria-label={fullPath}>
              {fileName}
            </div>
            <div className="companion-pos nums">{lineLabel(hunk.oldRange, hunk.newRange)}</div>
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
          <div className="companion-pos companion-progress nums" title={counter}>
            {counter}
          </div>
        </div>

        {!locked && (
          <div className="companion-marks-pinned">
            <MarkButtons
              className="mark-stack"
              hunk={hunk}
              saving={savingMark !== null}
              skipNoteId={skipNoteId}
              onMark={onMark}
            />
            <SkipNote id={skipNoteId} hunk={hunk} />
            <TakeBack hunk={hunk} saving={savingMark !== null} onTakeBack={onTakeBack} />
            <MarkState
              saving={savingMark === place}
              error={markErrors.get(place)}
              hint={markHint}
              onDismiss={() => onDismissMarkError(place)}
            />

            {(lastMarked || takenBack !== null || failedElsewhere.length > 0 || showEndOffer) && (
              <div className="companion-after-marks">
                <FailedElsewhere marks={failedElsewhere} onGoTo={onGoToHunk} />
                <LastMarkedBar
                  marked={lastMarked}
                  takenBack={takenBack}
                  saving={savingMark !== null}
                  onUndo={onUndo}
                  onGoBack={onGoBack}
                />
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

        {isDrawerMode && counts.unmarked > 0 && (
          <a href={unitHash(view.id)} className="btn btn-sm companion-next" onClick={onJumpNextOpen}>
            Next unmarked <kbd aria-hidden="true">n</kbd>
          </a>
        )}
      </div>

      {(notePart || showNotes || showAsk || unsaved.length > 0) && (
        <div className="companion-body">
          {notePart && <SectionNote part={notePart} className="companion-guide" />}
          <UnsavedWords texts={unsaved} />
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
