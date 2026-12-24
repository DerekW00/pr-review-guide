import { plainLine, WAYS_OUT, type QueueItem, type QueueView } from "@prg/core";
import { SEARCH_INCOMPLETE } from "./messages.js";

function unitLines({ id, depth, timeBand, prs, fits, overridden }: QueueItem): string[] {
  const line = [
    depth.padEnd(8),
    `${timeBand.lowMinutes} to ${timeBand.highMinutes} min`.padEnd(14),
    (fits ? "fits" : "does not fit").padEnd(12),
    id,
    ...(overridden ? ["changed by you"] : []),
    ...(prs.length > 1 ? [`stack of ${prs.length}`] : []),
    plainLine(prs[0]?.title ?? ""),
  ].join("  ");
  return fits ? [line] : [line, `  Ways out: ${WAYS_OUT.join(", ")}`];
}

export function renderQueue({ items, hidden, unread, searchIncomplete }: QueueView): string {
  return [
    ...(items.length === 0 ? ["No open units."] : items.flatMap(unitLines)),
    ...(hidden.length > 0 ? [`Hidden by you: ${hidden.length}`] : []),
    ...(unread > 0 ? [`Could not read: ${unread}`] : []),
    ...(searchIncomplete ? [SEARCH_INCOMPLETE] : []),
  ].join("\n");
}
