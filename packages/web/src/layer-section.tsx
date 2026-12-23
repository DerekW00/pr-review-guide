import { showBidi, type AreaHit, type LayerView } from "@prg/core";
import type { ReactNode } from "react";
import { PathText } from "./path-text.js";
import { StopSection, type HunkSlots } from "./stop-section.js";
import { ThreadList } from "./thread-list.js";

function citation({ path, side, line }: AreaHit): string {
  const at = side === "file" ? "whole file" : `${side} line ${line}`;
  return `${path}, ${at}`;
}

export function Reasons({ hits }: { hits: readonly AreaHit[] }) {
  const cited = new Map<string, Set<string>>();
  for (const hit of hits) {
    const reason = `${hit.area}, ${hit.label}: ${hit.reason}`;
    cited.set(reason, (cited.get(reason) ?? new Set<string>()).add(citation(hit)));
  }
  return [...cited].map(([reason, set]) => {
    const places = [...set];
    if (places.length === 1) return <li key={reason}>{showBidi(`${reason} (${places[0]})`)}</li>;
    return (
      <li key={reason}>
        <details className="reason-details">
          <summary>{showBidi(`${reason} (${places.length} places)`)}</summary>
          <ul>
            {places.map((place) => (
              <li key={place}>
                <PathText path={place} />
              </li>
            ))}
          </ul>
        </details>
      </li>
    );
  });
}

export function stopKey(pr: number, stopId: string): string {
  return JSON.stringify([pr, stopId]);
}

export function LayerSummary({
  layer,
  showTitle = true,
  afterReasons,
}: {
  layer: LayerView;
  showTitle?: boolean;
  afterReasons?: ReactNode | undefined;
}) {
  const { ref, title, commit, hits, logicLines, sizeDecides, notChecked } = layer;
  const hasReasons = hits.length > 0 || sizeDecides;
  const hasNotChecked = notChecked.length > 0;
  const hasExtra = afterReasons !== undefined && afterReasons !== null;
  if (!showTitle && !hasReasons && !hasNotChecked && !hasExtra) return null;

  return (
    <div className="layer-summary">
      {showTitle && (
        <div className="layer-head">
          <h2>{showBidi(title)}</h2>
          <p className="meta mono">
            #{ref.number} · commit {commit.slice(0, 7)}
          </p>
        </div>
      )}
      {(hasReasons || hasNotChecked || hasExtra) && (
        <div className="reasons-block">
          {hasReasons && (
            <ul className="reasons">
              <Reasons hits={hits} />
              {sizeDecides && <li>Size: {logicLines} changed lines outside tests and generated files</li>}
            </ul>
          )}
          {hasNotChecked && (
            <div className="not-checked">
              <span className="not-checked-label">Not checked</span>
              <ul aria-label="Not checked">
                {notChecked.map((entry) => (
                  <li key={entry}>
                    <PathText path={entry} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {afterReasons}
        </div>
      )}
    </div>
  );
}

interface LayerProps extends HunkSlots {
  readonly layer: LayerView;
  readonly openStops: ReadonlySet<string>;
  readonly onToggle: (pr: number, stopId: string) => void;
  readonly showSummary?: boolean;
  readonly showTitle?: boolean;
  readonly showStops?: boolean;
  readonly showOtherThreads?: boolean;
  readonly afterReasons?: ReactNode | undefined;
}

export function LayerSection({
  layer,
  openStops,
  onToggle,
  showSummary = true,
  showTitle = true,
  showStops = true,
  showOtherThreads = true,
  afterReasons,
  ...slots
}: LayerProps) {
  const { ref, stops, otherThreads } = layer;
  const unitHunks = stops.flatMap((stop) => stop.hunks);
  return (
    <section className="layer">
      {showSummary && <LayerSummary layer={layer} showTitle={showTitle} afterReasons={afterReasons} />}
      {showStops &&
        stops.map((stop) => (
          <StopSection
            key={stop.id}
            stop={stop}
            unitHunks={unitHunks}
            open={openStops.has(stopKey(ref.number, stop.id))}
            onToggle={() => onToggle(ref.number, stop.id)}
            {...slots}
          />
        ))}
      {showOtherThreads && otherThreads.length > 0 && (
        <div className="other-threads">
          <h3>Threads outside the shown hunks</h3>
          <ThreadList threads={otherThreads} />
        </div>
      )}
    </section>
  );
}
