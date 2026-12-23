import { describe, expect, it } from "vitest";
import { AskScope } from "./model.js";
import {
  checkClose,
  deriveState,
  effectiveOverride,
  eventsForPrs,
  hasStandingMark,
  openParts,
  PartKey,
  partStatus,
  RecordEvent,
  standingEvents,
} from "./record.js";
import * as fixtures from "./record.fixtures.js";
import { END_STATES } from "./types.js";

const { answered, base, closed, gap, keyOf, notApplicable, part, questionAsked, selfMarked, shown, skipped, withdrawn } =
  fixtures;
const changed = { ...part, contentHash: "fedcba9876543210" };

function parsed(events: object[]) {
  return events.map((event) => RecordEvent.parse(event));
}

function keys(current: (typeof part)[]) {
  return current.map((each) => PartKey.parse(keyOf(each)));
}

function derive(events: object[], ...current: (typeof part)[]) {
  return deriveState(parsed(events), keys(current));
}

describe("RecordEvent", () => {
  it("parses every event type", () => {
    const types = fixtures.allEvents.map((event) => RecordEvent.parse(event).type);
    expect(new Set(types).size).toBe(RecordEvent.options.length);
  });

  it.each([
    ["an unknown type", { ...base, type: "approved" }],
    ["a time that is not ISO", { ...answered, at: "yesterday" }],
    ["a part event without a line range", { ...answered, range: undefined }],
    ["a part event without a PR number", { ...answered, pr: undefined }],
    ["a close without the parts present", { ...closed, parts: undefined }],
    ["an end state outside the four", { ...closed, endState: "approved" }],
    ["a field that carries code", { ...answered, patch: "+const a = 1;" }],
    ["a reason longer than one line", { ...fixtures.overridden, reason: "a\nb" }],
    ["a reason of whitespace only", { ...fixtures.overridden, reason: "  \t " }],
    ["a content hash that is not 16 hex digits", { ...answered, contentHash: "hash-one" }],
    ["a content hash in upper case", { ...answered, contentHash: "0123456789ABCDEF" }],
    ["a content hash that is too long", { ...answered, contentHash: "0123456789abcdef0" }],
    ["a self mark without a result", { ...selfMarked, result: undefined }],
    ["a self mark with a verdict as its result", { ...selfMarked, result: "approved" }],
    ["a close without the PRs of the unit", { ...closed, prs: undefined }],
    ["a close with no PR", { ...closed, prs: [] }],
    ["an open without the PRs of the unit", { ...base, type: "unit_opened" }],
    ["an open with no PR", { ...base, type: "unit_opened", prs: [] }],
  ])("rejects %s", (_, event) => {
    expect(RecordEvent.safeParse(event).success).toBe(false);
  });

  it("has no field that can hold code", () => {
    const keys = RecordEvent.options
      .flatMap((option): object[] => ("shape" in option ? [option.shape] : option.options.map((each) => each.shape)))
      .flatMap((shape) => Object.keys(shape));
    for (const forbidden of ["patch", "code", "diff", "lines", "question", "answer", "text"]) {
      expect(keys).not.toContain(forbidden);
    }
  });

  it.each(AskScope.options)("records a question asked with the scope %s", (scope) => {
    expect(RecordEvent.safeParse({ ...questionAsked, scope }).success).toBe(true);
  });

  it.each([
    ["the words of the question", { question: "why?" }],
    ["an unknown scope", { scope: "repo" }],
    ["turn 0", { turn: 0 }],
  ])("refuses a question event with %s", (_, extra) => {
    expect(RecordEvent.safeParse({ ...questionAsked, ...extra }).success).toBe(false);
  });

  it("uses exactly the four end states", () => {
    expect(END_STATES).toEqual(["can_explain", "open_gaps", "need_person", "not_read_closely"]);
  });
});

