import type {
  CaseView,
  OpenCardView,
  StudyAction,
  StudyItemLine,
  StudyItemState,
  StudyItemView,
  StudyLine,
  StudyReply,
  StudyView,
} from "@prg/core";
import { cardText, compareCard } from "./cards.fixtures.js";
import type { StudyApi } from "./study-api.js";

export const ownLine: StudyLine = {
  kind: "own",
  title: compareCard.title,
  place: "src/session.ts (octo/widgets#7)",
  reason: compareCard.reason,
};

export const caseLine: StudyLine = {
  kind: "case",
  title: "Who may read this row?",
  place: "octo/notes#31",
  reason: "Extra practice: no new card is left on your own closed changes.",
};

export const startView: StudyView = { off: false, due: 1, waiting: [], next: [ownLine, caseLine], session: null };

export function itemLine(line: StudyLine, state: StudyItemState = "open", fact = "Not reached."): StudyItemLine {
  return { ...line, state, fact };
}

export function running(items: StudyItemLine[], over = false, next: StudyLine[] = []): StudyView {
  return { off: false, due: 0, waiting: [], next, session: { id: "2026-12-25-1", over, items } };
}

export const NEW_COMMIT = "1234567890abcdef1234567890abcdef12345678";

export function ownItem(card: Partial<OpenCardView> = {}, state: StudyItemState = "open", index = 0): StudyItemView {
  return {
    kind: "own",
    index,
    state,
    unit: "octo/widgets#7",
    commit: NEW_COMMIT,
    code: "@@ -1 +1 @@\n+new line of this change",
    card: { ...compareCard, ...card },
  };
}

export const caseView: CaseView = {
  title: "Who may read this row?",
  draft: false,
  question: "Another user sends this id. What do they get?",
  repo: "octo/notes",
  pr: 31,
  url: "https://github.com/octo/notes/pull/31",
  license: "MIT",
  path: "src/notes.ts",
  commit: "fedcba9876543210fedcba9876543210fedcba98",
  code: "@@ -3 +3 @@\n+return notes.find(id);",
  changed: false,
  words: null,
  reveal: null,
};

export const reveal: NonNullable<CaseView["reveal"]> = {
  decision: "The lookup is limited to the owner.",
  look: "Compare the query before and after.",
  limits: "No test guards it.",
  points: cardText.points,
};

export function caseItem(view: Partial<CaseView> = {}, state: StudyItemState = "open", index = 1): StudyItemView {
  return { kind: "case", index, state, case: { ...caseView, ...view } };
}

export function reply(view: StudyView, item: StudyItemView | null = null): StudyReply {
  return { view, item };
}

export function scripted(view: StudyView, replies: (StudyReply | Error | Promise<StudyReply>)[] = []) {
  const sent: StudyAction[] = [];
  const left = [...replies];
  const study: StudyApi = {
    view: async () => view,
    act: async (action) => {
      sent.push(action);
      const next = left.shift();
      if (!next) throw new Error(`no reply for ${action.action}`);
      if (next instanceof Error) throw next;
      return next;
    },
  };
  return { study, sent };
}
