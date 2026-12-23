import { describe, expect, it } from "vitest";
import { renderRecordPage } from "./record-page.js";
import * as fixtures from "./record.fixtures.js";
import {
  CARD_EVENT_TYPES,
  checkClose,
  deriveState,
  isCardEvent,
  openParts,
  PartKey,
  partStatus,
  RecordEvent,
} from "./record.js";
import { END_STATES } from "./types.js";

const { answered, base, cardEvents, closed, gap, keyOf, notApplicable, part, shown, skipped } = fixtures;
const gone = { ...part, contentHash: "fedcba9876543210" };

function parsed(events: readonly object[]) {
  return events.map((event) => RecordEvent.parse(event));
}

function page(...events: object[]): string {
  return renderRecordPage(parsed(events));
}

function section(text: string, title: string): string[] {
  const [, after = ""] = text.split(`## ${title}\n`);
  return (after.split("\n## ")[0] ?? "").split("\n").filter((line) => line.startsWith("- "));
}

describe("card events", () => {
  it("has one event of every card type, and each parses", () => {
    const events = parsed(cardEvents);
    expect(new Set(events.map((event) => event.type))).toEqual(new Set(CARD_EVENT_TYPES));
    expect(events.every(isCardEvent)).toBe(true);
    expect(parsed([answered, shown, skipped, closed]).some(isCardEvent)).toBe(false);
  });

  it.each<[string, object]>([
    ["a match labelled Possible", { ...fixtures.matched, label: "Possible" }],
    ["a fourth meeting", { ...fixtures.cardShown, meeting: 4 }],
    ["a score as the reason", { ...fixtures.cardShown, why: "score" }],
    ["a showing without a card version", { ...fixtures.cardShown, cardVersion: undefined }],
    ["an area prompt with a card", { ...fixtures.areaOffered, card: "errors-swallowed-failure" }],
    ["a card prompt without a meeting", { ...fixtures.cardOffered, meeting: undefined }],
    ["a guess of two lines", { ...fixtures.guessed, words: "a\nb" }],
    ["a guess of spaces", { ...fixtures.guessed, words: "   " }],
    ["a guess that is too long", { ...fixtures.guessed, words: "a".repeat(501) }],
    ["an answer of spaces", { ...fixtures.cardAnswered, words: " \n " }],
    ["an answer that is too long", { ...fixtures.cardAnswered, words: "a".repeat(4001) }],
    ["an answer without the earlier change", { ...fixtures.cardAnswered, earlier: undefined }],
    ["an earlier change with text", { ...fixtures.cardAnswered, earlier: { ...fixtures.cardAnswered.earlier, text: "x" } }],
    ...cardEvents.map((event): [string, object] => [`a line on ${event.type}`, { ...event, line: 3 }]),
  ])("refuses %s", (_, event) => {
    expect(RecordEvent.safeParse(event).success).toBe(false);
  });

  const histories: [string, object[]][] = [
    ["nothing", []],
    ["a shown stop", [shown]],
    ["an answer", [answered]],
    ["a gap", [gap]],
    ["a skip", [skipped]],
    ["not applicable", [notApplicable]],
    ["an answer and a close", [answered, closed]],
    ["a close that replaced a part", [{ ...answered, ...gone }, closed]],
    ["a close and a gap", [closed, gap]],
  ];

  it.each(histories)("changes nothing about a hunk after %s", (_, history) => {
    const current = [PartKey.parse(keyOf(part))];
    const read = (events: readonly object[]) => {
      const all = parsed(events);
      return {
        state: deriveState(all, current),
        statuses: [part, gone].map((each) => partStatus(all, PartKey.parse(keyOf(each)))),
        open: openParts(all, current),
        closes: END_STATES.map((endState) => checkClose(all, current, endState)),
      };
    };
    const without = read(history);
    for (const target of [part, gone]) {
      const cards = cardEvents.map((event) => ({ ...event, ...target }));
      for (let index = 0; index <= history.length; index += 1) {
        expect(read([...history.slice(0, index), ...cards, ...history.slice(index)])).toEqual(without);
      }
    }
  });

  it.each([
    '{"type":"unit_opened","at":"2026-12-22T10:00:00+01:00","unit":"octo/widgets#7","commit":"aaa111","prs":[7]}',
    '{"type":"stop_shown","at":"2026-12-22T10:00:00+01:00","unit":"octo/widgets#7","commit":"aaa111","pr":7,"path":"src/retry.ts","contentHash":"0123456789abcdef","occurrence":0,"range":{"start":10,"count":4}}',
    '{"type":"self_marked","at":"2026-12-22T10:00:00+01:00","unit":"octo/widgets#7","commit":"aaa111","pr":7,"path":"src/retry.ts","contentHash":"0123456789abcdef","occurrence":0,"range":{"start":10,"count":4},"result":"explained"}',
    '{"type":"self_marked","at":"2026-12-22T10:00:00+01:00","unit":"octo/widgets#7","commit":"aaa111","pr":7,"path":"src/retry.ts","contentHash":"0123456789abcdef","occurrence":0,"range":{"start":10,"count":4},"result":"gap"}',
    '{"type":"skipped","at":"2026-12-22T10:00:00+01:00","unit":"octo/widgets#7","commit":"aaa111","pr":7,"path":"src/retry.ts","contentHash":"0123456789abcdef","occurrence":0,"range":{"start":10,"count":4}}',
    '{"type":"not_applicable","at":"2026-12-22T10:00:00+01:00","unit":"octo/widgets#7","commit":"aaa111","pr":7,"path":"src/retry.ts","contentHash":"0123456789abcdef","occurrence":0,"range":{"start":10,"count":4}}',
    '{"type":"depth_overridden","at":"2026-12-22T10:00:00+01:00","unit":"octo/widgets#7","commit":"aaa111","depth":"Skim","from":"Deep","reason":"read before"}',
    '{"type":"depth_overridden","at":"2026-12-22T10:00:00+01:00","unit":"octo/widgets#7","commit":"aaa111","depth":"Skim","reason":"generated file"}',
    '{"type":"unit_closed","at":"2026-12-22T10:00:00+01:00","unit":"octo/widgets#7","commit":"aaa111","endState":"can_explain","prs":[7],"parts":[{"pr":7,"path":"src/retry.ts","contentHash":"0123456789abcdef","occurrence":0}]}',
  ])("loads a record of step 2: %s", (line) => {
    expect(JSON.stringify(RecordEvent.parse(JSON.parse(line)))).toBe(line);
  });
});