describe("deriveState", () => {
  it.each([answered, selfMarked])("explains a part on $type while it is current", (event) => {
    const [layer] = derive([shown, event], part).layers;
    expect(layer?.explained).toMatchObject([part]);
    expect(layer?.open).toEqual([]);
  });

  it("does not change on a question, whatever came before it", () => {
    const histories = [[], [shown], [selfMarked], [gap], [skipped], [notApplicable], [shown, selfMarked, closed]];
    for (const history of histories) {
      for (const current of [[part], [changed]]) {
        expect(derive([...history, questionAsked], ...current)).toEqual(derive(history, ...current));
      }
      const [key] = keys([part]);
      expect(partStatus(parsed([...history, questionAsked]), key!)).toBe(partStatus(parsed(history), key!));
    }
  });

  it("reopens an explained part that is gone, keeping where it was explained", () => {
    const [layer] = derive([answered, { ...shown, commit: "bbb222" }], changed).layers;
    expect(layer?.explained).toEqual([]);
    expect(layer?.open).toMatchObject([{ ...part, commit: "aaa111", reopened: true }]);
  });

  it("keeps a part explained when the same hash is seen at a new commit", () => {
    const [layer] = derive([answered, { ...shown, commit: "bbb222" }], part).layers;
    expect(layer?.explained).toMatchObject([{ commit: "aaa111" }]);
  });

  it("tracks identical hunks separately", () => {
    const second = { ...part, occurrence: 1 };
    const events = [answered, { ...shown, occurrence: 1 }];
    const [layer] = derive(events, part, second).layers;
    expect(layer?.explained).toMatchObject([{ occurrence: 0 }]);
    expect(layer?.open).toMatchObject([{ occurrence: 1, reopened: false }]);
    expect(derive(events, part).layers[0]?.open).toEqual([]);
  });

  it("tracks the same hunk in two layers of a stack separately", () => {
    const upper = { ...part, pr: 8 };
    const { layers } = derive([answered, { ...shown, pr: 8 }], part, upper);
    expect(layers).toMatchObject([
      { pr: 7, explained: [part], open: [] },
      { pr: 8, explained: [], open: [upper] },
    ]);
  });

  it("drops a part that was only shown and is gone", () => {
    expect(derive([shown]).layers[0]?.open).toEqual([]);
  });

  it("keeps a skip after the part is answered", () => {
    const [layer] = derive([skipped, answered, closed], part).layers;
    expect(layer?.skipped).toMatchObject([{ ...part, type: "skipped" }]);
    expect(layer?.explained).toHaveLength(1);
  });

  it("opens the unit again when a part is reopened after can_explain", () => {
    expect(derive([answered, closed], part).endState).toBe("can_explain");
    expect(derive([answered, closed]).endState).toBeNull();
  });

  it("keeps can_explain on a close with a part that was only shown, and lists the part as open", () => {
    const { endState, layers } = derive([shown, closed], part);
    expect(endState).toBe("can_explain");
    expect(layers[0]?.open).toMatchObject([part]);
  });

  it("withdraws can_explain when a part that was only shown changes", () => {
    expect(derive([shown, closed], changed).endState).toBeNull();
  });

  it("withdraws can_explain when a new part appears after the close", () => {
    expect(derive([answered, closed], part, changed).endState).toBeNull();
  });

  it.each(END_STATES)("withdraws %s when a part is not in the parts of the close", (endState) => {
    const events = [answered, { ...closed, endState }];
    expect(derive(events, changed).endState).toBeNull();
    expect(derive(events, part, changed).endState).toBeNull();
  });

  it.each(END_STATES)("keeps %s while the parts stay the same, also at a new commit", (endState) => {
    const events = [answered, { ...closed, endState }, { ...shown, commit: "bbb222" }];
    expect(derive(events, part).endState).toBe(endState);
  });

  it.each(END_STATES.filter((each) => each !== "can_explain"))("keeps %s with a gap or a part gone", (endState) => {
    expect(derive([gap, { ...closed, endState }], part).endState).toBe(endState);
    expect(derive([answered, { ...closed, endState }]).endState).toBe(endState);
  });

  it("can be closed again after a part is replaced", () => {
    const replacement = { ...answered, ...changed, commit: "bbb222" };
    const closedAgain = { ...closed, parts: [keyOf(changed)] };
    const { endState, layers } = derive([answered, closed, replacement, closedAgain], changed);
    expect(endState).toBe("can_explain");
    expect(layers).toMatchObject([{ open: [], explained: [changed] }]);
  });

  it("keeps an earlier explanation when a replaced part comes back", () => {
    const closedWithout = { ...closed, parts: [keyOf(changed)] };
    const { endState, layers } = derive([answered, closedWithout], part);
    expect(layers[0]?.explained).toMatchObject([part]);
    expect(endState).toBeNull();
  });

  it("forgets that a part was replaced when a later close lists it again", () => {
    const without = { ...closed, parts: [] };
    const events = [answered, without, closed];
    expect(derive(events)).toEqual(derive([answered, closed]));
    expect(derive(events).endState).toBeNull();
    expect(derive(events).layers[0]?.open).toMatchObject([{ ...part, reopened: true }]);
  });

  it("reopens a replaced part that is seen again and then goes", () => {
    const [layer] = derive([answered, { ...closed, parts: [] }, shown]).layers;
    expect(layer?.open).toMatchObject([{ ...part, reopened: true }]);
  });

  it("has no end state before the unit is closed", () => {
    expect(derive([shown], part).endState).toBeNull();
  });

  it("leaves a part open on a gap", () => {
    const [layer] = derive([shown, gap], part).layers;
    expect(layer?.explained).toEqual([]);
    expect(layer?.open).toMatchObject([{ ...part, reopened: false }]);
  });

  it("takes the last mark", () => {
    expect(derive([selfMarked, gap], part).layers[0]).toMatchObject({ explained: [], open: [part] });
    expect(derive([gap, selfMarked], part).layers[0]).toMatchObject({ explained: [part], open: [] });
  });

  it("drops a gap on a part that is gone", () => {
    expect(derive([gap], changed).layers[0]?.open).toEqual([]);
  });

  it("withdraws can_explain when a gap is marked after the close", () => {
    expect(derive([answered, closed, gap], part).endState).toBeNull();
    expect(derive([answered, closed, gap, selfMarked], part).endState).toBe("can_explain");
  });

  it("derives the state from before a mark that was taken back", () => {
    for (const current of [part, changed]) {
      expect(derive([shown, gap, selfMarked, withdrawn], current)).toEqual(derive([shown, gap], current));
      expect(derive([shown, skipped, withdrawn], current)).toEqual(derive([shown], current));
    }
  });

  it("does not reopen a part that is gone when its explanation was taken back", () => {
    expect(derive([shown, selfMarked], changed).layers[0]?.open).toHaveLength(1);
    expect(derive([shown, selfMarked, withdrawn], changed).layers[0]?.open).toEqual([]);
  });

  it("withdraws can_explain when an explanation is taken back after the close, until the next one", () => {
    expect(derive([selfMarked, closed, withdrawn], part).endState).toBeNull();
    expect(derive([selfMarked, closed, withdrawn, selfMarked], part).endState).toBe("can_explain");
  });

  it("keeps can_explain when a gap marked after the close is taken back", () => {
    expect(derive([selfMarked, closed, gap, withdrawn], part).endState).toBe("can_explain");
  });
});

