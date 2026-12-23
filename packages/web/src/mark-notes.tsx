import { showBidi, type HunkView } from "@prg/core";
import { InlineError } from "./inline-error.js";
import { isFirstClick } from "./mark-buttons.js";
import { fileNameOf, goBackLabel, lastMarkedText, lineLabel, type LastMarked } from "./marks.js";
import { hunkId } from "./parts.js";
import type { FailedMark, MarkError } from "./use-unit-screen.js";

interface MarkStateProps {
  readonly saving: boolean;
  readonly error: MarkError | undefined;
  readonly hint?: string | null;
  readonly onDismiss: () => void;
}

export function MarkState({ saving, error, hint = null, onDismiss }: MarkStateProps) {
  return (
    <>
      {saving && <p className="saving-note">Saving…</p>}
      {!saving && hint !== null && <p className="saving-note">{hint}</p>}
      {error !== undefined && <InlineError message={error.message} onDismiss={onDismiss} />}
    </>
  );
}

interface LastMarkedBarProps {
  readonly marked: LastMarked | null;
  readonly takenBack: string | null;
  readonly saving: boolean;
  readonly onUndo: () => void;
  readonly onGoBack: () => void;
}

export function LastMarkedBar({ marked, takenBack, saving, onUndo, onGoBack }: LastMarkedBarProps) {
  if (!marked) {
    return (
      takenBack !== null && (
        <div className="back-bar">
          <span>{showBidi(takenBack)}</span>
        </div>
      )
    );
  }
  return (
    <div className="back-bar">
      <span title={showBidi(marked.path)}>{showBidi(lastMarkedText(marked))}</span>
      <button
        type="button"
        className="btn btn-sm"
        aria-disabled={saving || undefined}
        onClick={(event) => {
          if (isFirstClick(event)) onUndo();
        }}
      >
        Undo
      </button>
      <button type="button" className="btn btn-sm" onClick={onGoBack}>
        {goBackLabel(marked)}
      </button>
    </div>
  );
}

interface TakeBackProps {
  readonly hunk: HunkView;
  readonly saving: boolean;
  readonly onTakeBack: () => void;
}

export function TakeBack({ hunk, saving, onTakeBack }: TakeBackProps) {
  if (hunk.status === "open") return null;
  return (
    <button
      type="button"
      className="btn btn-sm btn-ghost take-back"
      aria-disabled={saving || undefined}
      onClick={(event) => {
        if (isFirstClick(event)) onTakeBack();
      }}
    >
      Take back this mark
    </button>
  );
}

interface FailedElsewhereProps {
  readonly marks: readonly FailedMark[];
  readonly onGoTo: (hunk: string) => void;
}

export function FailedElsewhere({ marks, onGoTo }: FailedElsewhereProps) {
  return marks.map(({ place: { hunk }, error }) => {
    const id = hunkId(hunk.part);
    return (
      <div key={id} className="back-bar is-refused">
        <span>
          {error.elsewhere}: {lineLabel(hunk.oldRange, hunk.newRange)} in {showBidi(fileNameOf(hunk.part.path))}
        </span>
        <button type="button" className="btn btn-sm" onClick={() => onGoTo(id)}>
          Go to this hunk
        </button>
      </div>
    );
  });
}
