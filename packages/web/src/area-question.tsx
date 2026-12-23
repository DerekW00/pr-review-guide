import { showBidi, type AreaQuestionView } from "@prg/core";
import { useId, type FormEvent } from "react";
import type { OnCard } from "./card-panel.js";
import { useDraft } from "./drafts.js";
import { SavedWords } from "./saved-words.js";

interface AreaProps {
  readonly question: AreaQuestionView;
  readonly busy: boolean;
  readonly onCard: OnCard;
}

export function AreaQuestion({ question: { area, state, words: saved }, busy, onCard }: AreaProps) {
  const heading = useId();
  const [{ words }, change] = useDraft("area", area);
  const ready = !busy && words.trim() !== "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (ready && (await onCard({ action: "answer_area", area, words }))) change({ words: "" });
  }

  return (
    <section className="card" aria-labelledby={heading}>
      <h4 id={heading}>{showBidi(`${area}: what is this part for?`)}</h4>
      {state === "open" && (
        <form onSubmit={submit}>
          <label>
            Your answer
            <textarea
              rows={3}
              maxLength={4000}
              value={words}
              onChange={(event) => change({ words: event.target.value })}
            />
          </label>
          <div className="marks">
            <button type="submit" disabled={!ready}>
              Save the answer
            </button>
            <button type="button" disabled={busy} onClick={() => void onCard({ action: "skip_area", area })}>
              Skip
            </button>
          </div>
        </form>
      )}
      <SavedWords label="Your answer" words={saved} />
      <p role="status">{state === "answered" ? "Answer recorded." : state === "skipped" ? "Skip recorded." : ""}</p>
    </section>
  );
}
