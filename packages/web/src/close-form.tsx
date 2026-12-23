import { END_STATE_LABELS, END_STATES, NO_PATCH_NOTE, type EndState, type LayerView } from "@prg/core";
import { useId, useState, type FormEvent } from "react";

interface CloseProps {
  readonly busy: boolean;
  readonly openHunks: number;
  readonly layers: readonly LayerView[];
  readonly endState: EndState | null;
  readonly onClose: (endState: EndState) => Promise<boolean>;
}

export function CloseForm({ busy, openHunks, layers, endState, onClose }: CloseProps) {
  const heading = useId();
  const [chosen, setChosen] = useState<EndState | null>(null);
  const notChecked = layers.flatMap((layer) => layer.notChecked);
  const files = notChecked.filter((entry) => entry.endsWith(`: ${NO_PATCH_NOTE}`)).length;
  const others = notChecked.length - files;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (chosen !== null && (await onClose(chosen))) setChosen(null);
  }

  return (
    <form aria-labelledby={heading} onSubmit={submit}>
      <h2 id={heading}>End this unit</h2>
      {endState !== null && <p role="status">Ended as: {END_STATE_LABELS[endState]}</p>}
      <p>Open hunks: {openHunks}</p>
      <p>Files not checked: {files}</p>
      {others > 0 && <p>Other things not checked: {others}</p>}
      <fieldset>
        <legend>End state</legend>
        {END_STATES.map((state) => (
          <label key={state}>
            <input type="radio" name="end-state" checked={chosen === state} onChange={() => setChosen(state)} />
            {END_STATE_LABELS[state]}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={busy || chosen === null}>
        End the unit
      </button>
    </form>
  );
}
