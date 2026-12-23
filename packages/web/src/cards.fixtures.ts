import type { CardLinkView, CardsView, CardText, ContentHash, OpenCardView, UnitView } from "@prg/core";
import { unitView } from "./views.fixtures.js";

const part = { pr: 7, path: "src/session.ts", contentHash: "0123456789abcdef" as ContentHash, occurrence: 0 };

export const cardText: CardText = {
  problem: [
    {
      kind: "paragraph",
      content: [
        { kind: "text", text: "A catch can hide " },
        { kind: "code", text: "save()" },
      ],
    },
  ],
  notWhen: [{ kind: "list", ordered: false, items: [[{ kind: "text", text: "a cache miss" }]] }],
  check: [
    { kind: "list", ordered: true, items: [[{ kind: "text", text: "what the caller gets" }]] },
    { kind: "code", text: "catch (error) {}" },
  ],
  apply: "This call fails for an hour. What does the user see?",
  points: [
    { id: "a", text: "what the caller receives" },
    { id: "b", text: "whether it differs from success" },
    { id: "c", text: "the signal a person gets" },
  ],
  sources: [{ title: "Simple testing, OSDI 2014", url: "https://example.org/yuan" }],
};

export const glanceCard: OpenCardView = {
  card: "errors-swallowed-failure",
  title: "When this fails, who finds out?",
  glance: "A catch that only logs makes a failure look like a success.",
  draft: false,
  cause: "Matched line 1: a new catch (Likely, rule errors-catch-added).",
  path: "src/session.ts",
  side: "new",
  line: 1,
  text: "} catch {",
  part,
  meeting: 1,
  reason: "New to you: first match in reading order.",
  noQuestion: null,
  guess: true,
  view: "glance",
  question: "When this fails, who finds out?",
  asks: false,
  state: "open",
  words: null,
  points: null,
  earlier: null,
  full: null,
  outcome: null,
};

export const compareCard: OpenCardView = {
  ...glanceCard,
  meeting: 2,
  reason: "Due: you read this card on 2026-12-18 at src/login.ts (#3). Meeting 2 of 3.",
  guess: false,
  view: "compare",
  question: "What do these two changes share?",
  asks: true,
  earlier: {
    state: "shown",
    path: "src/login.ts",
    pr: 3,
    commit: "abcdef0123456789abcdef0123456789abcdef01",
    text: "@@ -4 +4 @@\n+earlier line",
  },
};

export const closedCard: OpenCardView = {
  ...glanceCard,
  glance: "",
  meeting: 3,
  reason: "Due: you read this card on 2026-12-18 at src/login.ts (#3). Meeting 3 of 3.",
  guess: false,
  view: "closed",
  question: cardText.apply,
  asks: true,
};

export const linkView: CardLinkView = {
  card: "timeout-on-outbound-call",
  title: "How long may this call wait?",
  glance: "A call with no limit holds a connection.",
  draft: false,
  cause: "Matched line 1: a time limit (Likely, rule timeout-setting).",
  path: "src/session.ts",
  side: "new",
  line: 1,
  text: "timeout: 5000",
  note: "Returns after 2026-12-24.",
  full: null,
};

export function withCards(cards: Partial<CardsView>, view: UnitView = unitView): UnitView {
  return { ...view, cards: { area: null, open: null, links: [], ...cards } };
}

export const areaQuestion = { area: "auth", part, state: "open", words: null } as const;
