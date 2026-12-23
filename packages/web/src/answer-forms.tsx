import { showBidi, type CardPoint } from "@prg/core";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useDraft, type DraftName } from "./drafts.js";
import { useKeptCaret } from "./typing-guard.js";

interface AnswerFormProps {
  readonly draft: DraftName;
  readonly question: string;
  readonly busy: boolean;
  readonly onSave: (words: string) => Promise<boolean>;
  readonly skip: ReactNode;
}

export function AnswerForm({ draft, question, busy, onSave, skip }: AnswerFormProps) {
  const hintId = useId();
  const [{ words }, change, handle] = useDraft(...draft);
  const fieldRef = useKeptCaret(handle.key);
  const [saving, setSaving] = useState(false);
  const locked = busy || saving;
  const empty = words.trim() === "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || empty) return;
    setSaving(true);
    try {
      if (await onSave(words)) handle.clearIf(words);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="answer-form" onSubmit={submit}>
      <label>
        {showBidi(question)}
        <textarea
          ref={fieldRef}
          rows={4}
          maxLength={4000}
          readOnly={locked}
          value={words}
          onChange={(event) => {
            if (!locked) change({ words: event.target.value });
          }}
        />
      </label>
      <div className="marks">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={empty && !saving}
          aria-disabled={locked || undefined}
          aria-describedby={empty && !saving ? hintId : undefined}
        >
          {saving ? "Saving…" : "Save the answer"}
        </button>
        {empty && !saving && (
          <span id={hintId} className="field-hint">
            Write an answer first.
          </span>
        )}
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
  const [saving, setSaving] = useState(false);
  const locked = busy || saving;

  function toggle(id: string) {
    if (locked) return;
    const next = new Set(ticked);
    if (!next.delete(id)) next.add(id);
    change({ ticked: next });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    setSaving(true);
    try {
      const chosen = points.map((point) => point.id).filter((id) => ticked.has(id));
      if (await onSave(chosen)) change({ ticked: new Set<string>() });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="points-form" onSubmit={submit}>
      <fieldset className="points-fieldset" tabIndex={-1}>
        <legend>{legend}</legend>
        {points.map((point) => (
          <label key={point.id} className="point-option">
            <input
              type="checkbox"
              checked={ticked.has(point.id)}
              aria-disabled={locked || undefined}
              onChange={() => toggle(point.id)}
            />
            <span>{showBidi(point.text)}</span>
          </label>
        ))}
      </fieldset>
      <div className="marks">
        <button type="submit" className="btn btn-primary" aria-disabled={locked || undefined}>
          {saving ? "Saving…" : "Save the points"}
        </button>
      </div>
    </form>
  );
}
