import { showBidi, type CardsView, type UnitView } from "@prg/core";
import { useEffect, useRef, type KeyboardEvent, type MouseEvent } from "react";
import type { ReadingOrder } from "./guide-section.js";
import { hasRealRect } from "./hunk-geometry.js";
import { unitHash } from "./location.js";
import {
  formatProgressCounts,
  shortDir,
  shortRangeLabel,
  splitPath,
  STATUS_SIGNS,
  type UnitCounts,
} from "./marks.js";
import { hunkId, sameFile, samePart } from "./parts.js";
import type { Place } from "./use-unit-screen.js";

interface UnitRailProps {
  readonly railId: string;
  readonly view: UnitView;
  readonly order: ReadingOrder;
  readonly counts: UnitCounts;
  readonly places: readonly Place[];
  readonly activeHunk: string | null;
  readonly isDrawerMode: boolean;
  readonly isNarrow: boolean;
  readonly drawerOpen: boolean;
  readonly onCloseDrawer: () => void;
  readonly onSelectPlace: (place: Place) => void;
  readonly onJumpNextOpen: (event: MouseEvent) => void;
  readonly onJumpToDepth: (event: MouseEvent) => void;
  readonly onJumpToEnd: (event: MouseEvent) => void;
  readonly onJumpToRecord: (event: MouseEvent) => void;
}

interface RailFileGroup {
  readonly key: string;
  readonly pr: number;
  readonly path: string;
  readonly dir: string;
  readonly name: string;
  readonly places: Place[];
}

interface RailStopGroup {
  readonly key: string;
  readonly pr: number;
  readonly title: string;
  readonly files: RailFileGroup[];
}

interface RailPrGroup {
  readonly key: string;
  readonly pr: number;
  readonly title: string;
  readonly stops: RailStopGroup[];
}

function groupPlaces(places: readonly Place[]): RailStopGroup[] {
  const stops: RailStopGroup[] = [];
  for (const place of places) {
    let stopGroup = stops.find((group) => group.key === place.stopKey);
    if (!stopGroup) {
      stopGroup = { key: place.stopKey, pr: place.pr, title: place.stopTitle, files: [] };
      stops.push(stopGroup);
    }
    let fileGroup = stopGroup.files.find((file) =>
      sameFile({ pr: file.pr, path: file.path, contentHash: place.hunk.part.contentHash, occurrence: 0 }, place.hunk.part),
    );
    if (!fileGroup) {
      const { dir, name } = splitPath(place.hunk.part.path);
      fileGroup = {
        key: `${place.pr}:${place.hunk.part.path}`,
        pr: place.pr,
        path: place.hunk.part.path,
        dir,
        name,
        places: [],
      };
      stopGroup.files.push(fileGroup);
    }
    fileGroup.places.push(place);
  }
  return stops;
}

function groupByPr(stops: readonly RailStopGroup[], titles: ReadonlyMap<number, string>): RailPrGroup[] {
  const prs: RailPrGroup[] = [];
  for (const stop of stops) {
    let prGroup = prs.find((group) => group.pr === stop.pr);
    if (!prGroup) {
      prGroup = { key: `pr:${stop.pr}`, pr: stop.pr, title: titles.get(stop.pr) ?? "", stops: [] };
      prs.push(prGroup);
    }
    prGroup.stops.push(stop);
  }
  return prs;
}

function cuesOf(place: Place, cards: CardsView | undefined): string[] {
  const cues: string[] = [];
  if (cards?.area && samePart(cards.area.part, place.hunk.part)) cues.push("question");
  if (cards?.open && samePart(cards.open.part, place.hunk.part)) cues.push("card");
  if (place.hunk.threads.length > 0) cues.push("thread");
  return cues;
}

interface StopTreeProps {
  readonly stop: RailStopGroup;
  readonly activeHunk: string | null;
  readonly cards: CardsView | undefined;
  readonly prTitles: ReadonlyMap<number, string> | null;
  readonly onSelectPlace: (place: Place) => void;
}

