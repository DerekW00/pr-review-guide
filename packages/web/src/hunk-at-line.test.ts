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
  it("finds the hunk that holds the line, in the pull request of the question first", () => {
    expect(hunkAtLine([session, other], 8, path, "new", line)).toBe(hunkId(other.part));
    expect(hunkAtLine([session, other], 7, path, "new", line)).toBe(hunkId(session.part));
    expect(hunkAtLine([session], 8, path, "new", line)).toBe(hunkId(session.part));
  });

  it("finds nothing for another file, side or line", () => {
    const moved = { ...session, oldRange: { start: 900, count: 2 } };
    expect(hunkAtLine([moved], 7, "src/none.ts", "new", line)).toBeNull();
    expect(hunkAtLine([moved], 7, path, "old", line)).toBeNull();
    expect(hunkAtLine([moved], 7, path, "old", 901)).toBe(hunkId(moved.part));
    expect(hunkAtLine([moved], 7, path, "old", 902)).toBeNull();
  });
});