describe("renderRecordPage with cards", () => {
  const unitEvents = [{ ...base, type: "unit_opened", prs: [7] }, shown, answered, closed];
  const today = [
    "# `octo/widgets#7`",
    "",
    "## Unit",
    "",
    "- Opened on 2026-12-22 at commit aaa111",
    "- Closed on 2026-12-22 at commit aaa111: I can explain this",
    "",
    "## Parts",
    "",
    "- #7 `src/retry.ts` lines 10-13: explained on 2026-12-22 at commit aaa111",
    "",
  ].join("\n");

  it("is unchanged without card events, and with matches only", () => {
    expect(page(...unitEvents)).toBe(today);
    expect(page(...unitEvents, fixtures.matched)).toBe(today);
  });

  it("does not list a part that has only card events", () => {
    const other = { ...fixtures.cardShown, ...gone, path: "src/other.ts" };
    const text = page(...unitEvents, other);
    expect(section(text, "Parts")).toEqual(section(today, "Parts"));
    expect(section(text, "Unit")).toEqual(section(today, "Unit"));
    expect(text.startsWith(`${today}\n## Cards\n\n- `)).toBe(true);
  });

  it("writes one line per card event, in order", () => {
    const events = [
      fixtures.matched,
      fixtures.guessed,
      { ...fixtures.cardAnswered, words: "first line\r\n\nsecond line" },
      fixtures.areaSkipped,
      fixtures.cardSelfMarked,
      fixtures.cardNotApplicable,
    ];
    const card = "card `errors-swallowed-failure`";
    const when = "on 2026-12-22 at commit aaa111";
    expect(section(page(...events), "Cards")).toEqual([
      `- Matched ${card} by rule \`swallowed-failure\` (Confirmed) ${when}`,
      `- Guess on ${card} ${when}: the error is lost`,
      `- Answer on ${card}, meeting 2, ${when}: first line / second line`,
      `- Skipped the question on area \`retries\` ${when}`,
      `- Self-marked ${card}, meeting 2, ${when}: a yes, b no`,
      `- Marked ${card} not applicable for rule \`swallowed-failure\` ${when}`,
    ]);
  });

  it("gives every card event a line and never says learned", () => {
    const text = page(...cardEvents);
    expect(section(text, "Cards")).toHaveLength(cardEvents.length);
    expect(text).not.toMatch(/learned/i);
  });

  it("escapes the owner's words", () => {
    const words = "<img src=x> [a](b)";
    const text = page({ ...fixtures.guessed, words }, { ...fixtures.areaAnswered, words });
    expect(text.split("\\<img src=x\\> \\[a\\]\\(b\\)")).toHaveLength(3);
  });
});
