import { describe, expect, it } from "vitest";
import { chosenCard, selectForUnit, type Selection, type Teaching } from "./card-select.js";
import {
  areasAsked,
  dayOf,
  demotedRules,
  foldCards,
  promptsOn,
  repoOf,
  shippedNoAnswer,
  type HistoryEvent,
} from "./card-state.js";
import * as fixtures from "./cards.fixtures.js";

const { AUTHZ, BEFORE_MONDAY, CARD, FRIDAY, IDEMPOTENCY, MIGRATION, MONDAY, RETRY, THURSDAY, TIMEOUT, TUESDAY, WAVE_ONE } =
  fixtures;

type DayUnit = fixtures.DayUnit;

const settings: Teaching = { teaching: true, promptCap: 2, gapDays: [3, 7], guess: true, activeCards: [] };

const DAYS = [MONDAY, TUESDAY, THURSDAY, FRIDAY];

function historyBefore(unit: DayUnit): HistoryEvent[] {
  const units = DAYS.flat();
  return [...BEFORE_MONDAY, ...units.slice(0, units.indexOf(unit)).flatMap((each) => each.events)];
}

function select(unit: DayUnit, history: readonly HistoryEvent[]): Selection {
  const own = history.map(({ event }) => event).filter((event) => event.unit === unit.id);
  const offer = own.find((event) => event.type === "prompt_offered");
  const asked =
    offer?.prompt === "area"
      ? { prompt: offer.prompt, area: offer.area }
      : offer
        ? { prompt: offer.prompt, card: offer.card }
        : null;
  const due = unit.area && !areasAsked(history, repoOf(unit.id)).has(unit.area.area);
  const mine = asked?.prompt === "area" && asked.area === unit.area?.area;
  return selectForUnit({
    now: unit.at,
    unit: {
      id: unit.id,
      folder: unit.folder,
      depth: unit.depth,
      matches: unit.matches,
      asked,
      chosen: chosenCard(history, own, settings.gapDays),
      chosenSpent: false,
      notApplicable: own.flatMap((event) => (event.type === "card_not_applicable" ? [event] : [])),
      opened: own.flatMap((event) => (event.type === "card_shown" && event.view === "full" ? [event.card] : [])),
    },
    area: due || mine ? unit.area : null,
    cards: WAVE_ONE,
    states: foldCards(history, settings.gapDays),
    shippedNoAnswer: shippedNoAnswer(history, dayOf(unit.at), unit.id),
    promptsToday: promptsOn(history, dayOf(unit.at)),
    demoted: demotedRules(history, repoOf(unit.id)),
    settings,
  });
}

function summary({ area, open, links }: Selection) {
  return {
    area: area?.area ?? null,
    open: open && {
      card: open.match.card,
      meeting: open.meeting,
      why: open.why,
      view: open.view,
      guess: open.guess,
      asks: open.asks,
      noQuestion: open.noQuestion,
    },
    links: links.map(({ match, note }) => [match.card, note]),
  };
}

function drawn(unit: DayUnit) {
  const history = historyBefore(unit);
  return { prompts: promptsOn(history, dayOf(unit.at)), ...summary(select(unit, history)) };
}

function redrawn(unit: DayUnit) {
  return summary(select(unit, [...historyBefore(unit), ...unit.events]));
}

function after(day: readonly DayUnit[]) {
  const last = day.at(-1);
  if (!last) throw new Error("a day has units");
  return foldCards([...historyBefore(last), ...last.events], settings.gapDays);
}

const about = (area: string) => `No written question here: this unit's question is about "${area}".`;
const USED = "No written question here: today's 2 are used.";

const glance = (card: string, why = "new") => ({
  card,
  meeting: 1,
  why,
  view: "glance",
  guess: false,
  asks: false,
  noQuestion: null as string | null,
});

const due = (card: string, meeting: number, view: string) => ({
  card,
  meeting,
  why: "due",
  view,
  guess: false,
  asks: true,
  noQuestion: null,
});

