import { showBidi } from "@prg/core";
import type { GuidePart } from "./guide-parts.js";

interface SectionNoteProps {
  readonly part: GuidePart;
  readonly className: string;
}

export function SectionNote({ part: { number, stop }, className }: SectionNoteProps) {
  return (
    <section className={className} aria-label="Guide of this section">
      <p className="section-note-title">{showBidi(`${number}. ${stop.title}`)}</p>
      {stop.look !== null && (
        <p className="guide-look">
          <strong className="guide-word">Find out</strong> <span>{showBidi(stop.look)}</span>
        </p>
      )}
    </section>
  );
}
