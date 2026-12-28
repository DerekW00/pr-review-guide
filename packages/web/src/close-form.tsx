import { END_STATE_LABELS, END_STATES, NO_PATCH_NOTE, showBidi, type EndState, type GuideAnswerView, type LayerView } from "@prg/core";
import { useId, useState, type FormEvent, type Ref } from "react";
import type { CiteTarget } from "./cite-chip.js";
import { HiddenAnswer } from "./hidden-answer.js";
import { InlineError } from "./inline-error.js";

interface CloseProps {
  readonly busy: boolean;
  readonly saving?: boolean;
  readonly error?: string | null;
  readonly onDismissError?: () => void;
  readonly openHunks: number;
  readonly layers: readonly LayerView[];
  readonly endState: EndState | null;
  readonly question?: string | null;
  readonly answer?: GuideAnswerView | undefined;
  readonly onShowLine: CiteTarget;
  readonly onClose: (endState: EndState) => Promise<boolean>;
  readonly onFirstUnexplained?: () => void;
  readonly formRef?: Ref<HTMLFormElement> | undefined;
}

export function CloseForm({
  busy,
  saving = false,
  error = null,
  onDismissError,
  openHunks,
  layers,
  endState,
  question = null,
  answer,
  onShowLine,
  onClose,
  onFirstUnexplained,
  formRef,
}: CloseProps) {
  const heading = useId();
  const [chosen, setChosen] = useState<EndState | null>(null);
  const notChecked = layers.flatMap((layer) => layer.notChecked);
  const files = notChecked.filter((entry) => entry.endsWith(`: ${NO_PATCH_NOTE}`)).length;
  const others = notChecked.length - files;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || chosen === null) return;
    if (await onClose(chosen)) setChosen(null);
  }

  return (
    <form ref={formRef} tabIndex={-1} className="end-box" aria-labelledby={heading} onSubmit={submit}>
      <div className="end-box-head">
        <h2 id={heading}>End this unit</h2>
        <div className="end-counts">
          <p>Not explained yet: {openHunks}</p>
          <p>Files not checked: {files}</p>
          {others > 0 && <p>Other things not checked: {others}</p>}
        </div>
      </div>
      {question !== null && (
        <p className="end-question" data-model-text="question">
          <strong className="guide-word">Can you answer this?</strong> <span>{showBidi(question)}</span>
        </p>
      )}
      {question !== null && answer && <HiddenAnswer text={answer.text} cite={answer.cite} onShowLine={onShowLine} />}
      {endState !== null && <p role="status">Ended as: {END_STATE_LABELS[endState]}</p>}
      <fieldset className="radio-group close-radio-group">
        <legend>End state</legend>
        {END_STATES.map((state) => (
          <div key={state} className="end-option">
            <label className="radio-opt">
              <input
                type="radio"
                name="end-state"
                checked={chosen === state}
                onChange={() => {
                  if (!saving) setChosen(state);
                }}
              />
              {END_STATE_LABELS[state]}
            </label>
            {state === "can_explain" && openHunks > 0 && (
              <span className="end-explain-note">
                {openHunks} {openHunks === 1 ? "hunk" : "hunks"} not explained yet
                {onFirstUnexplained && (
                  <>
                    {" "}
                    <button type="button" className="btn btn-sm" onClick={onFirstUnexplained}>
                      First unexplained hunk
                    </button>
                  </>
                )}
              </span>
            )}
          </div>
        ))}
      </fieldset>
      <div className="end-actions">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={chosen === null}
          aria-disabled={busy || undefined}
        >
          End the unit
        </button>
        {saving && <span className="saving-note">Saving…</span>}
      </div>
      {error !== null && onDismissError && <InlineError message={error} onDismiss={onDismissError} />}
    </form>
  );
}
