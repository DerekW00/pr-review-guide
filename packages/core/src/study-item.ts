import type { CardAction } from "./card-actions.js";
import type { Card } from "./card-file.js";
import { matchCards, type CardMatch } from "./card-match.js";
import { standingOf, type Teaching } from "./card-select.js";
import { dayOf, markResults, type CardState, type HistoryEvent } from "./card-state.js";
import { offerEvents, stepEvents, type CardSituation, type EarlierHunk } from "./card-steps.js";
import { hunkKey, parseFile } from "./diff.js";
import { caseUrl, type PublicCase } from "./public-case.js";
import { withSession, type RecordEvent } from "./record.js";
import type { RulePack } from "./rules.js";
import type { StudyOwnItem } from "./study-record.js";
import { eventsOfItem, type StudyItemState } from "./study-session.js";
import type { CaseView } from "./study-views.js";
import type { ChangedFile } from "./types.js";

const NOT_MATCHED =
  "this rule matched when the change was recorded, but the code shown here alone does not match it";

export function studyMatch(item: StudyOwnItem, text: string, pack: RulePack): CardMatch {
  const { card, rule, label, commit, part, range } = item;
  const file: ChangedFile = {
    path: part.path,
    previousPath: null,
    status: "modified",
    patch: text,
    additions: 0,
    deletions: 0,
  };
  const stops = [{ id: "study", title: part.path, hunks: parseFile(file).map(hunkKey) }];
  const found = matchCards([{ pr: part.pr, commit, files: [file], hits: [], stops }], pack).find(
    (match) => match.card === card && match.rule === rule,
  );
  const placed = { part, range, commit, stopId: "study", order: 0 };
  if (found) return { ...found, ...placed };
  return { ...placed, card, rule, label, reason: NOT_MATCHED, side: "file", line: 0, text: "" };
}

export interface OwnItemInput {
  readonly session: string;
  readonly item: StudyOwnItem;
  readonly match: CardMatch;
  readonly folder: string;
  readonly history: readonly HistoryEvent[];
  readonly cards: ReadonlyMap<string, Card>;
  readonly states: ReadonlyMap<string, CardState>;
  readonly earlier: EarlierHunk | null;
  readonly teaching: Teaching;
}

function viewOf({ item, folder, states }: OwnItemInput): "glance" | "compare" | "closed" {
  if (item.meeting === 1) return "glance";
  return item.meeting === 2 && states.get(item.card)?.anchor?.folder === folder ? "compare" : "closed";
}

export function ownSituation(input: OwnItemInput): CardSituation {
  const { session, item, match, history, cards, states, earlier, teaching } = input;
  const { meeting, why, reason } = item;
  const open = {
    match,
    meeting,
    why,
    reason,
    view: viewOf(input),
    noQuestion: null,
    guess: meeting === 1 && teaching.guess,
    asks: meeting !== 1 && teaching.promptCap > 0,
  };
  return {
    unit: item.unit,
    own: eventsOfItem(history, session, item),
    cards,
    matches: [match],
    selection: { area: null, open, links: [] },
    states,
    marks: markResults(history, teaching.gapDays),
    earlier,
  };
}

export function ownShown(situation: CardSituation, session: string, at: string): RecordEvent[] {
  return withSession(
    offerEvents(
      situation,
      situation.matches.map((match) => match.part),
      at,
    ),
    session,
  );
}

export function ownStep(
  situation: CardSituation,
  session: string,
  step: CardAction,
  at: string,
): { ok: true; events: RecordEvent[] } | { ok: false } {
  const taken = stepEvents(situation, step, at);
  return taken.ok ? { ok: true, events: withSession(taken.events, session) } : taken;
}

export function stillOffered(item: StudyOwnItem, states: ReadonlyMap<string, CardState>, now: string): boolean {
  const standing = standingOf(states.get(item.card), dayOf(now));
  if (item.meeting === 1) return standing.kind === "new";
  return (
    standing.kind === "due" &&
    standing.meeting === item.meeting &&
    standing.lastUnit?.toLowerCase() !== item.unit.toLowerCase()
  );
}

export function caseView({
  each,
  card,
  text,
  changed,
  state,
  words,
}: {
  readonly each: PublicCase;
  readonly card: Card;
  readonly text: string;
  readonly changed: boolean;
  readonly state: StudyItemState;
  readonly words: string | null;
}): CaseView {
  const { repo, pr, license, path, headSha, decision, look, limits } = each;
  return {
    title: card.title,
    draft: card.status === "draft",
    question: card.apply,
    repo,
    pr,
    url: caseUrl(each),
    license,
    path,
    commit: headSha,
    code: text,
    changed,
    words,
    reveal: state === "open" ? null : { decision, look, limits, points: card.points },
  };
}
