import {
  isOpen,
  showBidi,
  type CardAction,
  type HunkView,
  type PartKey,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import type { Api } from "./api.js";
import { CardLinks } from "./card-links.js";
import { CloseForm } from "./close-form.js";
import { DraftsProvider } from "./drafts.js";
import { GuideSection, guideHunks, type ReadingOrder } from "./guide-section.js";
import { HunkCards } from "./hunk-cards.js";
import { LayerSection, stopKey } from "./layer-section.js";
import { unitHash } from "./location.js";
import { OverrideForm } from "./override-form.js";
import { byFile, hunkId } from "./parts.js";
import type { HunkSlots } from "./stop-section.js";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function firstStop({ layers }: UnitView) {
  const layer = layers.find((each) => each.stops.length > 0);
  const stop = layer?.stops[0];
  return layer && stop ? { pr: layer.ref.number, stopId: stop.id } : null;
}

interface Place {
  readonly hunk: HunkView;
  readonly shown: boolean;
  readonly toggle: () => void;
}

function flipped(keys: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(keys);
  if (!next.delete(key)) next.add(key);
  return next;
}

function nextOpen(places: readonly Place[], last: string | null): Place | undefined {
  const after = places.findIndex(({ hunk }) => hunkId(hunk.part) === last) + 1;
  return [...places.slice(after), ...places.slice(0, after)].find(({ hunk }) => isOpen(hunk.status));
}

export function UnitScreen({ id, api }: { id: string; api: Api }) {
  const [view, setView] = useState<UnitView | null>(null);
  const [openStops, setOpenStops] = useState<ReadonlySet<string>>(new Set<string>());
  const [openGuideStops, setOpenGuideStops] = useState<ReadonlySet<string>>(new Set<string>());
  const lastHunk = useRef<string | null>(null);
  const [running, setRunning] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [recordPage, setRecordPage] = useState<string | null>(null);
  const [order, setOrder] = useState<ReadingOrder>("rules");

  async function call(work: () => Promise<void>): Promise<boolean> {
    setRunning((count) => count + 1);
    try {
      await work();
      return true;
    } catch (error) {
      setFailure(messageOf(error));
      return false;
    } finally {
      setRunning((count) => count - 1);
    }
  }

  function change(request: () => Promise<UnitView>): Promise<boolean> {
    setFailure(null);
    setRecordPage(null);
    return call(async () => show(await request()));
  }

  function show(next: UnitView) {
    setView(next);
    if (next.guide?.state === "open") return;
    setOrder("rules");
    setOpenGuideStops(new Set<string>());
  }

  const act = (action: UnitAction) => change(() => api.act(id, action));
  const onCard = (action: CardAction) => change(() => api.cardAct(id, action));

  useEffect(() => {
    let shown = true;
    async function load() {
      const loaded = await api.unit(id);
      if (!shown) return;
      const first = firstStop(loaded);
      setView(loaded);
      setOpenStops(new Set(first ? [stopKey(first.pr, first.stopId)] : []));
      const opened = await api.act(id, { action: "opened" });
      if (!shown) return;
      show(opened);
      if (!first) return;
      const seen = await api.act(id, { action: "shown", ...first });
      if (shown) show(seen);
    }
    void call(load);
    return () => {
      shown = false;
    };
  }, [api, id]);

  function toggle(pr: number, stopId: string) {
    const key = stopKey(pr, stopId);
    setOpenStops(flipped(openStops, key));
    if (!openStops.has(key)) void act({ action: "shown", pr, stopId });
  }

  function toggleGuide(stopId: string) {
    setOpenGuideStops(flipped(openGuideStops, stopId));
    if (!openGuideStops.has(stopId)) void act({ action: "guide_shown", stopId });
  }

  function placesOf({ guide, layers }: UnitView): Place[] {
    if (order === "model" && guide?.state === "open") {
      return guide.stops.flatMap((stop) =>
        byFile(guideHunks(stop, layers))
          .flat()
          .map((hunk) => ({ hunk, shown: openGuideStops.has(stop.id), toggle: () => toggleGuide(stop.id) })),
      );
    }
    return layers.flatMap(({ ref, stops }) =>
      stops.flatMap((stop) =>
        byFile(stop.hunks)
          .flat()
          .map((hunk) => ({
            hunk,
            shown: openStops.has(stopKey(ref.number, stop.id)),
            toggle: () => toggle(ref.number, stop.id),
          })),
      ),
    );
  }

  function reached(part: PartKey | undefined) {
    if (part) lastHunk.current = hunkId(part);
  }

  function jump(event: MouseEvent, places: readonly Place[]) {
    event.preventDefault();
    const next = nextOpen(places, lastHunk.current);
    if (!next) return;
    if (!next.shown) flushSync(next.toggle);
    reached(next.hunk.part);
    const target = document.getElementById(hunkId(next.hunk.part));
    target?.focus({ preventScroll: true });
    target?.scrollIntoView();
  }

  const busy = running > 0;
  const cardCommit = view?.layers.find((layer) => layer.ref.number === view.cards?.open?.part.pr)?.commit ?? "";
  const slots: HunkSlots = {
    busy,
    onMark(part, mark) {
      reached(part);
      void act({ action: "mark", part, mark });
    },
    onMarkFile(parts, mark) {
      reached(parts.at(-1));
      void act({ action: "mark_parts", parts: [...parts], mark });
    },
    afterHunk: (hunk) =>
      view?.cards && <HunkCards cards={view.cards} hunk={hunk} commit={cardCommit} busy={busy} onCard={onCard} />,
  };
  const modelOrder = order === "model" && view?.guide?.state === "open";
  const places = view ? placesOf(view) : [];

  return (
    <DraftsProvider>
      <a href="#">Queue</a>
      <h1>{view?.id ?? id}</h1>
      <div className="bar">
        {view && (
          <p className="progress">
            {view.openHunks} of {places.length} {places.length === 1 ? "hunk" : "hunks"} open
            {places.some(({ hunk }) => isOpen(hunk.status)) && (
              <a href={unitHash(view.id)} onClick={(event) => jump(event, places)}>
                Next open hunk
              </a>
            )}
          </p>
        )}
        {failure !== null && (
          <p role="alert" className="failure">
            {failure}
          </p>
        )}
      </div>
      {view === null ? (
        failure === null && <p>Loading…</p>
      ) : (
        <>
          <p className="meta">
            {view.depth}
            {view.override && " (changed by you)"} · {view.timeBand.lowMinutes} to {view.timeBand.highMinutes} min
          </p>
          {view.override && (
            <p>
              Rules say {view.ruleDepth}. {showBidi(view.override.reason)}
            </p>
          )}
          {view.guide && (
            <GuideSection
              guide={view.guide}
              layers={view.layers}
              order={order}
              openStops={openGuideStops}
              onOrder={setOrder}
              onToggle={toggleGuide}
              {...slots}
            />
          )}
          {view.layers.map((layer) => (
            <LayerSection
              key={layer.ref.number}
              layer={modelOrder ? { ...layer, stops: [] } : layer}
              openStops={openStops}
              onToggle={toggle}
              {...slots}
            />
          ))}
          {view.cards && <CardLinks links={view.cards.links} busy={busy} onCard={onCard} />}
          <OverrideForm busy={busy} onOverride={(depth, reason) => act({ action: "override", depth, reason })} />
          <CloseForm
            busy={busy}
            openHunks={view.openHunks}
            layers={view.layers}
            endState={view.endState}
            onClose={(endState) => act({ action: "close", endState })}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setFailure(null);
              void call(async () => setRecordPage(await api.recordPage(id)));
            }}
          >
            Show the record page
          </button>
          {recordPage !== null && <pre className="record">{recordPage}</pre>}
        </>
      )}
    </DraftsProvider>
  );
}
