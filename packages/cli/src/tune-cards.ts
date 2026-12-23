import { addDays, dayOf, layersOf, matchCards } from "@prg/core";
import { matchLayers } from "./card-matches.js";
import { localIso } from "./clock.js";
import type { TriagedUnit } from "./load-units.js";
import type { PackLoader } from "./rule-packs.js";

const WINDOW_DAYS = 30;
const UNITS_TO_RETURN = 2;

function dateOf({ unit }: TriagedUnit): string {
  const created = layersOf(unit).map((pr) => Date.parse(pr.createdAt));
  return dayOf(localIso(new Date(Math.min(...created))));
}

function mostInWindow(dates: readonly string[]): number {
  return Math.max(
    0,
    ...dates.map((first) => {
      const last = addDays(first, WINDOW_DAYS);
      return dates.filter((date) => date >= first && date <= last).length;
    }),
  );
}

export async function cardLines(
  units: readonly TriagedUnit[],
  packFor: PackLoader,
  cardIds: readonly string[],
): Promise<string[]> {
  const matched = new Map<string, string[]>(cardIds.map((card) => [card, []]));
  for (const triaged of units) {
    const [bottom] = layersOf(triaged.unit);
    if (!bottom) continue;
    const matches = matchCards(matchLayers(triaged), await packFor(bottom.ref));
    const counted = matches.filter((match) => match.label !== "Possible");
    for (const card of new Set(counted.map((match) => match.card))) matched.get(card)?.push(dateOf(triaged));
  }
  const rows = [...matched].map(([card, dates]) => {
    const most = mostInWindow(dates);
    const returns = most >= UNITS_TO_RETURN ? "returns" : "does not return";
    return `  ${card}  ${dates.length}  ${most}  ${returns}`;
  });
  return ["Cards (units matched, most units in 30 days):", ...rows];
}
