import { showBidi, type UnitView } from "@prg/core";
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import type { GuidePart } from "./guide-parts.js";
import { followDockHeight } from "./hunk-geometry.js";
import { unitHash } from "./location.js";
import { isFirstClick, MarkButtons, SkipNote } from "./mark-buttons.js";
import { FailedElsewhere, LastMarkedBar, MarkState, TakeBack } from "./mark-notes.js";
import {
  fileNameOf,
  shortRangeLabel,
  type LastMarked,
  type Mark,
  type UnitCounts,
} from "./marks.js";
import { hunkId } from "./parts.js";
import { SectionNote } from "./section-note.js";
import { markPlace, type FailedMark, type Place, type PlaceErrors } from "./use-unit-screen.js";

interface UnitDockProps {
  readonly view: UnitView;
  readonly counts: UnitCounts;
  readonly counter: string;
  readonly placesCount: number;
  readonly activeIndex: number;
  readonly activePlace: Place | undefined;
  readonly atEnd: boolean;
  readonly notePart: GuidePart | null;
  readonly foldsMarks: boolean;
  readonly locked: boolean;
  readonly savingMark: string | null;
  readonly markErrors: PlaceErrors;
  readonly markHint: string | null;
  readonly onDismissMarkError: (place: string) => void;
  readonly failedElsewhere: readonly FailedMark[];
  readonly onGoToHunk: (hunk: string) => void;
  readonly lastMarked: LastMarked | null;
  readonly takenBack: string | null;
  readonly onUndo: () => void;
  readonly onTakeBack: () => void;
  readonly onMark: (mark: Mark) => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onJumpNextOpen: (event: MouseEvent) => void;
  readonly onGoBack: () => void;
  readonly onJumpToEnd: () => void;
  readonly unsavedCount: number;
  readonly onJumpToUnsaved: () => void;
}

export function UnitDock({
  view,
  counts,
  counter,
  placesCount,
  activeIndex,
  activePlace,
  atEnd,
  notePart,
  foldsMarks,
  locked,
  savingMark,
  markErrors,
  markHint,
  onDismissMarkError,
  failedElsewhere,
  onGoToHunk,
  lastMarked,
  takenBack,
  onUndo,
  onTakeBack,
  onMark,
  onPrev,
  onNext,
  onJumpNextOpen,
  onGoBack,
  onJumpToEnd,
  unsavedCount,
  onJumpToUnsaved,
}: UnitDockProps) {
  const skipNoteId = useId();
  const marksId = useId();
  const [marksOpen, setMarksOpen] = useState(false);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const hasAfterMarks = lastMarked !== null || takenBack !== null || failedElsewhere.length > 0;
  const hasDock = activePlace !== undefined || unsavedCount > 0 || (!locked && hasAfterMarks);

  useLayoutEffect(() => {
    if (!hasDock || !dockRef.current) return;
    return followDockHeight(dockRef.current);
  }, [hasDock]);

  if (!hasDock) return null;

  const unsavedLine = unsavedCount > 0 && (
    <div className="back-bar">
      <span>{unsavedCount === 1 ? "1 text is not saved" : `${unsavedCount} texts are not saved`}</span>
      <button type="button" className="btn btn-sm" onClick={onJumpToUnsaved}>
        Go to the text
      </button>
    </div>
  );
  const afterMarks = (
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
  );

  if (!activePlace) {
    return (
      <div ref={dockRef} className="unit-dock" role="region" aria-label="Current hunk actions">
        <div className="dock-inner">
          {unsavedLine}
          {!locked && hasAfterMarks && (
            <div className="dock-notes">
              <div className="dock-after-marks">{afterMarks}</div>
            </div>
          )}
        </div>
      </div>
    );
  }
  const { hunk } = activePlace;
  const place = markPlace(hunkId(hunk.part));
  const fullPath = showBidi(hunk.part.path);
  const fileName = showBidi(fileNameOf(hunk.part.path));
  const showEndOffer = !atEnd && counts.unmarked === 0 && counts.total > 0 && view.endState === null;

  const marks = !locked && (!foldsMarks || marksOpen) && (
    <MarkButtons
      id={marksId}
      className="dock-marks"
      hunk={hunk}
      saving={savingMark !== null}
      skipNoteId={skipNoteId}
      onMark={onMark}
    />
  );

  return (
    <div ref={dockRef} className="unit-dock" role="region" aria-label="Current hunk actions">
      <div className="dock-inner">
        {notePart && !atEnd && <SectionNote part={notePart} className="dock-guide" />}
        {unsavedLine}
        {!locked && (
          <div className="dock-notes">
            {(hasAfterMarks || showEndOffer) && (
              <div className="dock-after-marks">
                {afterMarks}
                {showEndOffer && (
                  <button type="button" className="btn btn-sm btn-primary" onClick={onJumpToEnd}>
                    End this unit
                  </button>
                )}
              </div>
            )}
            {!atEnd && <TakeBack hunk={hunk} saving={savingMark !== null} onTakeBack={onTakeBack} />}
            {(!atEnd || marksOpen) && <SkipNote id={skipNoteId} hunk={hunk} />}
            <MarkState
              saving={savingMark === place}
              error={markErrors.get(place)}
              hint={markHint}
              onDismiss={() => onDismissMarkError(place)}
            />
          </div>
        )}

        {foldsMarks && marks}

        <div className="dock-place">
          <div className="dock-where">
            <span className="dock-file" title={fullPath} aria-label={fullPath}>
              {fileName} · {shortRangeLabel(hunk.oldRange, hunk.newRange)}
            </span>
            <span className="dock-progress nums" title={counter}>
              {counter}
            </span>
          </div>
          <div className="dock-nav">
            <button
              type="button"
              className="btn btn-sm"
              disabled={activeIndex <= 0}
              aria-label="Previous hunk"
              onClick={onPrev}
            >
              Prev
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={activeIndex >= placesCount - 1}
              aria-label="Next hunk"
              onClick={onNext}
            >
              Next
            </button>
            {counts.unmarked > 0 && (
              <a href={unitHash(view.id)} className="btn btn-sm" onClick={onJumpNextOpen}>
                Next unmarked
              </a>
            )}
            {foldsMarks && !locked && (
              <button
                type="button"
                className="btn btn-sm"
                aria-expanded={marksOpen}
                aria-controls={marksId}
                onClick={(event) => {
                  if (isFirstClick(event)) setMarksOpen((open) => !open);
                }}
              >
                Mark
              </button>
            )}
          </div>
        </div>

        {!foldsMarks && marks}
      </div>
    </div>
  );
}