function StopTree({ stop, activeHunk, cards, prTitles, onSelectPlace }: StopTreeProps) {
  return (
    <div className="outline-stop">
      <div className="outline-stop-title">{showBidi(stop.title)}</div>
      {stop.files.map((file, fileIndex) => {
        const prev = fileIndex > 0 ? stop.files[fileIndex - 1] : undefined;
        const showPr = prTitles !== null && (prev === undefined || prev.pr !== file.pr);
        const prTitle = prTitles?.get(file.pr) ?? "";
        const showDir = file.dir !== "" && (showPr || file.dir !== prev?.dir);
        const safeDir = showBidi(file.dir);
        const safePath = showBidi(file.path);
        const safePrLabel = showBidi(`#${file.pr} ${prTitle}`);
        return (
          <div key={file.key} className="outline-file">
            {showPr && (
              <div className="outline-pr outline-pr-in-stop" title={safePrLabel}>
                <span className="mono">#{file.pr}</span> {showBidi(prTitle)}
              </div>
            )}
            {showDir && (
              <div className="outline-dir" title={safeDir} aria-label={safeDir}>
                {shortDir(safeDir)}
              </div>
            )}
            <div className="outline-file-name" title={safePath}>
              {showBidi(file.name)}
            </div>
            {file.places.map((place) => {
              const id = hunkId(place.hunk.part);
              const active = activeHunk === id;
              const cues = cuesOf(place, cards);
              return (
                <button
                  key={id}
                  type="button"
                  className={active ? "outline-hunk-btn is-active" : "outline-hunk-btn"}
                  aria-current={active ? "location" : undefined}
                  onClick={() => onSelectPlace(place)}
                >
                  <span className="hunk-glyph" data-status={place.hunk.status} aria-hidden="true">
                    {STATUS_SIGNS[place.hunk.status]}
                  </span>
                  <span className="outline-hunk-label mono">
                    {shortRangeLabel(place.hunk.oldRange, place.hunk.newRange)}
                  </span>
                  {cues.length > 0 && <span className="outline-hunk-cue">{cues.join(", ")}</span>}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export function UnitRail({
  railId,
  view,
  order,
  counts,
  places,
  activeHunk,
  isDrawerMode,
  isNarrow,
  drawerOpen,
  onCloseDrawer,
  onSelectPlace,
  onJumpNextOpen,
  onJumpToDepth,
  onJumpToEnd,
  onJumpToRecord,
}: UnitRailProps) {
  const treeRef = useRef<HTMLElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (drawerOpen) closeRef.current?.focus();
  }, [drawerOpen]);

  function keepTabInside(event: KeyboardEvent) {
    if (!drawerOpen || event.key !== "Tab") return;
    const stops = [...(drawerRef.current?.querySelectorAll<HTMLElement>("button, a[href]") ?? [])];
    const first = stops[0];
    const last = stops.at(-1);
    const from = event.shiftKey ? first : last;
    const to = event.shiftKey ? last : first;
    if (document.activeElement !== from) return;
    event.preventDefault();
    to?.focus();
  }

  const marked = counts.total - counts.unmarked;
  const fillWidth = counts.total === 0 ? 0 : (marked / counts.total) * 100;
  const isStack = view.layers.length > 1;
  const modelOrder = order === "model" && view.guide?.state === "open";
  const prTitles = new Map(view.layers.map((layer) => [layer.ref.number, layer.title]));
  const stops = groupPlaces(places);
  const prGroups = isStack && !modelOrder ? groupByPr(stops, prTitles) : null;

  useEffect(() => {
    if (activeHunk === null) return;
    const list = treeRef.current;
    if (!list) return;
    const active = list.querySelector<HTMLElement>('[aria-current="location"]');
    if (!active) return;
    const listRect = list.getBoundingClientRect();
    const rowRect = active.getBoundingClientRect();
    if (!hasRealRect(listRect) || !hasRealRect(rowRect)) return;
    if (rowRect.top < listRect.top) {
      list.scrollTop = Math.max(0, list.scrollTop - (listRect.top - rowRect.top));
    } else if (rowRect.bottom > listRect.bottom) {
      list.scrollTop += rowRect.bottom - listRect.bottom;
    }
  }, [activeHunk, drawerOpen]);

  return (
    <>
      <div className={drawerOpen ? "drawer-backdrop is-open" : "drawer-backdrop"} onClick={onCloseDrawer} />
      <aside
        ref={drawerRef}
        id={railId}
        className={drawerOpen ? "rail is-open" : "rail"}
        aria-label="Unit outline"
        onKeyDown={keepTabInside}
      >
        {drawerOpen && (
          <div className="rail-drawer-head">
            <span className="rail-drawer-title">Outline</span>
            <button ref={closeRef} type="button" className="btn btn-sm btn-ghost" onClick={onCloseDrawer}>
              Close
            </button>
          </div>
        )}
        {!isNarrow && (
          <div className="rail-unit-meta">
            <p className="rail-count-text nums">{formatProgressCounts(counts)}</p>
            <div className="rail-track" aria-hidden="true">
              <div className="rail-track-fill" style={{ width: `${fillWidth}%` }} />
            </div>
            {!isDrawerMode && counts.unmarked > 0 && (
              <a href={unitHash(view.id)} className="btn btn-sm rail-next-open" onClick={onJumpNextOpen}>
                Next with no mark <kbd aria-hidden="true">n</kbd>
              </a>
            )}
          </div>
        )}

        <nav ref={treeRef} className="outline-tree" aria-label="Stops, files and hunks">
          {prGroups
            ? prGroups.map((prGroup) => {
                const safeLabel = showBidi(`#${prGroup.pr} ${prGroup.title}`);
                return (
                  <div key={prGroup.key} className="outline-pr-group">
                    <div className="outline-pr" title={safeLabel}>
                      <span className="mono">#{prGroup.pr}</span> {showBidi(prGroup.title)}
                    </div>
                    {prGroup.stops.map((stop) => (
                      <StopTree
                        key={stop.key}
                        stop={stop}
                        activeHunk={activeHunk}
                        cards={view.cards}
                        prTitles={null}
                        onSelectPlace={onSelectPlace}
                      />
                    ))}
                  </div>
                );
              })
            : stops.map((stop) => (
                <StopTree
                  key={stop.key}
                  stop={stop}
                  activeHunk={activeHunk}
                  cards={view.cards}
                  prTitles={isStack && modelOrder ? prTitles : null}
                  onSelectPlace={onSelectPlace}
                />
              ))}
        </nav>

        <div className="rail-footer">
          <div className="rail-jump-links">
            <a href={unitHash(view.id)} className="rail-jump-link" onClick={onJumpToDepth}>
              Change the depth
            </a>
            <a href={unitHash(view.id)} className="rail-jump-link" onClick={onJumpToEnd}>
              End this unit
            </a>
            <a href={unitHash(view.id)} className="rail-jump-link" onClick={onJumpToRecord}>
              Record page
            </a>
          </div>
        </div>
      </aside>
    </>
  );
}
