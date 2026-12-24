import { MODEL_LABEL, showBidi } from "@prg/core";
import type { GuidePart } from "./guide-parts.js";

interface SectionNoteProps {
  readonly part: GuidePart;
  readonly className: string;
  readonly short?: boolean;
}

export function SectionNote({ part: { number, stop }, className, short = false }: SectionNoteProps) {
  return (
    <section className={className} aria-label="Guide of this section">
      <p className="section-note-title">{showBidi(`${number}. ${stop.title}`)}</p>
      <p className="section-note-label">
        <span className="model-label">{MODEL_LABEL}</span>
      </p>
      {!short && <p>{showBidi(stop.reason)}</p>}
      {stop.look !== null && (
        <p className="guide-look">
          <strong className="guide-word">Look for</strong> <span>{showBidi(stop.look)}</span>
        </p>
      )}
    </section>
  );
}
