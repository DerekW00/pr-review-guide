import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openCodexDesk, type CodexDesk } from "./codex-desk.fixtures.js";
import { ModelFailure } from "./model-failure.js";

vi.mock("./writer-run.js", async (original) => ({
  ...(await original<typeof import("./writer-run.js")>()),
  CALL_LIMIT_MS: { guide: 500, ask: 600_000 },
}));

let desk: CodexDesk;

beforeEach(() => {
  desk = openCodexDesk();
});

afterEach(() => {
  desk.close();
});

describe("a guide that takes too long", () => {
  it("counts as sent, so that a reload does not pay again, and leaves nothing behind", async () => {
    desk.codex.answer({ lines: [], then: "hang" });
    const { events, error } = await desk.call(await desk.request({ kind: "guide" }));
    expect(events.map(({ type }) => type)).toEqual(["start"]);
    expect(error).toEqual(new ModelFailure("timed_out"));
    expect(desk.codex.sent()).toHaveLength(1);
    expect(desk.codex.running()).toEqual([]);
    expect(desk.runsLeft()).toEqual([]);
  });
});
