import { showBidi, type CiteView } from "@prg/core";
import { CiteChip, type CiteTarget } from "./cite-chip.js";

interface HiddenAnswerProps {
  readonly text: string;
  readonly cite?: CiteView | undefined;
  readonly onShowLine: CiteTarget;
}

export function HiddenAnswer({ text, cite, onShowLine }: HiddenAnswerProps) {
  return (
    <details className="guide-more hidden-answer" data-model-text="answer">
      <summary>Show the answer</summary>
      <p>
        <span>{showBidi(text)}</span> {cite && <CiteChip cite={cite} onShowLine={onShowLine} />}
      </p>
    </details>
  );
}
