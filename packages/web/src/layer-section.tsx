import { showBidi, type AreaHit, type LayerView, type StopView } from "@prg/core";
import type { ReactNode } from "react";
import { StopSection, type Mark } from "./stop-section.js";
import { ThreadList } from "./thread-list.js";

function citation({ path, side, line }: AreaHit): string {
  const at = side === "file" ? "whole file" : `${side} line ${line}`;
  return `${path}, ${at}`;
}

function reasonLines(hits: readonly AreaHit[]): string[] {
  const cited = new Map<string, Set<string>>();
  for (const hit of hits) {
    const reason = `${hit.area}, ${hit.label}: ${hit.reason}`;
    cited.set(reason, (cited.get(reason) ?? new Set<string>()).add(citation(hit)));
  }
  return [...cited].map(([reason, places]) => `${reason} (${[...places].join("; ")})`);
}

export function stopKey(pr: number, stopId: string): string {
  return JSON.stringify([pr, stopId]);
}

interface LayerProps {
  readonly layer: LayerView;
  readonly openStops: ReadonlySet<string>;
  readonly busy: boolean;
  readonly onToggle: (pr: number, stopId: string) => void;
  readonly onMark: (part: LayerView["stops"][number]["hunks"][number]["part"], mark: Mark) => void;
  readonly cardsAt?: (stop: StopView) => ReactNode;
}

export function LayerSection({ layer, openStops, busy, onToggle, onMark, cardsAt }: LayerProps) {
  const { ref, title, commit, hits, logicLines, sizeDecides, notChecked, stops, otherThreads } = layer;
  return (
    <section className="layer">
      <h2>{showBidi(title)}</h2>
      <p>
        #{ref.number} · commit {commit.slice(0, 7)}
      </p>
      <ul className="reasons">
        {reasonLines(hits).map((line) => (
          <li key={line}>{showBidi(line)}</li>
        ))}
        {sizeDecides && <li>Size: {logicLines} changed lines outside tests and generated files</li>}
      </ul>
      {notChecked.length > 0 && (
        <>
          <p>Not checked</p>
          <ul aria-label="Not checked">
            {notChecked.map((entry) => (
              <li key={entry}>{showBidi(entry)}</li>
            ))}
          </ul>
        </>
      )}
      {stops.map((stop) => (
        <StopSection
          key={stop.id}
          stop={stop}
          open={openStops.has(stopKey(ref.number, stop.id))}
          onToggle={() => onToggle(ref.number, stop.id)}
          busy={busy}
          onMark={onMark}
        >
          {cardsAt?.(stop)}
        </StopSection>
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
