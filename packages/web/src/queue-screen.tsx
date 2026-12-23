import { showBidi, WAYS_OUT, type Depth, type QueueItem, type QueueView } from "@prg/core";
import { useId, useRef, type MouseEvent } from "react";
import { unitHash } from "./location.js";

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

function UnitEntry({ item: { id, depth, timeBand, prs, fits, overridden } }: { readonly item: QueueItem }) {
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
    <li className={`queue-row${fits ? " is-fits" : " queue-row-muted"}`} onClick={onRowClick}>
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
          </div>
        </div>
        <div className="queue-item-right">
          <span className="queue-time nums">
            {timeBand.lowMinutes} to {timeBand.highMinutes} min
          </span>
          <span className={`queue-fit-state${fits ? " fits" : ""}`}>{fits ? "fits" : "does not fit"}</span>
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
}

export function QueueScreen({
  view: { dailyMinutes, items, closedUnits, unread, searchIncomplete },
  refreshing = false,
  error = null,
  onRefresh,
  onDismissError,
}: QueueScreenProps) {
  const fitsHeading = useId();
  const laterHeading = useId();
  const fitsItems = items.filter((item) => item.fits);
  const laterItems = items.filter((item) => !item.fits);
  const fitsLow = fitsItems.reduce((sum, item) => sum + item.timeBand.lowMinutes, 0);
  const fitsHigh = fitsItems.reduce((sum, item) => sum + item.timeBand.highMinutes, 0);
  const highWidth = dailyMinutes > 0 ? Math.min(100, (fitsHigh / dailyMinutes) * 100) : 0;
  const lowWidth = dailyMinutes > 0 ? Math.min(100, (fitsLow / dailyMinutes) * 100) : 0;
  const hasNotices = error !== null || unread > 0 || searchIncomplete;

  return (
    <div className="queue-wrap">
      <header className="queue-head">
        <div className="queue-head-main">
          <h1>Queue</h1>
          <div className="queue-sub-row">
            <p className="queue-sub">
              <span>Open units ordered deepest first.</span>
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
        </div>
        <div className="queue-head-right">
          <div className="budget-box">
            <div className="budget-label nums">
              Today’s budget: <strong>{dailyMinutes} minutes</strong>
            </div>
            <p className="budget-range nums">
              {fitsItems.length > 0 ? `${fitsLow} to ${fitsHigh} min of ${dailyMinutes} min` : `0 min of ${dailyMinutes} min`}
            </p>
            <div className="budget-bar" aria-hidden="true">
              <div className="budget-bar-fill" style={{ width: `${highWidth}%` }} />
              <div className="budget-bar-low" style={{ width: `${lowWidth}%` }} />
            </div>
          </div>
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
        !searchIncomplete && unread === 0 && <p className="queue-empty">No open units.</p>
      ) : (
        <>
          {fitsItems.length > 0 && (
            <section className="queue-section" aria-labelledby={fitsHeading}>
              <div className="queue-section-head">
                <h2 id={fitsHeading} className="queue-section-title">
                  Fits today · {unitCount(fitsItems.length)}
                </h2>
              </div>
              <ul className="queue-list">
                {fitsItems.map((item) => (
                  <UnitEntry key={item.id} item={item} />
                ))}
              </ul>
            </section>
          )}
          {laterItems.length > 0 && (
            <section className="queue-section" aria-labelledby={laterHeading}>
              <div className="queue-section-head">
                <h2 id={laterHeading} className="queue-section-title">
                  Does not fit today · {unitCount(laterItems.length)}
                </h2>
              </div>
              <p className="ways-out">Ways out: {WAYS_OUT.join(", ")}</p>
              <ul className="queue-list">
                {laterItems.map((item) => (
                  <UnitEntry key={item.id} item={item} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
