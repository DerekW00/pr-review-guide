import { RecordEvent } from "@prg/core";
import { describe, expect, it } from "vitest";
import { clockFrom, localIso } from "./clock.js";

describe("localIso", () => {
  it("writes the local time with its offset", () => {
    const at = new Date(2026, 11, 22, 23, 30);
    expect(localIso(at)).toMatch(/^2026-12-22T23:30:00[+-]\d{2}:\d{2}$/);
    expect(Date.parse(localIso(at))).toBe(at.getTime());
    const event = { type: "unit_opened", at: localIso(at), unit: "octo/widgets#7", commit: "a", prs: [7] };
    expect(RecordEvent.safeParse(event).success).toBe(true);
  });
});

describe("clockFrom", () => {
  const pause = () => new Promise((done) => setTimeout(done, 20));

  it("gives the real time with no start", () => {
    const before = Date.now();
    const at = clockFrom()().getTime();
    expect(at).toBeGreaterThanOrEqual(before);
    expect(at).toBeLessThanOrEqual(Date.now());
  });

  it("counts on from a given start and never goes back", async () => {
    const start = Date.parse("2026-12-21T10:00:00Z");
    const clock = clockFrom("2026-12-21T10:00:00Z");
    const first = clock().getTime();
    await pause();
    const second = clock().getTime();
    expect(first).toBeGreaterThanOrEqual(start);
    expect(first).toBeLessThan(start + 1000);
    expect(second).toBeGreaterThan(first);
  });
});
