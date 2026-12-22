import { describe, expect, it } from "vitest";
import { deriveState, PartKey, RecordEvent } from "./record.js";
import * as fixtures from "./record.fixtures.js";
import { END_STATES } from "./types.js";

const { answered, base, closed, keyOf, part, selfMarked, shown, skipped } = fixtures;
const changed = { ...part, contentHash: "fedcba9876543210" };

function derive(events: object[], ...current: (typeof part)[]) {
  return deriveState(
    events.map((event) => RecordEvent.parse(event)),
    current.map((each) => PartKey.parse(keyOf(each))),
  );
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
  ])("rejects %s", (_, event) => {
    expect(RecordEvent.safeParse(event).success).toBe(false);
  });

  it("has no field that can hold code", () => {
    const keys = RecordEvent.options.flatMap((option) => Object.keys(option.shape));
    for (const forbidden of ["patch", "code", "diff", "lines"]) {
      expect(keys).not.toContain(forbidden);
    }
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

  it("keeps an end state that does not claim an explanation", () => {
    expect(derive([answered, { ...closed, endState: "open_gaps" }], changed).endState).toBe("open_gaps");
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
});