describe("standingEvents", () => {
  it.each([
    ["explained", selfMarked],
    ["gap", gap],
    ["skip", skipped],
    ["not applicable", notApplicable],
  ])("leaves out a mark %s that was taken back, and the event that took it back", (_, mark) => {
    expect(standingEvents(parsed([shown, mark, withdrawn, closed]))).toEqual(parsed([shown, closed]));
  });

  it("takes back one mark for each withdrawal, the latest first", () => {
    expect(standingEvents(parsed([gap, selfMarked, withdrawn]))).toEqual(parsed([gap]));
    expect(standingEvents(parsed([gap, selfMarked, withdrawn, withdrawn]))).toEqual([]);
    expect(standingEvents(parsed([gap, selfMarked, withdrawn, skipped, withdrawn]))).toEqual(parsed([gap]));
  });

  it("does not take back a mark that comes after the withdrawal", () => {
    expect(standingEvents(parsed([withdrawn, selfMarked]))).toEqual(parsed([selfMarked]));
  });

  it("takes back no answer, card event or question on the same part", () => {
    const others = [answered, ...fixtures.cardEvents, questionAsked];
    expect(standingEvents(parsed([...others, withdrawn]))).toEqual(parsed(others));
  });

  it.each([
    ["occurrence", { occurrence: 1 }],
    ["pull request", { pr: 8 }],
    ["file", { path: "src/other.ts" }],
  ])("keeps the mark of a part with the same content hash and another %s", (_, other) => {
    const kept = { ...selfMarked, ...other };
    expect(standingEvents(parsed([selfMarked, kept, withdrawn]))).toEqual(parsed([kept]));
  });
});

describe("hasStandingMark", () => {
  it.each([
    ["a mark", [selfMarked], true],
    ["an answer only", [answered], false],
    ["a mark of another part", [{ ...selfMarked, occurrence: 1 }], false],
    ["a mark that was taken back", [selfMarked, withdrawn], false],
    ["an earlier mark under one that was taken back", [gap, selfMarked, withdrawn], true],
  ])("after %s", (_, events, expected) => {
    expect(hasStandingMark(parsed(events), PartKey.parse(keyOf(part)))).toBe(expected);
  });
});

