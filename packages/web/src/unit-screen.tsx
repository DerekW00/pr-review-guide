import { showBidi, type CardAction, type StopView, type UnitAction, type UnitView } from "@prg/core";
import { useEffect, useState } from "react";
import type { Api } from "./api.js";
import { CardLinks } from "./card-links.js";
import { CloseForm } from "./close-form.js";
import { GuideSection, type ReadingOrder } from "./guide-section.js";
import { LayerSection, stopKey } from "./layer-section.js";
import { OverrideForm } from "./override-form.js";
import { StopCards } from "./stop-cards.js";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function firstStop({ layers }: UnitView) {
  const layer = layers.find((each) => each.stops.length > 0);
  const stop = layer?.stops[0];
  return layer && stop ? { pr: layer.ref.number, stopId: stop.id } : null;
}

export function UnitScreen({ id, api }: { id: string; api: Api }) {
  const [view, setView] = useState<UnitView | null>(null);
  const [openStops, setOpenStops] = useState<ReadonlySet<string>>(new Set<string>());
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
    if (next.guide?.state !== "open") setOrder("rules");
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
    const next = new Set(openStops);
    const opening = !next.delete(key);
    if (opening) next.add(key);
    setOpenStops(next);
    if (opening) void act({ action: "shown", pr, stopId });
  }

  const busy = running > 0;
  const cardCommit = view?.layers.find((layer) => layer.ref.number === view.cards?.open?.part.pr)?.commit ?? "";
  const cardsAt = (stop: StopView) =>
    view?.cards && <StopCards cards={view.cards} stop={stop} commit={cardCommit} busy={busy} onCard={onCard} />;
  const modelOrder = order === "model" && view?.guide?.state === "open";

  return (
    <>
      <a href="#">Queue</a>
      <h1>{view?.id ?? id}</h1>
      {failure !== null && (
        <p role="alert" className="failure">
          {failure}
        </p>
      )}
      {view === null ? (
        failure === null && <p>Loading…</p>
      ) : (
        <>
          <p>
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
              busy={busy}
              onOrder={setOrder}
              cardsAt={cardsAt}
              onShown={(stopId) => void act({ action: "guide_shown", stopId })}
              onMark={(part, mark) => void act({ action: "mark", part, mark })}
            />
          )}
          {view.layers.map((layer) => (
            <LayerSection
              key={layer.ref.number}
              layer={modelOrder ? { ...layer, stops: [] } : layer}
              openStops={openStops}
              busy={busy}
              onToggle={toggle}
              onMark={(part, mark) => void act({ action: "mark", part, mark })}
              cardsAt={cardsAt}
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
    </>
  );
}