describe("four days of section 5", () => {
  it("Monday: the area takes the slot, a shipped card beats a new one, then a guess, a link and nothing", () => {
    const [u1, u2, u3, u4] = MONDAY as [DayUnit, DayUnit, DayUnit, DayUnit];
    const first = { ...glance(CARD, "shipped"), noQuestion: about("auth") };

    expect(drawn(u1)).toEqual({ prompts: 0, area: "auth", open: first, links: [[AUTHZ, null]] });
    expect(redrawn(u1)).toEqual({ area: "auth", open: first, links: [[AUTHZ, null]] });
    expect(drawn(u2)).toEqual({ prompts: 1, area: null, open: { ...glance(MIGRATION), guess: true }, links: [] });
    expect(drawn(u3)).toEqual({ prompts: 1, area: null, open: null, links: [[RETRY, null]] });
    expect(drawn(u4)).toEqual({ prompts: 1, area: null, open: null, links: [] });

    const states = after(MONDAY);
    expect(states.get(CARD)).toMatchObject({ stage: 1, dueOn: "2026-12-24" });
    expect(states.get(MIGRATION)).toMatchObject({ stage: 1, dueOn: "2026-12-24" });
  });

  it("Tuesday: a second area, then a card in its gap stays a link and a new one gets a guess", () => {
    const [u5, u6] = TUESDAY as [DayUnit, DayUnit];

    expect(drawn(u5)).toEqual({
      prompts: 0,
      area: "money",
      open: { ...glance(IDEMPOTENCY), noQuestion: about("money") },
      links: [],
    });
    expect(drawn(u6)).toEqual({
      prompts: 1,
      area: null,
      open: { ...glance(TIMEOUT), guess: true },
      links: [[CARD, "Returns after 2026-12-23."]],
    });

    const states = after(TUESDAY);
    expect(states.get(IDEMPOTENCY)).toMatchObject({ stage: 1, dueOn: "2026-12-25" });
    expect(states.get(TIMEOUT)).toMatchObject({ stage: 1, dueOn: "2026-12-25" });
  });

  it("Thursday: two due cards use the cap, the third unit gets a glance and no refill", () => {
    const [u7, u8, u9] = THURSDAY as [DayUnit, DayUnit, DayUnit];

    expect(drawn(u7)).toEqual({ prompts: 0, area: null, open: due(CARD, 2, "compare"), links: [] });
    expect(drawn(u8)).toEqual({ prompts: 1, area: null, open: due(MIGRATION, 2, "compare"), links: [] });
    expect(drawn(u9)).toEqual({
      prompts: 2,
      area: null,
      open: { ...glance(AUTHZ), noQuestion: USED },
      links: [],
    });
    expect(redrawn(u9)).toEqual({ area: null, open: null, links: [] });

    const states = after(THURSDAY);
    expect(states.get(CARD)).toMatchObject({ stage: 1, dueOn: "2026-12-27" });
    expect(states.get(MIGRATION)).toMatchObject({ stage: 2, dueOn: "2026-12-31" });
  });

  it("Friday: meeting 3 retires a card, the longer overdue card is asked and the other waits", () => {
    const [u10, u11] = FRIDAY as [DayUnit, DayUnit];
    const waiting = [[CARD, "Due. Waits for a unit with a free question."]];

    expect(drawn(u10)).toEqual({ prompts: 0, area: null, open: due(MIGRATION, 3, "closed"), links: [] });
    expect(drawn(u11)).toEqual({ prompts: 1, area: null, open: due(IDEMPOTENCY, 2, "compare"), links: waiting });
    expect(redrawn(u11)).toEqual({ area: null, open: due(IDEMPOTENCY, 2, "compare"), links: waiting });

    const states = after(FRIDAY);
    expect(states.get(MIGRATION)).toMatchObject({ stage: 3, dueOn: null });
    expect(states.get(IDEMPOTENCY)).toMatchObject({ stage: 1, skipsInRow: 1, skippedOn: "2027-01-01" });
  });
});
