import {
  MODEL_LABEL,
  RAISED_LABEL,
  showBidi,
  type CiteView,
  type GuideStopView,
  type GuideView,
  type LayerView,
  type PartKey,
  type StopView,
} from "@prg/core";
import { useId, useState, type ReactNode } from "react";
import { StopSection, type Mark } from "./stop-section.js";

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

interface GuideProps {
  readonly layers: readonly LayerView[];
  readonly order: ReadingOrder;
  readonly busy: boolean;
  readonly onOrder: (order: ReadingOrder) => void;
  readonly onShown: (stopId: string) => void;
  readonly onMark: (part: PartKey, mark: Mark) => void;
  readonly cardsAt?: (stop: StopView) => ReactNode;
}

function Cite({ cite: { pr, path, side, line, text } }: { cite: CiteView }) {
  return (
    <>
      <p className="place">{showBidi(`#${pr} ${path}, ${side} line ${line}`)}</p>
      <code className="cited">{showBidi(text)}</code>
    </>
  );
}

function hunksOf({ hunks }: GuideStopView, layers: readonly LayerView[]) {
  const present = layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
  return hunks.flatMap((part) =>
    present.filter(
      (hunk) =>
        hunk.part.pr === part.pr &&
        hunk.part.path === part.path &&
        hunk.part.contentHash === part.contentHash &&
        hunk.part.occurrence === part.occurrence,
    ),
  );
}

function OpenGuide({
  guide: { raised, context, question, stops },
  layers,
  order,
  busy,
  onOrder,
  onShown,
  onMark,
  cardsAt,
}: GuideProps & { guide: Extract<GuideView, { state: "open" }> }) {
  const legend = useId();
  const [openStops, setOpenStops] = useState<ReadonlySet<string>>(new Set<string>());

  function toggle(stopId: string) {
    const next = new Set(openStops);
    const opening = !next.delete(stopId);
    if (opening) next.add(stopId);
    setOpenStops(next);
    if (opening) onShown(stopId);
  }

  return (
    <>
      {raised && (
        <>
          <p>{byModel(`${raised.depth}, ${RAISED_LABEL}: ${showBidi(raised.reason)}`)}</p>
          <Cite cite={raised.cite} />
        </>
      )}
      <ul>
        {context.map(({ text, cite }, index) => (
          <li key={index}>
            <p>{byModel(showBidi(text))}</p>
            {cite ? <Cite cite={cite} /> : <p className="place">No line cited</p>}
          </li>
        ))}
      </ul>
      <p>{byModel(showBidi(question))}</p>
      <fieldset role="radiogroup" aria-labelledby={legend}>
        <legend id={legend}>Reading order</legend>
        {ORDERS.map((each) => (
          <label key={each.order}>
            <input type="radio" name={legend} checked={order === each.order} onChange={() => onOrder(each.order)} />
            {each.label}
          </label>
        ))}
      </fieldset>
      {order === "model" &&
        stops.map((stop) => {
          const shown = { id: stop.id, title: byModel(stop.title), hunks: hunksOf(stop, layers) };
          const prs = layers.map((layer) => layer.ref.number).filter((pr) => stop.hunks.some((part) => part.pr === pr));
          return (
            <div key={stop.id} className="guide-stop">
              <p>{byModel(showBidi(stop.reason))}</p>
              <Cite cite={stop.cite} />
              <p>Hunks from {prs.map((pr) => `#${pr}`).join(", ")}</p>
              <StopSection
                stop={shown}
                open={openStops.has(stop.id)}
                onToggle={() => toggle(stop.id)}
                busy={busy}
                onMark={onMark}
              >
                {cardsAt?.(shown)}
              </StopSection>
            </div>
          );
        })}
    </>
  );
}

export function GuideSection({ guide, ...props }: GuideProps & { guide: GuideView }) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="guide">
      <h2 id={heading}>Guide</h2>
      {guide.state === "open" ? <OpenGuide guide={guide} {...props} /> : <p>{NOT_OPEN[guide.state]}</p>}
    </section>
  );
}
