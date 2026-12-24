import { showBidi, type HunkView } from "@prg/core";
import type { MouseEvent } from "react";
import { canSkip, lineLabel, MARKS, type Mark } from "./marks.js";

export function isFirstClick(event: MouseEvent): boolean {
  return event.detail <= 1;
}

interface MarkButtonsProps {
  readonly id?: string;
  readonly className: string;
  readonly hunk: HunkView;
  readonly saving: boolean;
  readonly skipNoteId: string;
  readonly onMark: (mark: Mark) => void;
}

export function MarkButtons({ id, className, hunk, saving, skipNoteId, onMark }: MarkButtonsProps) {
  const skipAllowed = canSkip(hunk.status);
  return (
    <div
      id={id}
      className={className}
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
            aria-disabled={saving || unavailable || undefined}
            aria-describedby={unavailable ? skipNoteId : undefined}
            onClick={(event) => {
              if (!unavailable && isFirstClick(event)) onMark(mark);
            }}
          >
            <span>{label}</span>
            <kbd aria-hidden="true">{key}</kbd>
          </button>
        );
      })}
    </div>
  );
}

export function SkipNote({ id, hunk }: { readonly id: string; readonly hunk: HunkView }) {
  if (canSkip(hunk.status)) return null;
  return (
    <p id={id} className="note">
      Skip is only available before a hunk is marked.
    </p>
  );
}