describe("effectiveOverride", () => {
  const overridden = { ...base, type: "depth_overridden", depth: "Skim", from: "Deep", reason: "read before" };

  it.each([
    ["Standard", "Skim"],
    ["Deep", "Skim"],
    ["Critical", undefined],
  ] as const)("with the rules at %s gives %s", (ruleDepth, depth) => {
    expect(effectiveOverride(parsed([overridden]), ruleDepth)?.depth).toBe(depth);
  });

  it("keeps an override above the rules when the rules rise", () => {
    const raised = parsed([{ ...overridden, depth: "Critical", from: "Skim" }]);
    expect(effectiveOverride(raised, "Standard")?.depth).toBe("Critical");
  });

  it("does not fall back to an earlier override", () => {
    const events = parsed([{ ...overridden, from: "Critical" }, overridden]);
    expect(effectiveOverride(events, "Critical")).toBeUndefined();
  });

  it("compares an override stored without the rules' depth with its own depth", () => {
    const old = parsed([{ ...overridden, from: undefined, depth: "Deep" }]);
    expect(effectiveOverride(old, "Deep")?.depth).toBe("Deep");
    expect(effectiveOverride(old, "Critical")).toBeUndefined();
  });
});

describe("partStatus", () => {
  it.each([
    ["no event", [], "open"],
    ["a shown stop", [shown], "open"],
    ["a skip", [skipped], "skipped"],
    ["a gap", [gap], "gap"],
    ["a self mark", [selfMarked], "explained"],
    ["an answer", [answered], "explained"],
    ["not applicable", [notApplicable], "not_applicable"],
    ["a skip after a mark", [selfMarked, skipped], "explained"],
    ["a stop shown again after a skip", [skipped, shown], "skipped"],
    ["an event of another part", [{ ...selfMarked, ...changed }], "open"],
    ["a mark that was taken back", [skipped, selfMarked, withdrawn], "skipped"],
  ])("reads %s", (_, events, status) => {
    expect(partStatus(parsed(events), PartKey.parse(keyOf(part)))).toBe(status);
  });
});

describe("openParts", () => {
  it("lists a current part with no event", () => {
    expect(openParts(parsed([selfMarked]), keys([part, changed]))).toEqual([keyOf(changed)]);
  });
});

describe("checkClose", () => {
  it.each([
    ["no event", []],
    ["a shown stop", [shown]],
    ["a skip", [skipped]],
    ["a gap", [gap]],
    ["an explanation that was taken back", [selfMarked, withdrawn]],
  ])("refuses can_explain for a part with %s", (_, events) => {
    expect(checkClose(parsed(events), keys([part]), "can_explain")).toEqual({
      ok: false,
      open: [keyOf(part)],
    });
  });

  it("allows can_explain when every part is explained or not applicable", () => {
    const events = parsed([selfMarked, { ...notApplicable, ...changed }]);
    expect(checkClose(events, keys([part, changed]), "can_explain")).toEqual({ ok: true });
    expect(checkClose([], [], "can_explain")).toEqual({ ok: true });
  });

  it.each(END_STATES.filter((endState) => endState !== "can_explain"))(
    "allows %s with open parts",
    (endState) => {
      expect(checkClose([], keys([part]), endState)).toEqual({ ok: true });
    },
  );
});

describe("eventsForPrs", () => {
  const upper = { ...part, pr: 8 };
  const stackClosed = { ...closed, prs: [7, 8], parts: [keyOf(part), keyOf(upper)] };

  it("drops the part events of other PRs, also from the parts of a close", () => {
    const events = parsed([answered, { ...answered, pr: 8 }, stackClosed]);
    expect(eventsForPrs(events, [8])).toEqual(
      parsed([{ ...answered, pr: 8 }, { ...stackClosed, parts: [keyOf(upper)] }]),
    );
  });

  it("drops a close that does not hold every asked PR", () => {
    expect(eventsForPrs(parsed([stackClosed]), [8, 9])).toEqual([]);
  });

  it("keeps can_explain when the bottom PR of a stack merges", () => {
    const events = parsed([answered, { ...answered, pr: 8 }, stackClosed]);
    const { endState, layers } = deriveState(eventsForPrs(events, [8]), keys([upper]));
    expect(endState).toBe("can_explain");
    expect(layers.flatMap((layer) => layer.open)).toEqual([]);
  });

  it("asks again when a PR joins the stack", () => {
    const events = parsed([answered, { ...stackClosed, endState: "open_gaps" }]);
    const current = keys([part, upper, { ...part, pr: 9 }]);
    expect(deriveState(eventsForPrs(events, [7, 8, 9]), current).endState).toBeNull();
  });
});
