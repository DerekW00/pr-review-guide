import { DEPTHS, type Depth } from "@prg/core";
import { useId, useState, type FormEvent } from "react";

interface OverrideProps {
  readonly busy: boolean;
  readonly onOverride: (depth: Depth, reason: string) => Promise<boolean>;
}

export function OverrideForm({ busy, onOverride }: OverrideProps) {
  const heading = useId();
  const [depth, setDepth] = useState<Depth | null>(null);
  const [reason, setReason] = useState("");
  const ready = !busy && depth !== null && reason.trim() !== "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || !(await onOverride(depth, reason))) return;
    setDepth(null);
    setReason("");
  }

  return (
    <form aria-labelledby={heading} onSubmit={submit}>
      <h2 id={heading}>Change the depth</h2>
      <fieldset>
        <legend>Depth</legend>
        {DEPTHS.map((each) => (
          <label key={each}>
            <input type="radio" name="depth" checked={depth === each} onChange={() => setDepth(each)} />
            {each}
          </label>
        ))}
      </fieldset>
      <label>
        Reason
        <input type="text" value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <button type="submit" disabled={!ready}>
        Change the depth
      </button>
    </form>
  );
}
