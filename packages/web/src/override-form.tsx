import { DEPTHS, type Depth } from "@prg/core";
import { useId, useState, type FormEvent, type Ref } from "react";
import { useDraft } from "./drafts.js";
import { InlineError } from "./inline-error.js";

interface OverrideProps {
  readonly unitId: string;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly currentDepth: Depth;
  readonly busy: boolean;
  readonly saving?: boolean;
  readonly error?: string | null;
  readonly onDismissError?: () => void;
  readonly onOverride: (depth: Depth, reason: string) => Promise<boolean>;
  readonly formRef?: Ref<HTMLFormElement> | undefined;
}

export function OverrideForm({
  unitId,
  open,
  onToggle,
  currentDepth,
  busy,
  saving = false,
  error = null,
  onDismissError,
  onOverride,
  formRef,
}: OverrideProps) {
  const heading = useId();
  const panelId = useId();
  const [depth, setDepth] = useState<Depth | null>(null);
  const [{ words: reason }, changeDraft, draft] = useDraft("override", unitId);
  const [confirmed, setConfirmed] = useState<Depth | null>(null);
  const incomplete = depth === null || reason.trim() === "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || incomplete) return;
    if (!(await onOverride(depth, reason))) return;
    setConfirmed(depth);
    setDepth(null);
    draft.clearIf(reason);
  }

  if (!open) {
    return (
      <div className="depth-closed">
        <button type="button" className="btn" aria-expanded={false} aria-controls={panelId} onClick={onToggle}>
          Change the depth
        </button>
        {confirmed !== null && (
          <p role="status" className="saved-note">
            Depth changed to {confirmed}.
          </p>
        )}
      </div>
    );
  }

  return (
    <form ref={formRef} id={panelId} tabIndex={-1} className="end-box" aria-labelledby={heading} onSubmit={submit}>
      <div className="end-box-head">
        <div>
          <h2 id={heading}>Change the depth</h2>
          <p className="meta">Now: {currentDepth}</p>
        </div>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onToggle}>
          Close
        </button>
      </div>
      <fieldset className="radio-group">
        <legend>Depth</legend>
        {DEPTHS.map((each) => (
          <label key={each} className="radio-opt">
            <input
              type="radio"
              name="depth"
              checked={depth === each}
              onChange={() => {
                if (!saving) setDepth(each);
              }}
            />
            {each}
          </label>
        ))}
      </fieldset>
      <label className="field-label">
        Reason
        <input
          type="text"
          className="text-input"
          readOnly={saving}
          value={reason}
          onChange={(event) => changeDraft({ words: event.target.value })}
        />
      </label>
      <div className="end-actions">
        <button type="submit" className="btn" disabled={incomplete} aria-disabled={busy || undefined}>
          Change the depth
        </button>
        {saving && <span className="saving-note">Saving…</span>}
        {confirmed !== null && (
          <p role="status" className="saved-note">
            Depth changed to {confirmed}.
          </p>
        )}
      </div>
      {error !== null && onDismissError && <InlineError message={error} onDismiss={onDismissError} />}
    </form>
  );
}
