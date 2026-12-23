import { resolve } from "node:path";
import {
  areasAsked,
  chosenCard,
  dayOf,
  demotedRules,
  foldCards,
  inTimeOrder,
  isCardEvent,
  layersOf,
  markResults,
  matchAreas,
  matchCards,
  promptsOn,
  repoOf,
  reviewEvents,
  selectForUnit,
  shippedNoAnswer,
  spentInStudy,
  type AreaMatch,
  type AskedPrompt,
  type CardAnchor,
  type CardSituation,
  type Depth,
  type EarlierHunk,
  type HistoryEvent,
  type MatchLayer,
  type RecordEvent,
} from "@prg/core";
import { readAllRecords } from "./all-records.js";
import { parseRef } from "./args.js";
import { matchLayers } from "./card-matches.js";
import { readCards } from "./card-store.js";
import { localIso } from "./clock.js";
import { GhError, loadHunkAt, type Runner } from "./gh.js";
import type { TriagedUnit } from "./load-units.js";
import { findRecords } from "./record-store.js";
import { cardPackLoader, readCardPack } from "./rule-packs.js";
import { readSettings } from "./settings.js";
import { teachingOf } from "./teaching-settings.js";
import { unitEvents } from "./unit-view.js";

export interface CardDesk {
  at(triaged: TriagedUnit, depth: Depth, dir: string): Promise<CardSituation | null>;
  earlier(anchor: CardAnchor, folder: string): Promise<EarlierHunk>;
}

export interface CardDeskOptions {
  readonly run: Runner;
  readonly configDir: string;
  readonly cardsDir: string;
  readonly now: () => Date;
}

function askedIn(own: readonly RecordEvent[]): AskedPrompt | null {
  const offer = own.find((event) => event.type === "prompt_offered");
  if (!offer) return null;
  return offer.prompt === "area" ? { prompt: "area", area: offer.area } : { prompt: "card", card: offer.card };
}

function areaFor(
  layers: readonly MatchLayer[],
  asked: AskedPrompt | null,
  promptCap: number,
  known: ReadonlySet<string>,
): AreaMatch | null {
  const areas = matchAreas(layers);
  if (asked?.prompt === "area") return areas.find((each) => each.area === asked.area) ?? null;
  return promptCap > 0 ? (areas.find((each) => !known.has(each.area)) ?? null) : null;
}

export function createCardDesk({ run, configDir, cardsDir, now }: CardDeskOptions): CardDesk {
  const read = new Map<string, EarlierHunk>();

  async function earlierOf(anchor: CardAnchor, folder: string): Promise<EarlierHunk> {
    if (anchor.folder !== folder) return { state: "missing", reason: "other_folder" };
    const { earlier } = anchor;
    const ref = parseRef(earlier.unit);
    if (!ref) return { state: "missing", reason: "commit_gone" };
    const { pr, commit, path, contentHash, occurrence } = earlier;
    const key = JSON.stringify([repoOf(earlier.unit), pr, commit, path, contentHash, occurrence]);
    const held = read.get(key);
    if (held) return held.state === "shown" ? { ...held, earlier } : held;

    let text: string | null;
    try {
      text = await loadHunkAt(run, { ...ref, number: pr }, commit, { path, contentHash, occurrence });
    } catch (error) {
      if (!(error instanceof GhError) || error.kind !== "other") throw error;
      return { state: "unread" };
    }
    const hunk: EarlierHunk =
      text === null ? { state: "missing", reason: "commit_gone" } : { state: "shown", earlier, text };
    read.set(key, hunk);
    return hunk;
  }

  return {
    earlier: earlierOf,

    async at(triaged, depth, dir) {
      const settings = await readSettings(configDir);
      const teaching = teachingOf(settings);
      if (!teaching.teaching) return null;

      const refs = layersOf(triaged.unit).map((pr) => pr.ref);
      const [bottom] = refs;
      if (!bottom) return null;
      const cards = await readCards(cardsDir);
      const pack = await cardPackLoader(await readCardPack(), configDir)(bottom);
      const all = await readAllRecords(settings);
      const history = inTimeOrder(
        all.flatMap(({ folder, records }): HistoryEvent[] =>
          records.flatMap((record) => record.events.map((event) => ({ folder, event }))),
        ),
      );

      const folder = resolve(dir);
      const found = findRecords(all.find((each) => each.folder === folder)?.records ?? [], refs);
      const unit = found[0]?.unit ?? triaged.id;
      const own = unitEvents(
        triaged,
        found.flatMap((record) => record.events).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)),
      );
      const reviewed = reviewEvents(own);
      const asked = askedIn(reviewed);
      const repo = repoOf(unit);
      const layers = matchLayers(triaged);
      const matches = matchCards(layers, pack).filter((match) => cards.has(match.card));
      const at = localIso(now());
      const today = dayOf(at);
      const states = foldCards(history, teaching.gapDays);
      const chosen = chosenCard(history, reviewed, teaching.gapDays);

      const selection = selectForUnit({
        now: at,
        unit: {
          id: unit,
          folder,
          depth,
          matches,
          asked,
          chosen,
          chosenSpent: spentInStudy(own, chosen),
          notApplicable: own.filter((event) => event.type === "card_not_applicable"),
          opened: own.filter(isCardEvent).flatMap((event) =>
            event.type === "card_shown" && event.view === "full" ? [event.card] : [],
          ),
        },
        area: areaFor(layers, asked, teaching.promptCap, areasAsked(history, repo)),
        cards: [...cards.values()],
        states,
        shippedNoAnswer: shippedNoAnswer(history, today, unit),
        promptsToday: promptsOn(history, today),
        demoted: demotedRules(history, repo),
        settings: teaching,
      });

      const open = selection.open;
      const settled = reviewed.some(
        (event) =>
          (event.type === "card_self_marked" && event.card === open?.match.card) ||
          (event.type === "prompt_skipped" && event.prompt === "card" && event.card === open?.match.card),
      );
      const anchor = open?.meeting === 2 && !settled ? states.get(open.match.card)?.anchor : null;
      const earlier = anchor ? await earlierOf(anchor, folder) : null;
      const marks = markResults(history, teaching.gapDays);
      return { unit, own: reviewed, cards, matches, selection, states, marks, earlier };
    },
  };
}
