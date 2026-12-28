import {
  MODEL_LABEL,
  PROVIDER_NAMES,
  RAISED_LABEL,
  showBidi,
  type CiteView,
  type GuideStopView,
  type HunkView,
  type LayerView,
  type PartStatus,
  type ReadingView,
} from "@prg/core";
import { useId, type ReactNode } from "react";
import { CiteChip, type CiteTarget } from "./cite-chip.js";
import { ConceptBlock } from "./concept-block.js";
import { HiddenAnswer } from "./hidden-answer.js";
import {
  countUnmarked,
  endText,
  guideHunks,
  isMarked,
  isShown,
  notReadText,
  partAfter,
  partsOf,
  sectionEndId,
  sectionId,
  sectionNextId,
  sectionTextId,
  type GuidePart,
  type OpenGuide,
  type OpenSections,
  type ReadingOrder,
} from "./guide-parts.js";
import { LayerSummary } from "./layer-section.js";
import { isFirstClick } from "./mark-buttons.js";
import { MarkState } from "./mark-notes.js";
import { hunkCountLabel, STATUS_SIGNS } from "./marks.js";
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
  readonly reading?: ReadingView | undefined;
  readonly onToggle: (stop: GuideStopView) => void;
  readonly onMarkSection: (part: GuidePart) => void;
  readonly onNextSection: (from: GuidePart, to: GuidePart) => void;
  readonly onEndUnit: () => void;
  readonly onShowLine: CiteTarget;
}

interface GuideProps extends SectionProps {
  readonly guide: OpenGuide;
  readonly order: ReadingOrder;
  readonly onOrder: (order: ReadingOrder) => void;
  readonly onToggleSupporting: () => void;
  readonly footer?: ReactNode;
}

function Cite({ cite, onShowLine }: { readonly cite: CiteView | null; readonly onShowLine: CiteTarget }) {
  if (cite === null) return <span className="meta">No line cited</span>;
  return <CiteChip cite={cite} onShowLine={onShowLine} />;
}

function GuideTop({
  guide: { summary, why, raised, context, question, answer, origin },
  onShowLine,
  heading,
}: Pick<GuideProps, "guide" | "onShowLine"> & { readonly heading: string }) {
  return (
    <div className="guide-top" data-model-text="summary">
      <div className="guide-head">
        <h2 id={heading}>Guide</h2>
        {origin?.provider === undefined && <span className="model-label">{MODEL_LABEL}</span>}
        {raised && (
          <details className="guide-more guide-raised">
            <summary>{showBidi(`${raised.depth}, ${RAISED_LABEL}`)}</summary>
            <p>
              <span>{showBidi(raised.reason)}</span> <Cite cite={raised.cite} onShowLine={onShowLine} />
            </p>
          </details>
        )}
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
      {origin?.provider !== undefined && (
        <p className="meta">
          {[
            `Written by ${PROVIDER_NAMES[origin.provider]}`,
            ...(origin.access === undefined ? [] : [ACCESS_NAMES[origin.access]]),
            ...(origin.model === null ? [] : [showBidi(origin.model)]),
          ].join(" · ")}
        </p>
      )}
      {why !== undefined && (
        <p className="guide-why">
          <strong className="guide-word">Why</strong> <span>{showBidi(why)}</span>{" "}
          <span className="meta">From the PR description, not checked against the code</span>
        </p>
      )}
      {summary !== null && <p className="guide-summary">{showBidi(summary)}</p>}
      <p className="guide-question">
        <strong className="guide-word">Read to answer</strong> <span>{showBidi(question)}</span>
      </p>
      {answer && <HiddenAnswer text={answer.text} cite={answer.cite} onShowLine={onShowLine} />}
    </div>
  );
}

const SIGN_ORDER: readonly PartStatus[] = ["open", "gap", "skipped", "explained"];

function stateSign(hunks: readonly HunkView[]): string {
  const first = SIGN_ORDER.find((each) => hunks.some(({ status }) => status === each));
  return STATUS_SIGNS[first ?? "not_applicable"];
}

interface SectionEndProps {
  readonly part: GuidePart;
  readonly total: number;
  readonly next: GuidePart | null;
  readonly marked: boolean;
  readonly locked: boolean;
  readonly notRead: string | null;
  readonly onNextSection: SectionProps["onNextSection"];
  readonly onEndUnit: SectionProps["onEndUnit"];
}

function SectionEnd({ part, total, next, marked, locked, notRead, onNextSection, onEndUnit }: SectionEndProps) {
  return (
    <div className="section-end-next">
      {marked && !locked && <p>{endText(part, total)}</p>}
      {(next !== null || !locked) && (
        <button
          id={sectionNextId(part.stop.id)}
          type="button"
          className="btn btn-primary"
          onClick={(event) => {
            if (!isFirstClick(event)) return;
            if (next) onNextSection(part, next);
            else onEndUnit();
          }}
        >
          {next ? showBidi(`Next: ${next.stop.title}`) : "End this unit"}
        </button>
      )}
      <p>
        <span>You can stop here.</span>
        {notRead !== null && <> {notRead}</>}
      </p>
    </div>
  );
}

