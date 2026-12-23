import {
  MODEL_LABEL,
  RAISED_LABEL,
  showBidi,
  type CiteView,
  type GuideStopView,
  type GuideView,
  type LayerView,
} from "@prg/core";
import { useId, type ReactNode } from "react";
import { samePart } from "./parts.js";
import { PathText } from "./path-text.js";
import { StopSection, type HunkSlots } from "./stop-section.js";

export type ReadingOrder = "rules" | "model";

const ORDERS: readonly { order: ReadingOrder; label: string }[] = [
  { order: "rules", label: "Order from the rules" },
  { order: "model", label: "Order from the model" },
];

const byModel = (text: string) => `${MODEL_LABEL}: ${text}`;

const NOT_OPEN: Readonly<Record<Exclude<GuideView["state"], "open">, string>> = {
  unreadable: "The stored guide cannot be read. Import it again.",
  outdated: "This guide is outdated: the pull request has other commits now. Export again.",
  closed: "A guide is stored. It opens after you mark or skip one hunk, or answer or skip one question, of this unit.",
};

interface GuideProps extends HunkSlots {
  readonly layers: readonly LayerView[];
  readonly order: ReadingOrder;
  readonly openStops: ReadonlySet<string>;
  readonly onOrder: (order: ReadingOrder) => void;
  readonly onToggle: (stopId: string) => void;
}

function Cite({ cite: { pr, path, side, line, text } }: { cite: CiteView }) {
  return (
    <>
      <p className="place">
        #{pr} <PathText path={path} />, {side} line {line}
      </p>
      <code className="cited">{showBidi(text)}</code>
    </>
  );
}

export function guideHunks({ hunks }: GuideStopView, layers: readonly LayerView[]) {
  const present = layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
  return hunks.flatMap((part) => present.filter((hunk) => samePart(hunk.part, part)));
}

function OpenGuide({
  guide: { raised, context, question, stops },
  layers,
  order,
  openStops,
  onOrder,
  onToggle,
  ...slots
}: GuideProps & { guide: Extract<GuideView, { state: "open" }> }) {
  const legend = useId();
  const unitHunks = layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));

  return (
    <>
      {raised && (
        <>
          <p className="model">{byModel(`${raised.depth}, ${RAISED_LABEL}: ${showBidi(raised.reason)}`)}</p>
          <Cite cite={raised.cite} />
        </>
      )}
      <ul className="context">
        {context.map(({ text, cite }, index) => (
          <li key={index}>
            <p className="model">{byModel(showBidi(text))}</p>
            {cite ? <Cite cite={cite} /> : <p className="place">No line cited</p>}
          </li>
        ))}
      </ul>
      <p className="model">{byModel(showBidi(question))}</p>
      <fieldset className="radio-group" role="radiogroup" aria-labelledby={legend}>
        <legend id={legend}>Reading order</legend>
        {ORDERS.map((each) => (
          <label key={each.order} className="radio-opt">
            <input type="radio" name={legend} checked={order === each.order} onChange={() => onOrder(each.order)} />
            {each.label}
          </label>
        ))}
      </fieldset>
      {order === "model" &&
        stops.map((stop) => {
          const shown = { id: stop.id, title: byModel(stop.title), hunks: guideHunks(stop, layers) };
          const prs = layers.map((layer) => layer.ref.number).filter((pr) => stop.hunks.some((part) => part.pr === pr));
          return (
            <div key={stop.id} className="guide-stop">
              <p className="model">{byModel(showBidi(stop.reason))}</p>
              <Cite cite={stop.cite} />
              <p className="meta">Hunks from {prs.map((pr) => `#${pr}`).join(", ")}</p>
              <StopSection
                stop={shown}
                unitHunks={unitHunks}
                open={openStops.has(stop.id)}
                onToggle={() => onToggle(stop.id)}
                {...slots}
              />
            </div>
          );
        })}
    </>
  );
}

export function GuideSection({
  guide,
  footer,
  ...props
}: GuideProps & { guide: GuideView; footer?: ReactNode | undefined }) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="guide">
      <div className="guide-head">
        <h2 id={heading}>Guide</h2>
        {guide.state === "open" && <span className="model-label">{MODEL_LABEL}</span>}
      </div>
      {guide.state === "open" ? <OpenGuide guide={guide} {...props} /> : <p>{NOT_OPEN[guide.state]}</p>}
      {footer}
    </section>
  );
}
