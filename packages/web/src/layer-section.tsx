import { showBidi, type AreaHit, type LayerView } from "@prg/core";
import { StopSection, type HunkSlots } from "./stop-section.js";
import { ThreadList } from "./thread-list.js";

function citation({ path, side, line }: AreaHit): string {
  const at = side === "file" ? "whole file" : `${side} line ${line}`;
  return `${path}, ${at}`;
}

function Reasons({ hits }: { hits: readonly AreaHit[] }) {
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
        <details>
          <summary>{showBidi(`${reason} (${places.length} places)`)}</summary>
          <ul>
            {places.map((place) => (
              <li key={place}>{showBidi(place)}</li>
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

interface LayerProps extends HunkSlots {
  readonly layer: LayerView;
  readonly openStops: ReadonlySet<string>;
  readonly onToggle: (pr: number, stopId: string) => void;
}

export function LayerSection({ layer, openStops, onToggle, ...slots }: LayerProps) {
  const { ref, title, commit, hits, logicLines, sizeDecides, notChecked, stops, otherThreads } = layer;
  const unitHunks = stops.flatMap((stop) => stop.hunks);
  return (
    <section className="layer">
      <h2>{showBidi(title)}</h2>
      <p className="meta">
        #{ref.number} · commit {commit.slice(0, 7)}
      </p>
      <ul className="reasons">
        <Reasons hits={hits} />
        {sizeDecides && <li>Size: {logicLines} changed lines outside tests and generated files</li>}
      </ul>
      {notChecked.length > 0 && (
        <div className="not-checked">
          <p>Not checked</p>
          <ul aria-label="Not checked">
            {notChecked.map((entry) => (
              <li key={entry}>{showBidi(entry)}</li>
            ))}
          </ul>
        </div>
      )}
      {stops.map((stop) => (
        <StopSection
          key={stop.id}
          stop={stop}
          unitHunks={unitHunks}
          open={openStops.has(stopKey(ref.number, stop.id))}
          onToggle={() => onToggle(ref.number, stop.id)}
          {...slots}
        />
      ))}
      {otherThreads.length > 0 && (
        <>
          <h3>Threads outside the shown hunks</h3>
          <ThreadList threads={otherThreads} />
        </>
      )}
    </section>
  );
}
