import { describe, expect, it } from "vitest";
import { deriveState, RecordEvent } from "./record.js";
import * as fixtures from "./record.fixtures.js";
import { END_STATES } from "./types.js";

const { answered, base, closed, notApplicable, part, selfMarked, shown, skipped } = fixtures;

function derive(events: object[], ...hashes: string[]) {
  return deriveState(
    events.map((event) => RecordEvent.parse(event)),
    new Set(hashes),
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
    ["an end state outside the four", { ...closed, endState: "approved" }],
    ["a field that carries code", { ...answered, patch: "+const a = 1;" }],
    ["a reason longer than one line", { ...fixtures.overridden, reason: "a\nb" }],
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
  it.each([answered, selfMarked])("explains a part on $type while its hash is current", (event) => {
    const state = derive([shown, event], "hash-one");
    expect(state.explained).toMatchObject([part]);
    expect(state.open).toEqual([]);
  });

  it("reopens an explained part whose hash is gone, keeping where it was explained", () => {
    const state = derive([answered, { ...shown, commit: "bbb222" }], "hash-two");
    expect(state.explained).toEqual([]);
    expect(state.open).toMatchObject([{ ...part, commit: "aaa111", reopened: true }]);
  });

  it("keeps a part explained when the same hash is seen at a new commit", () => {
    const state = derive([answered, { ...shown, commit: "bbb222" }], "hash-one");
    expect(state.explained).toMatchObject([{ commit: "aaa111" }]);
  });

  it("tracks identical hunks separately", () => {
    const state = derive([answered, { ...shown, occurrence: 1 }], "hash-one");
    expect(state.explained).toMatchObject([{ occurrence: 0 }]);
    expect(state.open).toMatchObject([{ occurrence: 1, reopened: false }]);
  });

  it("drops a part that was only shown and is gone", () => {
    expect(derive([shown]).open).toEqual([]);
  });

  it("keeps a skip after the part is answered", () => {
    const state = derive([skipped, answered, closed], "hash-one");
    expect(state.skipped).toMatchObject([{ ...part, type: "skipped" }]);
    expect(state.explained).toHaveLength(1);
  });

  it("opens the unit again when a part is reopened after can_explain", () => {
    expect(derive([answered, closed], "hash-one").endState).toBe("can_explain");
    expect(derive([answered, closed]).endState).toBeNull();
  });

  it("keeps an end state that does not claim an explanation", () => {
    expect(derive([answered, { ...closed, endState: "open_gaps" }]).endState).toBe("open_gaps");
  });

  it("can be closed again once the replaced part is marked not applicable", () => {
    const replacement = { ...answered, contentHash: "hash-two", commit: "bbb222" };
    const state = derive([answered, closed, replacement, notApplicable, closed], "hash-two");
    expect(state.endState).toBe("can_explain");
    expect(state.open).toEqual([]);
    expect(state.explained).toMatchObject([{ contentHash: "hash-two" }]);
  });

  it("has no end state before the unit is closed", () => {
    expect(derive([shown], "hash-one").endState).toBeNull();
  });
});
