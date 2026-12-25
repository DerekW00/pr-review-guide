import { minutesText, plainLine, queueReasonText, type QueueUnit, type QueueView } from "@prg/core";
import { SEARCH_INCOMPLETE } from "./messages.js";

const ASKED_UNREAD = "Direct review requests not read";

function unitLine({ id, depth, minutes, prs, overridden, reason, conflict }: QueueUnit): string {
  return [
    depth.padEnd(8),
    minutesText(minutes).padEnd(16),
    id,
    ...(overridden ? ["changed by you"] : []),
    ...(prs.length > 1 && reason.kind !== "waiting" ? [`stack of ${prs.length}`] : []),
    plainLine(queueReasonText({ reason, conflict })),
    plainLine(prs[0]?.title ?? ""),
  ].join("  ");
}

export function renderQueue({ items, hidden, unread, searchIncomplete, askedUnread, ticketNotices = [] }: QueueView): string {
  return [
    ...(askedUnread ? [ASKED_UNREAD] : []),
    ...ticketNotices,
    ...(items.length === 0 ? ["No open units."] : items.map(unitLine)),
    ...(hidden.length > 0 ? [`Hidden by you: ${hidden.length}`] : []),
    ...(unread > 0 ? [`Could not read: ${unread}`] : []),
    ...(searchIncomplete ? [SEARCH_INCOMPLETE] : []),
  ].join("\n");
}
