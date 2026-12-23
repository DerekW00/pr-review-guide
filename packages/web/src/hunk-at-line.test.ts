import { describe, expect, it } from "vitest";
import { hunkId } from "./parts.js";
import { hunkAtLine } from "./marks.js";
import { stackView } from "./views.fixtures.js";

const hunks = stackView.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
const [session] = hunks;
if (!session) throw new Error("a hunk is expected");
const other = { ...session, part: { ...session.part, pr: 8 } };
const { path } = session.part;
const line = session.newRange.start;

describe("hunkAtLine", () => {
  it("finds the hunk that holds the line, in the pull request that is named", () => {
    expect(hunkAtLine([session, other], { pr: 8, path, side: "new", line })).toBe(hunkId(other.part));
    expect(hunkAtLine([session, other], { pr: 7, path, side: "new", line })).toBe(hunkId(session.part));
    expect(hunkAtLine([session], { pr: 8, path, side: "new", line })).toBeNull();
  });

  it("finds nothing for another file, side or line", () => {
    const moved = { ...session, oldRange: { start: 900, count: 2 } };
    expect(hunkAtLine([moved], { pr: 7, path: "src/none.ts", side: "new", line })).toBeNull();
    expect(hunkAtLine([moved], { pr: 7, path, side: "old", line })).toBeNull();
    expect(hunkAtLine([moved], { pr: 7, path, side: "old", line: 901 })).toBe(hunkId(moved.part));
    expect(hunkAtLine([moved], { pr: 7, path, side: "old", line: 902 })).toBeNull();
  });
});
