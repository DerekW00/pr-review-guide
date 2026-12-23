import { showBidi, type CardPoint } from "@prg/core";
import { useState, type FormEvent, type ReactNode } from "react";

interface AnswerFormProps {
  readonly question: string;
  readonly busy: boolean;
  readonly onSave: (words: string) => Promise<boolean>;
  readonly skip: ReactNode;
}

export function AnswerForm({ question, busy, onSave, skip }: AnswerFormProps) {
  const [words, setWords] = useState("");
  const ready = !busy && words.trim() !== "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (ready && (await onSave(words))) setWords("");
  }

  return (
    <form onSubmit={submit}>
      <label>
        {showBidi(question)}
        <textarea rows={4} maxLength={4000} value={words} onChange={(event) => setWords(event.target.value)} />
      </label>
      <div className="marks">
        <button type="submit" disabled={!ready}>
          Save the answer
        </button>
        {skip}
      </div>
    </form>
  );
}

interface PointsFormProps {
  readonly points: readonly CardPoint[];
  readonly legend: string;
  readonly busy: boolean;
  readonly onSave: (ticked: string[]) => Promise<boolean>;
}

export function PointsForm({ points, legend, busy, onSave }: PointsFormProps) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set<string>());

  function toggle(id: string) {
    const next = new Set(ticked);
    if (!next.delete(id)) next.add(id);
    setTicked(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const chosen = points.map((point) => point.id).filter((id) => ticked.has(id));
    if (await onSave(chosen)) setTicked(new Set<string>());
  }

  return (
    <form onSubmit={submit}>
      <fieldset>
        <legend>{legend}</legend>
        {points.map((point) => (
          <label key={point.id}>
            <input type="checkbox" checked={ticked.has(point.id)} onChange={() => toggle(point.id)} />
            {showBidi(point.text)}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={busy}>
        Save the points
      </button>
    </form>
  );
}
