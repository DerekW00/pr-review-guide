import { plainLine, queueReasonText, type QueueUnit, type QueueView } from "@prg/core";
import { SEARCH_INCOMPLETE } from "./messages.js";

const ASKED_UNREAD = "Direct review requests not read";

function unitLine({ id, depth, timeBand, prs, overridden, reason, conflict }: QueueUnit): string {
  return [
    depth.padEnd(8),
    `${timeBand.lowMinutes} to ${timeBand.highMinutes} min`.padEnd(14),
    id,
    ...(overridden ? ["changed by you"] : []),
    ...(prs.length > 1 && reason.kind !== "waiting" ? [`stack of ${prs.length}`] : []),
    plainLine(queueReasonText({ reason, conflict })),
    plainLine(prs[0]?.title ?? ""),
  ].join("  ");
}

export function renderQueue({ items, hidden, unread, searchIncomplete, askedUnread }: QueueView): string {
  return [
    ...(askedUnread ? [ASKED_UNREAD] : []),
    ...(items.length === 0 ? ["No open units."] : items.map(unitLine)),
    ...(hidden.length > 0 ? [`Hidden by you: ${hidden.length}`] : []),
    ...(unread > 0 ? [`Could not read: ${unread}`] : []),
    ...(searchIncomplete ? [SEARCH_INCOMPLETE] : []),
  ].join("\n");
}
