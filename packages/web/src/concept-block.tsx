import { CONCEPT_LABEL, MODEL_LABEL, showBidi, type GuideConceptView, type ReadingView } from "@prg/core";
import { useId, useState } from "react";
import { CiteChip, type CiteTarget } from "./cite-chip.js";

interface ConceptBlockProps {
  readonly concept: GuideConceptView;
  readonly explained?: ReadingView["explained"][number] | undefined;
  readonly onShowLine: CiteTarget;
}

export function ConceptBlock({ concept, explained, onShowLine }: ConceptBlockProps) {
  const { name, explains, here, question, points } = concept;
  const [shown, setShown] = useState(false);
  const heading = useId();
  const answer = useId();
  return (
    <section className="concept" aria-labelledby={heading} data-model-text="concept">
      <div className="concept-head">
        <h4 id={heading}>{showBidi(name)}</h4>
        <span className="model-label">{MODEL_LABEL}</span>
      </div>
      <p className="concept-question">{showBidi(question)}</p>
      <div className="concept-ask">
        <span className="meta">
          {explained ? showBidi(`Explained on ${explained.day} in ${explained.unit}.`) : "Answer in your head first."}
        </span>
        <button
          type="button"
          className="btn btn-sm btn-quiet"
          aria-expanded={shown}
          aria-controls={answer}
          onClick={() => setShown((open) => !open)}
        >
          Show the answer
        </button>
      </div>
      <div id={answer} className="concept-answer" hidden={!shown}>
        {shown && (
          <>
            <ul className="concept-points">
              {points.map((point, index) => (
                <li key={index}>{showBidi(point)}</li>
              ))}
            </ul>
            <p>
              <span className="concept-kind">{CONCEPT_LABEL}</span> <span>{showBidi(explains)}</span>
            </p>
            <p className="concept-here">
              <strong className="guide-word">In this change</strong> <span>{showBidi(here.text)}</span>{" "}
              <CiteChip cite={here.cite} onShowLine={onShowLine} />
            </p>
          </>
        )}
      </div>
    </section>
  );
}
