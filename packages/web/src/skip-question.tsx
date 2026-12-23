import { useEffect, useId, useRef, useState } from "react";

interface SkipQuestionProps {
  readonly label: string;
  readonly words: string;
  readonly busy: boolean;
  readonly className?: string;
  readonly skipping?: boolean;
  readonly onSkip: (agreed: string) => Promise<unknown>;
}

export function SkipQuestion({
  label,
  words,
  busy,
  className = "btn btn-ghost skip-question-btn",
  skipping = false,
  onSkip,
}: SkipQuestionProps) {
  const promptId = useId();
  const [asking, setAsking] = useState(false);
  const [sent, setSent] = useState(false);
  const underway = sent || skipping;
  const keepRef = useRef<HTMLButtonElement | null>(null);
  const skipRef = useRef<HTMLButtonElement | null>(null);
  const backToSkip = useRef(false);
  const hasText = words.trim() !== "";
  const confirming = asking && hasText;
  if (asking && !hasText) setAsking(false);

  useEffect(() => {
    if (confirming) {
      keepRef.current?.focus();
    } else if (backToSkip.current) {
      backToSkip.current = false;
      skipRef.current?.focus();
    }
  }, [confirming]);

  async function skip() {
    if (busy || underway) return;
    setSent(true);
    try {
      await onSkip(words);
    } finally {
      setSent(false);
    }
  }

  if (!confirming) {
    return (
      <button
        ref={skipRef}
        type="button"
        className={className}
        aria-disabled={busy || underway || undefined}
        onClick={() => {
          if (busy || underway) return;
          if (hasText) setAsking(true);
          else void skip();
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <div className="skip-confirm" role="group" aria-labelledby={promptId}>
      <span id={promptId}>Skip and discard your text?</span>
      <button type="button" className="btn btn-sm" aria-disabled={busy || underway || undefined} onClick={() => void skip()}>
        Skip and discard
      </button>
      <button
        ref={keepRef}
        type="button"
        className="btn btn-sm"
        aria-disabled={underway || undefined}
        onClick={() => {
          if (underway) return;
          backToSkip.current = true;
          setAsking(false);
        }}
      >
        Keep my text
      </button>
    </div>
  );
}
