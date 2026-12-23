import { showBidi, type UnitView } from "@prg/core";
import { useId, useLayoutEffect, useRef, type MouseEvent } from "react";
import { followDockHeight } from "./hunk-geometry.js";
import { unitHash } from "./location.js";
import { FailedElsewhere, LastMarkedBar, MarkState } from "./mark-notes.js";
import {
  canSkip,
  fileNameOf,
  formatProgressCounts,
  lineLabel,
  MARKS,
  shortRangeLabel,
  type LastMarked,
  type Mark,
  type UnitCounts,
} from "./marks.js";
import { hunkId } from "./parts.js";
import { markPlace, type Place, type PlaceErrors } from "./use-unit-screen.js";

interface UnitDockProps {
  readonly view: UnitView;
  readonly counts: UnitCounts;
  readonly placesCount: number;
  readonly activeIndex: number;
  readonly activePlace: Place | undefined;
  readonly locked: boolean;
  readonly savingMark: string | null;
  readonly markErrors: PlaceErrors;
  readonly markHint: string | null;
  readonly onDismissMarkError: (place: string) => void;
  readonly failedElsewhere: readonly Place[];
  readonly onGoToHunk: (hunk: string) => void;
  readonly lastMarked: LastMarked | null;
  readonly onMark: (mark: Mark) => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onJumpNextOpen: (event: MouseEvent) => void;
  readonly onGoBack: () => void;
  readonly onJumpToEnd: () => void;
}

export function UnitDock({
  view,
  counts,
  placesCount,
  activeIndex,
  activePlace,
  locked,
  savingMark,
  markErrors,
  markHint,
  onDismissMarkError,
  failedElsewhere,
  onGoToHunk,
  lastMarked,
  onMark,
  onPrev,
  onNext,
  onJumpNextOpen,
  onGoBack,
  onJumpToEnd,
}: UnitDockProps) {
  const skipNoteId = useId();
  const dockRef = useRef<HTMLDivElement | null>(null);
  const hasDock = activePlace !== undefined;

  useLayoutEffect(() => {
    if (!hasDock || !dockRef.current) return;
    return followDockHeight(dockRef.current);
  }, [hasDock]);

  if (!activePlace) return null;
  const { hunk } = activePlace;
  const place = markPlace(hunkId(hunk.part));
  const skipAllowed = canSkip(hunk.status);
  const fullPath = showBidi(hunk.part.path);
  const fileName = showBidi(fileNameOf(hunk.part.path));
  const showEndOffer = counts.unmarked === 0 && counts.total > 0 && view.endState === null;
  const progressText = `${formatProgressCounts(counts)} · ${activeIndex + 1}/${placesCount}`;

  return (
    <div ref={dockRef} className="unit-dock" role="region" aria-label="Current hunk actions">
      <div className="dock-inner">
        <div className="dock-place">
          <div className="dock-where">
            <span className="dock-file" title={fullPath} aria-label={fullPath}>
              {fileName} · {shortRangeLabel(hunk.oldRange, hunk.newRange)}
            </span>
            <span className="dock-progress nums" title={progressText}>
              {progressText}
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
                Next with no mark
              </a>
            )}
          </div>
        </div>

        {!locked && (
          <>
            <div
              className="dock-marks"
              role="group"
              aria-label={showBidi(`Marks for ${hunk.part.path}, ${lineLabel(hunk.oldRange, hunk.newRange)}`)}
            >
              {MARKS.map(({ mark, status, label, key }) => {
                const unavailable = mark === "skip" && !skipAllowed;
                return (
                  <button
                    key={mark}
                    type="button"
                    className="mark-btn"
                    aria-pressed={hunk.status === status}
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
              <div className="dock-after-marks">
                <FailedElsewhere places={failedElsewhere} onGoTo={onGoToHunk} />
                {lastMarked && <LastMarkedBar marked={lastMarked} onGoBack={onGoBack} />}
                {showEndOffer && (
                  <button type="button" className="btn btn-sm btn-primary" onClick={onJumpToEnd}>
                    End this unit
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
