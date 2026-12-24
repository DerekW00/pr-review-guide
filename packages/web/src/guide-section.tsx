import {
  MODEL_LABEL,
  PROVIDER_NAMES,
  RAISED_LABEL,
  showBidi,
  type CiteView,
  type GuideConceptView,
  type GuideStopView,
  type LayerView,
} from "@prg/core";
import { useId, type ReactNode } from "react";
import { CiteChip, type CiteTarget } from "./cite-chip.js";
import { ConceptBlock } from "./concept-block.js";
import {
  guideHunks,
  isShown,
  partsOf,
  sectionId,
  sectionTextId,
  type GuidePart,
  type OpenGuide,
  type OpenSections,
  type ReadingOrder,
} from "./guide-parts.js";
import { LayerSummary } from "./layer-section.js";
import { isFirstClick } from "./mark-buttons.js";
import { MarkState } from "./mark-notes.js";
import { hunkCountLabel } from "./marks.js";
import { StopFiles, type HunkSlots } from "./stop-section.js";
import { sectionPlace } from "./use-unit-screen.js";
import { ACCESS_NAMES } from "./writer-line.js";

const ORDERS: readonly { order: ReadingOrder; label: string }[] = [
  { order: "model", label: "Order from the model" },
  { order: "rules", label: "Order from the rules" },
];

interface SectionProps extends HunkSlots {
  readonly layers: readonly LayerView[];
  readonly sections: OpenSections;
  readonly onToggle: (stop: GuideStopView) => void;
  readonly onMarkSection: (part: GuidePart) => void;
  readonly onShowLine: CiteTarget;
}

interface GuideProps extends SectionProps {
  readonly guide: OpenGuide;
  readonly order: ReadingOrder;
  readonly onOrder: (order: ReadingOrder) => void;
  readonly onToggleSupporting: () => void;
  readonly onGoToConcept: (concept: GuideConceptView) => void;
  readonly footer?: ReactNode;
}

function Cite({ cite, onShowLine }: { readonly cite: CiteView | null; readonly onShowLine: CiteTarget }) {
  if (cite === null) return <span className="meta">No line cited</span>;
  return <CiteChip cite={cite} onShowLine={onShowLine} />;
}

