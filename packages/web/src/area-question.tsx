import { showBidi, type AreaQuestionView } from "@prg/core";
import { useId, useState, type FormEvent } from "react";
import type { OnCard } from "./card-panel.js";

const QUESTION = "What is this part for?";

interface AreaProps {
  readonly question: AreaQuestionView;
  readonly busy: boolean;
  readonly onCard: OnCard;
}

export function AreaQuestion({ question: { area, state }, busy, onCard }: AreaProps) {
  const heading = useId();
  const [words, setWords] = useState("");
  const ready = !busy && words.trim() !== "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (ready && (await onCard({ action: "answer_area", area, words }))) setWords("");
  }

  return (
    <section className="card" aria-labelledby={heading}>
      <h4 id={heading}>{QUESTION}</h4>
      <p>{showBidi(area)}</p>
      {state === "open" && (
        <form onSubmit={submit}>
          <label>
            {QUESTION}
            <input type="text" maxLength={4000} value={words} onChange={(event) => setWords(event.target.value)} />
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
      <p role="status">{state === "answered" ? "Answer recorded." : state === "skipped" ? "Skip recorded." : ""}</p>
    </section>
  );
}
