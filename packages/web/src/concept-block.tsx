import { CONCEPT_LABEL, MODEL_LABEL, showBidi, type GuideConceptView } from "@prg/core";
import { useId, useState } from "react";
import { CiteChip, type CiteTarget } from "./cite-chip.js";
import { conceptDomId } from "./guide-parts.js";

interface ConceptBlockProps {
  readonly concept: GuideConceptView;
  readonly onShowLine: CiteTarget;
}

export function ConceptBlock({ concept, onShowLine }: ConceptBlockProps) {
  const { id, name, explains, here, question, points } = concept;
  const [compared, setCompared] = useState(false);
  const heading = useId();
  const answers = useId();
  return (
    <section
      id={conceptDomId(id)}
      className="concept"
      aria-labelledby={heading}
      tabIndex={-1}
      data-model-text="concept"
    >
      <h4 id={heading}>{showBidi(name)}</h4>
      <p className="concept-kind">
        <span className="model-label">{MODEL_LABEL}</span> <span>{CONCEPT_LABEL}</span>
      </p>
      <p>{showBidi(explains)}</p>
      <p className="concept-here">
        <strong className="guide-word">In this change</strong> <span>{showBidi(here.text)}</span>{" "}
        <CiteChip cite={here.cite} onShowLine={onShowLine} />
      </p>
      <p className="concept-question">
        <strong className="guide-word">Ask yourself</strong> <span>{showBidi(question)}</span>
      </p>
      <button
        type="button"
        className="btn btn-sm btn-quiet"
        aria-expanded={compared}
        aria-controls={answers}
        onClick={() => setCompared((open) => !open)}
      >
        Compare with the points
      </button>
      <ul id={answers} className="concept-points" hidden={!compared}>
        {compared && points.map((point, index) => <li key={index}>{showBidi(point)}</li>)}
      </ul>
    </section>
  );
}