function GuideTop({
  guide: { summary, raised, concepts, context, question, origin },
  onShowLine,
  onGoToConcept,
  heading,
}: Pick<GuideProps, "guide" | "onShowLine" | "onGoToConcept"> & { readonly heading: string }) {
  return (
    <div className="guide-top" data-model-text="summary">
      <div className="guide-head">
        <h2 id={heading}>Guide</h2>
        <span className="model-label">{MODEL_LABEL}</span>
      </div>
      {origin?.provider !== undefined && (
        <p className="meta">
          {[
            `Written by ${PROVIDER_NAMES[origin.provider]}`,
            ...(origin.access === undefined ? [] : [ACCESS_NAMES[origin.access]]),
            ...(origin.model === null ? [] : [showBidi(origin.model)]),
          ].join(" · ")}
        </p>
      )}
      {summary !== null && <p className="guide-summary">{showBidi(summary)}</p>}
      {raised && (
        <p className="guide-raised">
          <span>{showBidi(`${raised.depth}, ${RAISED_LABEL}: ${raised.reason}`)}</span>{" "}
          <Cite cite={raised.cite} onShowLine={onShowLine} />
        </p>
      )}
      {concepts.length > 0 && (
        <div className="guide-concepts">
          <strong className="guide-word">Concepts</strong>
          <ul aria-label="Concepts in this change">
            {concepts.map((concept) => (
              <li key={concept.id}>
                <button type="button" className="btn btn-sm btn-quiet" onClick={() => onGoToConcept(concept)}>
                  {showBidi(concept.name)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="guide-question">
        <strong className="guide-word">Keep in mind</strong> <span>{showBidi(question)}</span>
      </p>
      {context.length > 0 && (
        <details className="guide-more">
          <summary>Context ({context.length})</summary>
          <ul className="context">
            {context.map(({ text, cite }, index) => (
              <li key={index}>
                <span>{showBidi(text)}</span> <Cite cite={cite} onShowLine={onShowLine} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function GuideStop({
  part,
  layers,
  sections,
  onToggle,
  onMarkSection,
  onShowLine,
  ...slots
}: SectionProps & { readonly part: GuidePart }) {
  const { number, stop, concepts } = part;
  const heading = useId();
  const content = useId();
  const open = isShown(sections, stop);
  const hunks = guideHunks(stop, layers);
  const unitHunks = layers.flatMap((layer) => layer.stops.flatMap((each) => each.hunks));
  const unmarked = hunks.filter(({ status }) => status === "open").length;
  const prs = layers.map(({ ref }) => ref.number).filter((pr) => stop.hunks.some((each) => each.pr === pr));
  const from = layers.length > 1 ? ` from ${prs.map((pr) => `#${pr}`).join(", ")}` : "";
  const place = sectionPlace(stop.id);
  return (
    <section id={sectionId(stop.id)} className="guide-stop" aria-labelledby={heading} tabIndex={-1}>
      <div className="guide-stop-head">
        <h3 id={heading}>
          <button
            type="button"
            className="stop-toggle"
            aria-expanded={open}
            aria-controls={content}
            onClick={() => onToggle(stop)}
          >
            {showBidi(`${number}. ${stop.title}`)}
          </button>
        </h3>
        <span className="meta">
          {hunkCountLabel(hunks.length)}
          {from}, {unmarked} with no mark
        </span>
        {open && !slots.locked && unmarked > 0 && (
          <button
            type="button"
            className="btn btn-sm btn-quiet mark-section"
            aria-disabled={slots.savingMark !== null || undefined}
            onClick={(event) => {
              if (isFirstClick(event)) onMarkSection(part);
            }}
          >
            Mark section read, I can explain it
          </button>
        )}
      </div>
      <MarkState
        saving={slots.savingMark === place}
        error={slots.markErrors.get(place)}
        onDismiss={() => slots.onDismissMarkError(place)}
      />
      <div id={content} hidden={!open}>
        {open && (
          <>
            <div id={sectionTextId(stop.id)} className="guide-text" data-model-text="section">
              <p>
                <span className="guide-does">{showBidi(stop.reason)}</span>{" "}
                <CiteChip cite={stop.cite} onShowLine={onShowLine} />
              </p>
              {stop.look !== null && (
                <p className="guide-look">
                  <strong className="guide-word">Look for</strong>
                  <span>{showBidi(stop.look)}</span>
                </p>
              )}
              <span className="model-label">{MODEL_LABEL}</span>
            </div>
            <StopFiles stop={{ id: stop.id, title: stop.title, hunks }} unitHunks={unitHunks} {...slots} />
            {concepts.map((concept) => (
              <ConceptBlock key={concept.id} concept={concept} onShowLine={onShowLine} />
            ))}
          </>
        )}
      </div>
    </section>
  );
}

export function GuideSection({
  guide,
  order,
  onOrder,
  onToggleSupporting,
  onGoToConcept,
  footer,
  ...props
}: GuideProps) {
  const heading = useId();
  const legend = useId();
  const group = useId();
  const parts = partsOf(guide);
  const core = parts.filter(({ stop }) => stop.kind === "core");
  const supporting = parts.filter(({ stop }) => stop.kind === "supporting");
  return (
    <section aria-labelledby={heading} className="guide">
      <GuideTop heading={heading} guide={guide} onShowLine={props.onShowLine} onGoToConcept={onGoToConcept} />
      {order === "model" && (
        <>
          {core.map((part) => (
            <GuideStop key={part.stop.id} part={part} {...props} />
          ))}
          {supporting.length > 0 && (
            <div className="guide-supporting">
              <button
                type="button"
                className="stop-toggle"
                aria-expanded={props.sections.supporting}
                aria-controls={group}
                onClick={onToggleSupporting}
              >
                Supporting changes ({supporting.length} {supporting.length === 1 ? "section" : "sections"})
              </button>
              <div id={group} hidden={!props.sections.supporting}>
                {props.sections.supporting &&
                  supporting.map((part) => <GuideStop key={part.stop.id} part={part} {...props} />)}
              </div>
            </div>
          )}
          <details className="guide-more">
            <summary>What the rules found, and what they did not check</summary>
            {props.layers.map((layer) => (
              <LayerSummary key={layer.ref.number} layer={layer} showTitle={props.layers.length > 1} />
            ))}
          </details>
        </>
      )}
      <fieldset className="radio-group guide-order" role="radiogroup" aria-labelledby={legend}>
        <legend id={legend}>Reading order</legend>
        {ORDERS.map((each) => (
          <label key={each.order} className="radio-opt">
            <input type="radio" name={legend} checked={order === each.order} onChange={() => onOrder(each.order)} />
            {each.label}
          </label>
        ))}
      </fieldset>
      {footer}
    </section>
  );
}
