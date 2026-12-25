import { plainLine, type QueueUnit, type QueueView } from "@prg/core";
import { SEARCH_INCOMPLETE } from "./messages.js";

function unitLine({ id, depth, timeBand, prs, overridden }: QueueUnit): string {
  return [
    depth.padEnd(8),
    `${timeBand.lowMinutes} to ${timeBand.highMinutes} min`.padEnd(14),
    id,
    ...(overridden ? ["changed by you"] : []),
    ...(prs.length > 1 ? [`stack of ${prs.length}`] : []),
    plainLine(prs[0]?.title ?? ""),
  ].join("  ");
}

export function renderQueue({ items, hidden, unread, searchIncomplete }: QueueView): string {
  return [
    ...(items.length === 0 ? ["No open units."] : items.map(unitLine)),
    ...(hidden.length > 0 ? [`Hidden by you: ${hidden.length}`] : []),
    ...(unread > 0 ? [`Could not read: ${unread}`] : []),
    ...(searchIncomplete ? [SEARCH_INCOMPLETE] : []),
  ].join("\n");
}
