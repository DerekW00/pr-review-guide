import { RecordEvent } from "@prg/core";
import { describe, expect, it } from "vitest";
import { localIso } from "./clock.js";

describe("localIso", () => {
  it("writes the local time with its offset", () => {
    const at = new Date(2026, 11, 22, 23, 30);
    expect(localIso(at)).toMatch(/^2026-12-22T23:30:00[+-]\d{2}:\d{2}$/);
    expect(Date.parse(localIso(at))).toBe(at.getTime());
    const event = { type: "unit_opened", at: localIso(at), unit: "octo/widgets#7", commit: "a", prs: [7] };
    expect(RecordEvent.safeParse(event).success).toBe(true);
  });
});
