import { showBidi, type CiteView } from "@prg/core";
import { citeFileName, formatCitePlace, formatCiteLines } from "./live-format.js";
import "./live.css";

export type CiteTarget = (cite: CiteView) => (() => void) | null;

export function CiteChip({
  cite,
  onShowLine,
}: {
  readonly cite: CiteView;
  readonly onShowLine: CiteTarget | undefined;
}) {
  const label = showBidi(`${citeFileName(cite.path)}:${formatCiteLines(cite)}`);
  const place = formatCitePlace(cite);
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
