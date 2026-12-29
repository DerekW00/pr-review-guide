import {
  githubPrUrl,
  minutesText,
  plainLine,
  queueReasonText,
  showBidi,
  type Depth,
  type PrSummary,
  type QueueUnit,
  type QueueView,
} from "@prg/core";
import { useEffect, useLayoutEffect, useRef, type FocusEvent, type MouseEvent } from "react";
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

interface HeldFocus {
  readonly element: Element;
  readonly unit: string | null;
  readonly inHidden: boolean;
}

function idsOf(units: readonly QueueUnit[]): readonly string[] {
  return units.map(({ id }) => id);
}

function nearestLeft(before: readonly string[], after: readonly string[], gone: string): string | undefined {
  const at = before.indexOf(gone);
  return (
    before.slice(at + 1).find((id) => after.includes(id)) ??
    before.slice(0, Math.max(at, 0)).findLast((id) => after.includes(id))
  );
}

function useKeptFocus({ items, hidden }: QueueView, lastHidden: QueueUnit | null) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const held = useRef<HeldFocus | null>(null);
  const before = useRef({ open: idsOf(items), hidden: idsOf(hidden), lastHidden });

  useLayoutEffect(() => {
    const was = before.current;
    const now = { open: idsOf(items), hidden: idsOf(hidden), lastHidden };
    before.current = now;
    const lost = held.current;
    const wrap = wrapRef.current;
    if (!lost || !wrap || lost.element.isConnected || document.activeElement !== document.body) return;
    if (lost.unit !== null && lost.unit === lastHidden?.id) return;

    const inRow = (id: string | undefined, control: string) =>
      [...wrap.querySelectorAll<HTMLElement>("[data-unit]")]
        .find((row) => row.dataset.unit === id)
        ?.querySelector<HTMLElement>(control);

    const next =
      lost.unit === null
        ? !lastHidden && inRow(was.lastHidden?.id, "button")
        : lost.inHidden
          ? (inRow(nearestLeft(was.hidden, now.hidden, lost.unit), "button") ?? inRow(lost.unit, "button"))
          : inRow(nearestLeft(was.open, now.open, lost.unit), ".queue-item-link");
    (next || (wrap.querySelector("ol") ?? wrap.querySelector("h1")))?.focus({ preventScroll: true });
  });

  return {
    ref: wrapRef,
    onFocus: ({ target }: FocusEvent) => {
      held.current = {
        element: target,
        unit: target.closest<HTMLElement>("[data-unit]")?.dataset.unit ?? null,
        inHidden: target.closest(".queue-hidden") !== null,
      };
    },
    onBlur: () => {
      held.current = null;
    },
  };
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
          <li key={unit.id} className="queue-hidden-row" data-unit={unit.id}>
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

function StackPrs({ prs }: { readonly prs: readonly PrSummary[] }) {
  const label = `Stack of ${prs.length} PRs, bottom first`;
  return (
    <div className="queue-stack" role="group" aria-label={label}>
      <p className="queue-stack-label" aria-hidden="true">
        {label}
      </p>
      {prs.map(({ ref, title }) => (
        <a
          key={ref.number}
          className="queue-stack-pr"
          href={githubPrUrl(ref)}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => {
            if (event.detail >= 2) event.preventDefault();
          }}
        >
          <span className="nums">#{ref.number}</span> {showBidi(title)}
        </a>
      ))}
    </div>
  );
}

function UnitEntry({
  item,
  place,
  onHide,
}: {
  readonly item: QueueUnit;
  readonly place: number;
  readonly onHide: OnHide | undefined;
}) {
  const { id, depth, minutes, prs, overridden } = item;
  const [first] = prs;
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
    <li className="queue-row" data-unit={id} onClick={onRowClick}>
      <div className="queue-row-inner">
        <span className="queue-place nums">{place}</span>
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
          <p className="queue-reason">{plainLine(queueReasonText(item))}</p>
          {prs.length > 1 && <StackPrs prs={prs} />}
          <div className="queue-item-meta">
            <DepthTag depth={depth} overridden={overridden} />
            <span className="queue-item-id">{showBidi(id)}</span>
            {first && <PrLinkList number={first.ref.number} links={item.links} />}
          </div>
        </div>
        <div className="queue-item-right">
          <span className="queue-time nums">{minutesText(minutes)}</span>
          {onHide && <HideButton unit={item} onHide={onHide} />}
        </div>
      </div>
    </li>
  );
}

function timesText(items: readonly QueueUnit[]): string {
  return items.some(({ minutes }) => minutes.units > 0)
    ? "Times are rough: from size and your own reading."
    : "Times are rough: a guess from size.";
}

interface QueueScreenProps {
  readonly view: QueueView;
  readonly refreshing?: boolean;
  readonly error?: string | null;
  readonly onRefresh?: () => void;
  readonly onDismissError?: () => void;
  readonly lastHidden?: QueueUnit | null;
  readonly onHide?: OnHide;
  readonly orderChanged?: boolean;
  readonly onShowOrder?: () => void;
}

export function QueueScreen({
  view,
  refreshing = false,
  error = null,
  onRefresh,
  onDismissError,
  lastHidden = null,
  onHide,
  orderChanged = false,
  onShowOrder,
}: QueueScreenProps) {
  const { items, hidden, closedUnits, unread, searchIncomplete, askedUnread, ticketNotices = [] } = view;
  const hasNotices = error !== null || unread > 0 || searchIncomplete || askedUnread || ticketNotices.length > 0;
  const keptFocus = useKeptFocus(view, lastHidden);

  return (
    <div className="queue-wrap" {...keptFocus}>
      <header className="queue-head">
        <div className="queue-head-main">
          <h1 tabIndex={-1}>Queue</h1>
          <div className="queue-sub-row">
            {closedUnits > 0 && (
              <p className="queue-sub">
                <span className="nums">{closedUnits} ended</span>
              </p>
            )}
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
          {askedUnread && <p className="queue-notice">Direct review requests not read</p>}
          {ticketNotices.map((notice) => (
            <p key={notice} className="queue-notice">
              {plainLine(notice)}
            </p>
          ))}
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
        <>
          <div className="queue-above">
            <p>{timesText(items)}</p>
            {orderChanged && onShowOrder && (
              <p className="queue-order">
                The order changed.
                <button type="button" className="btn btn-sm" onClick={onShowOrder}>
                  Show new order
                </button>
              </p>
            )}
          </div>
          <ol className="queue-list" aria-label="Open units" tabIndex={-1}>
            {items.map((item, index) => (
              <UnitEntry key={item.id} item={item} place={index + 1} onHide={onHide} />
            ))}
          </ol>
        </>
      )}
      {hidden.length > 0 && onHide && <HiddenUnits units={hidden} onHide={onHide} />}
    </div>
  );
}
