import { showBidi } from "@prg/core";
import { InlineError } from "./inline-error.js";
import { fileNameOf, goBackLabel, lastMarkedText, lineLabel, type LastMarked } from "./marks.js";
import { hunkId } from "./parts.js";
import type { Place } from "./use-unit-screen.js";

interface MarkStateProps {
  readonly saving: boolean;
  readonly error: string | undefined;
  readonly hint?: string | null;
  readonly onDismiss: () => void;
}

export function MarkState({ saving, error, hint = null, onDismiss }: MarkStateProps) {
  return (
    <>
      {saving && <p className="saving-note">Saving…</p>}
      {!saving && hint !== null && <p className="saving-note">{hint}</p>}
      {error !== undefined && <InlineError message={error} onDismiss={onDismiss} />}
    </>
  );
}

export function LastMarkedBar({ marked, onGoBack }: { readonly marked: LastMarked; readonly onGoBack: () => void }) {
  return (
    <div className="back-bar">
      <span title={showBidi(marked.path)}>{showBidi(lastMarkedText(marked))}</span>
      <button type="button" className="btn btn-sm" onClick={onGoBack}>
        {goBackLabel(marked)}
      </button>
    </div>
  );
}

interface FailedElsewhereProps {
  readonly places: readonly Place[];
  readonly onGoTo: (hunk: string) => void;
}

export function FailedElsewhere({ places, onGoTo }: FailedElsewhereProps) {
  return places.map(({ hunk }) => {
    const id = hunkId(hunk.part);
    return (
      <div key={id} className="back-bar is-refused">
        <span>
          Mark not saved: {lineLabel(hunk.oldRange, hunk.newRange)} in {showBidi(fileNameOf(hunk.part.path))}
        </span>
        <button type="button" className="btn btn-sm" onClick={() => onGoTo(id)}>
          Go to this hunk
        </button>
      </div>
    );
  });
}
