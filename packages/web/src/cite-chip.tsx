import { showBidi, type CiteView } from "@prg/core";
import { citeFileName } from "./live-format.js";
import "./live.css";

export type CiteTarget = (cite: CiteView) => (() => void) | null;

export function CiteChip({
  cite,
  onShowLine,
}: {
  readonly cite: CiteView;
  readonly onShowLine: CiteTarget | undefined;
}) {
  const label = showBidi(`${citeFileName(cite.path)}:${cite.line}`);
  const place = showBidi(`#${cite.pr} ${cite.path}, ${cite.side} line ${cite.line}`);
  const show = onShowLine?.(cite) ?? null;
  if (show) {
    return (
      <button
        type="button"
        className="live-cite-chip live-cite-chip-btn"
        title={place}
        onClick={(event) => {
          event.stopPropagation();
          show();
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <span className="live-cite-chip" title={place}>
      {label}
    </span>
  );
}
