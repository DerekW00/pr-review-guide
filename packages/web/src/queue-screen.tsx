import { showBidi, type Depth, type QueueUnit, type QueueView } from "@prg/core";
import { useEffect, useId, useRef, type MouseEvent } from "react";
import { unitHash } from "./location.js";
import { PrLinkList } from "./pr-link-list.js";

const DEPTH_LEVELS: Readonly<Record<Depth, number>> = {
  Skim: 1,
  Standard: 2,
  Deep: 3,
  Critical: 4,
};

const BAR_INDEXES: readonly number[] = [1, 2, 3, 4];

function unitCount(count: number): string {
  return `${count} ${count === 1 ? "unit" : "units"}`;
}

function DepthTag({ depth, overridden }: { readonly depth: Depth; readonly overridden: boolean }) {
  const level = DEPTH_LEVELS[depth];
  return (
    <span className="depth-tag">
      <span className="depth-bars" aria-hidden="true">
        {BAR_INDEXES.map((index) => (
          <i key={index} className={index <= level ? "on" : undefined} />
        ))}
      </span>
      <span>
        {depth}
        {overridden && " (changed by you)"}
      </span>
    </span>
  );
}

type OnHide = (unit: QueueUnit, hidden: boolean) => void;

function HideButton({ unit, onHide }: { readonly unit: QueueUnit; readonly onHide: OnHide }) {
  return (
    <button
      type="button"
      className="btn btn-sm btn-quiet"
      aria-label={`Hide ${showBidi(unit.id)}`}
      onClick={(event) => {
        if (event.detail < 2) onHide(unit, true);
      }}
    >
      Hide
    </button>
  );
}

function JustHidden({ unit, onHide }: { readonly unit: QueueUnit; readonly onHide: OnHide }) {
  const undoRef = useRef<HTMLButtonElement>(null);
  useEffect(() => undoRef.current?.focus({ preventScroll: true }), [unit.id]);
  return (
    <p className="queue-just-hidden">
      <span>
        Hidden: <span className="queue-item-id">{showBidi(unit.id)}</span>
      </span>
      <button ref={undoRef} type="button" className="btn btn-sm"
        onClick={(event) => {
          if (event.detail < 2) onHide(unit, false);
        }}
      >
        Undo
      </button>
    </p>
  );
}

