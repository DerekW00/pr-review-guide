import { z } from "zod";
import { placeUnit } from "./day.js";
import type { PrRef } from "./types.js";
import { refKey } from "./units.js";
import type { QueueUnit, QueueView } from "./views.js";

export const HideRequest = z.strictObject({
  prs: z.array(z.string()).min(1).max(100),
  hidden: z.boolean(),
});
export type HideRequest = z.infer<typeof HideRequest>;

export const HiddenEvent = z.strictObject({
  at: z.iso.datetime({ offset: true }),
  prs: z.array(z.string()).min(1),
  hidden: z.boolean(),
});
export type HiddenEvent = z.infer<typeof HiddenEvent>;

export function hiddenPrs(events: readonly HiddenEvent[]): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const { prs, hidden } of events) {
    for (const pr of prs) {
      const key = pr.toLowerCase();
      if (hidden) keys.add(key);
      else keys.delete(key);
    }
  }
  return keys;
}

export function isHidden(refs: readonly PrRef[], hidden: ReadonlySet<string>): boolean {
  return refs.length > 0 && refs.every((ref) => hidden.has(refKey(ref)));
}

export function moveUnit(view: QueueView, id: string, hide: boolean): QueueView {
  const units: readonly QueueUnit[] = [...view.items, ...view.hidden];
  const back = hide ? undefined : view.hidden.find((unit) => unit.id === id);
  const hiddenIds = new Set(view.hidden.map((unit) => unit.id));
  if (hide) hiddenIds.add(id);
  else hiddenIds.delete(id);
  return {
    ...view,
    items: back ? placeUnit(view.items, back) : view.items.filter((unit) => !hiddenIds.has(unit.id)),
    hidden: units.filter((unit) => hiddenIds.has(unit.id)),
  };
}
