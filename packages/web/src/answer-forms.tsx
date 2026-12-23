import { showBidi, type CardPoint } from "@prg/core";
import type { FormEvent, ReactNode } from "react";
import { useDraft, type DraftName } from "./drafts.js";

interface AnswerFormProps {
  readonly draft: DraftName;
  readonly question: string;
  readonly busy: boolean;
  readonly onSave: (words: string) => Promise<boolean>;
  readonly skip: ReactNode;
}

export function AnswerForm({ draft, question, busy, onSave, skip }: AnswerFormProps) {
  const [{ words }, change] = useDraft(...draft);
  const ready = !busy && words.trim() !== "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (ready && (await onSave(words))) change({ words: "" });
  }

  return (
    <form onSubmit={submit}>
      <label>
        {showBidi(question)}
        <textarea rows={4} maxLength={4000} value={words} onChange={(event) => change({ words: event.target.value })} />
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
  readonly draft: DraftName;
  readonly points: readonly CardPoint[];
  readonly legend: string;
  readonly busy: boolean;
  readonly onSave: (ticked: string[]) => Promise<boolean>;
}

export function PointsForm({ draft, points, legend, busy, onSave }: PointsFormProps) {
  const [{ ticked }, change] = useDraft(...draft);

  function toggle(id: string) {
    const next = new Set(ticked);
    if (!next.delete(id)) next.add(id);
    change({ ticked: next });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const chosen = points.map((point) => point.id).filter((id) => ticked.has(id));
    if (await onSave(chosen)) change({ ticked: new Set<string>() });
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
