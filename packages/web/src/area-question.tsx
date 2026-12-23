import { areaQuestionText, showBidi, type AreaQuestionView } from "@prg/core";
import { useEffect, useId, useRef, type FormEvent } from "react";
import { skipWith, type OnCard } from "./card-panel.js";
import { useDraft } from "./drafts.js";
import { InlineError } from "./inline-error.js";
import { SavedWords } from "./saved-words.js";
import { SkipQuestion } from "./skip-question.js";
import { useKeptCaret } from "./typing-guard.js";

interface AreaProps {
  readonly unitId?: string;
  readonly question: AreaQuestionView;
  readonly busy: boolean;
  readonly saving?: boolean;
  readonly error?: string | null;
  readonly onDismissError?: () => void;
  readonly onCard: OnCard;
}

export function AreaQuestion({
  unitId = "",
  question: { area, state, words: saved },
  busy,
  saving = false,
  error = null,
  onDismissError,
  onCard,
}: AreaProps) {
  const heading = useId();
  const hintId = useId();
  const statusRef = useRef<HTMLParagraphElement | null>(null);
  const prevState = useRef(state);
  const [{ words }, change, draft] = useDraft("area", unitId, area);
  const fieldRef = useKeptCaret(draft.key);
  const empty = words.trim() === "";

  useEffect(() => {
    if (prevState.current === "open" && state !== "open") {
      statusRef.current?.focus();
    }
    prevState.current = state;
  }, [state]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || empty) return;
    if (await onCard({ action: "answer_area", area, words })) draft.clearIf(words);
  }

  return (
    <section className="card area-question" aria-labelledby={heading}>
      <h4 id={heading}>{showBidi(areaQuestionText(area))}</h4>
      {state === "open" && (
        <form onSubmit={submit}>
          <label>
            Your answer
            <textarea
              ref={fieldRef}
              rows={3}
              maxLength={4000}
              readOnly={saving}
              value={words}
              onChange={(event) => change({ words: event.target.value })}
            />
          </label>
          <div className="action-row">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={empty}
              aria-disabled={busy || undefined}
              aria-describedby={empty && !saving ? hintId : undefined}
            >
              Save the answer
            </button>
            {empty && !saving && (
              <span id={hintId} className="field-hint">
                Write an answer first.
              </span>
            )}
            <SkipQuestion
              label="Skip the question"
              words={words}
              busy={busy}
              onSkip={(agreed) => skipWith(draft, agreed, { action: "skip_area", area }, onCard)}
            />
            {saving && <span className="saving-note">Saving…</span>}
          </div>
          {error !== null && onDismissError && <InlineError message={error} onDismiss={onDismissError} />}
        </form>
      )}
      <SavedWords label="Your answer" words={saved} />
      <p ref={statusRef} role="status" tabIndex={state !== "open" ? -1 : undefined}>
        {state === "answered" ? "Answer recorded." : state === "skipped" ? "Skip recorded." : ""}
      </p>
    </section>
  );
}