function GuideStop({
  part,
  parts,
  layers,
  sections,
  reading,
  onToggle,
  onMarkSection,
  onNextSection,
  onEndUnit,
  onShowLine,
  ...slots
}: SectionProps & { readonly part: GuidePart; readonly parts: readonly GuidePart[] }) {
  const { number, stop, concepts } = part;
  const heading = useId();
  const content = useId();
  const state = useId();
  const open = isShown(sections, stop);
  const hunks = guideHunks(stop, layers);
  const unitHunks = layers.flatMap((layer) => layer.stops.flatMap((each) => each.hunks));
  const unmarked = countUnmarked(hunks);
  const gaps = hunks.filter(({ status }) => status === "gap").length;
  const skipped = hunks.filter(({ status }) => status === "skipped").length;
  const prs = layers.map(({ ref }) => ref.number).filter((pr) => stop.hunks.some((each) => each.pr === pr));
  const from = layers.length > 1 ? ` from ${prs.map((pr) => `#${pr}`).join(", ")}` : "";
  const place = sectionPlace(stop.id);
  return (
    <section
      id={sectionId(stop.id)}
      className={open ? "guide-stop" : "guide-stop is-closed"}
      aria-labelledby={heading}
      tabIndex={-1}
    >
      <div className="guide-stop-head">
        {!open && (
          <span className="section-state" aria-hidden="true">
            {stateSign(hunks)}
          </span>
        )}
        <h3 id={heading}>
          <button
            type="button"
            className="stop-toggle"
            aria-expanded={open}
            aria-controls={content}
            aria-describedby={state}
            onClick={() => onToggle(stop)}
          >
            {showBidi(`${number}. ${stop.title}`)}
          </button>
        </h3>
        <span id={state} className={open ? "meta" : "meta sr-only"}>
          {`${hunkCountLabel(hunks.length)}${from}, ${unmarked} with no mark`}
          {!open && gaps > 0 && `, ${gaps} ${gaps === 1 ? "gap" : "gaps"}`}
          {!open && skipped > 0 && `, ${skipped} skipped`}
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
            I can explain this section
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
              {stop.look !== null && (
                <p className="guide-find">
                  <strong>Find out:</strong> <span>{showBidi(stop.look)}</span>
                  {stop.answer && (
                    <>
                      {" "}
                      <span className="meta">Look at</span> <CiteChip cite={stop.answer} onShowLine={onShowLine} />
                    </>
                  )}
                </p>
              )}
              {stop.look !== null && stop.says !== undefined && <HiddenAnswer text={stop.says} onShowLine={onShowLine} />}
              <p>
                <span className="guide-does">{showBidi(stop.reason)}</span>{" "}
                <CiteChip cite={stop.cite} onShowLine={onShowLine} />
              </p>
            </div>
            <StopFiles stop={{ id: stop.id, title: stop.title, hunks }} unitHunks={unitHunks} {...slots} />
            <div
              id={sectionEndId(stop.id)}
              className="section-end"
              role="group"
              aria-label={`End of section ${number}`}
              tabIndex={-1}
            >
              {concepts.map((concept) => (
                <ConceptBlock
                  key={concept.id}
                  concept={concept}
                  explained={reading?.explained.find(({ conceptId }) => conceptId === concept.id)}
                  onShowLine={onShowLine}
                />
              ))}
              <SectionEnd
                part={part}
                total={parts.length}
                next={partAfter(parts, part, layers, slots.locked)}
                marked={isMarked(part, layers)}
                locked={slots.locked}
                notRead={notReadText(parts.slice(0, number - 1), reading?.flagged ?? [])}
                onNextSection={onNextSection}
                onEndUnit={onEndUnit}
              />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export function GuideSection({ guide, order, onOrder, onToggleSupporting, footer, ...props }: GuideProps) {
  const heading = useId();
  const legend = useId();
  const group = useId();
  const parts = partsOf(guide);
  const core = parts.filter(({ stop }) => stop.kind === "core");
  const supporting = parts.filter(({ stop }) => stop.kind === "supporting");
  return (
    <section aria-labelledby={heading} className="guide">
      <GuideTop heading={heading} guide={guide} onShowLine={props.onShowLine} />
      {order === "model" && (
        <>
          {core.map((part) => (
            <GuideStop key={part.stop.id} part={part} parts={parts} {...props} />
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
                  supporting.map((part) => <GuideStop key={part.stop.id} part={part} parts={parts} {...props} />)}
              </div>
            </div>
          )}
        </>
      )}
      <details className="guide-more guide-rest">
        <summary>{order === "model" ? "Rules, files not checked, reading order" : "Reading order"}</summary>
        {order === "model" &&
          props.layers.map((layer) => (
            <LayerSummary key={layer.ref.number} layer={layer} showTitle={props.layers.length > 1} />
          ))}
        <fieldset className="radio-group guide-order" role="radiogroup" aria-labelledby={legend}>
          <legend id={legend}>Reading order</legend>
          {ORDERS.map((each) => (
            <label key={each.order} className="radio-opt">
              <input type="radio" name={legend} checked={order === each.order} onChange={() => onOrder(each.order)} />
              {each.label}
            </label>
          ))}
        </fieldset>
      </details>
      {footer}
    </section>
  );
}