function HiddenUnits({ units, onHide }: { readonly units: readonly QueueUnit[]; readonly onHide: OnHide }) {
  return (
    <details className="queue-hidden">
      <summary>Hidden by you · {unitCount(units.length)}</summary>
      <ul className="queue-list">
        {units.map((unit) => (
          <li key={unit.id} className="queue-hidden-row">
            <div className="queue-item-left">
              <a className="queue-item-link" href={unitHash(unit.id)}>
                {showBidi(unit.prs[0]?.title || unit.id)}
              </a>
              <div className="queue-item-meta">
                <DepthTag depth={unit.depth} overridden={unit.overridden} />
                <span className="queue-item-id">{showBidi(unit.id)}</span>
                {unit.prs.length > 1 && <span className="queue-stack-note">stack of {unit.prs.length}</span>}
                {unit.prs[0] && <PrLinkList number={unit.prs[0].ref.number} links={unit.links} />}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              aria-label={`Show ${showBidi(unit.id)} again`}
              onClick={(event) => {
                if (event.detail < 2) onHide(unit, false);
              }}
            >
              Show again
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function UnitEntry({ item, onHide }: { readonly item: QueueUnit; readonly onHide: OnHide | undefined }) {
  const { id, depth, timeBand, prs, overridden } = item;
  const [first, ...rest] = prs;
  const linkRef = useRef<HTMLAnchorElement>(null);
  const title = first?.title ?? "";

  function onRowClick(event: MouseEvent<HTMLLIElement>) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest("a, button")) return;
    if ((window.getSelection()?.toString() ?? "").length > 0) return;
    linkRef.current?.click();
  }

  function onLinkClick(event: MouseEvent<HTMLAnchorElement>) {
    if ((window.getSelection()?.toString() ?? "").length > 0) event.preventDefault();
  }

  return (
    <li className="queue-row" onClick={onRowClick}>
      <div className="queue-row-inner">
        <div className="queue-item-left">
          <p className="queue-item-title">
            <a
              ref={linkRef}
              className="queue-item-link"
              href={unitHash(id)}
              draggable={false}
              onClick={onLinkClick}
            >
              {showBidi(title || id)}
            </a>
          </p>
          {rest.length > 0 && (
            <div className="queue-stack-titles">
              {rest.map((pr) => (
                <p key={pr.ref.number} className="queue-stack-item">
                  <span className="mono">#{pr.ref.number}</span> {showBidi(pr.title)}
                </p>
              ))}
            </div>
          )}
          <div className="queue-item-meta">
            <DepthTag depth={depth} overridden={overridden} />
            <span className="queue-item-id">{showBidi(id)}</span>
            {prs.length > 1 && <span className="queue-stack-note">stack of {prs.length}</span>}
            {first && <PrLinkList number={first.ref.number} links={item.links} />}
          </div>
        </div>
        <div className="queue-item-right">
          <span className="queue-time nums">
            {timeBand.lowMinutes} to {timeBand.highMinutes} min
          </span>
          {onHide && <HideButton unit={item} onHide={onHide} />}
        </div>
      </div>
    </li>
  );
}

interface QueueScreenProps {
  readonly view: QueueView;
  readonly refreshing?: boolean;
  readonly error?: string | null;
  readonly onRefresh?: () => void;
  readonly onDismissError?: () => void;
  readonly lastHidden?: QueueUnit | null;
  readonly onHide?: OnHide;
}

export function QueueScreen({
  view: { items, hidden, closedUnits, unread, searchIncomplete },
  refreshing = false,
  error = null,
  onRefresh,
  onDismissError,
  lastHidden = null,
  onHide,
}: QueueScreenProps) {
  const hasNotices = error !== null || unread > 0 || searchIncomplete;

  return (
    <div className="queue-wrap">
      <header className="queue-head">
        <div className="queue-head-main">
          <h1>Queue</h1>
          <div className="queue-sub-row">
            <p className="queue-sub">
              <span>Deepest first, then oldest</span>
              <span className="nums">{unitCount(closedUnits)} ended</span>
            </p>
            {onRefresh && (
              <button
                type="button"
                className="btn btn-sm"
                aria-disabled={refreshing || undefined}
                onClick={() => {
                  if (!refreshing) onRefresh();
                }}
              >
                {refreshing ? "Refreshing…" : "Refresh"}
              </button>
            )}
          </div>
          {lastHidden && onHide && <JustHidden unit={lastHidden} onHide={onHide} />}
        </div>
      </header>

      {hasNotices && (
        <div className="queue-notices">
          {error !== null && (
            <div className="error-box">
              <p role="alert" className="error-text">
                {error}
              </p>
              <div className="error-actions">
                {onRefresh && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-disabled={refreshing || undefined}
                    onClick={() => {
                      if (!refreshing) onRefresh();
                    }}
                  >
                    Try again
                  </button>
                )}
                {onDismissError && (
                  <button type="button" className="btn btn-sm btn-ghost" onClick={onDismissError}>
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          )}
          {unread > 0 && <p className="queue-notice">Could not read: {unread}</p>}
          {searchIncomplete && (
            <p className="queue-notice">Search incomplete: GitHub returned only part of the list</p>
          )}
        </div>
      )}

      {items.length === 0 ? (
        !searchIncomplete && unread === 0 && (
          <p className="queue-empty">{hidden.length > 0 ? "You hid every open unit." : "No open units."}</p>
        )
      ) : (
        <ol className="queue-list" aria-label="Open units">
          {items.map((item) => (
            <UnitEntry key={item.id} item={item} onHide={onHide} />
          ))}
        </ol>
      )}
      {hidden.length > 0 && onHide && <HiddenUnits units={hidden} onHide={onHide} />}
    </div>
  );
}
