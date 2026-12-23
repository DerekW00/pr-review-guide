import { describe, expect, it } from "vitest";
import { UnitAction } from "./actions.js";

describe("UnitAction", () => {
  it("takes refresh with nothing else in it", () => {
    expect(UnitAction.parse({ action: "refresh" })).toEqual({ action: "refresh" });
    expect(UnitAction.safeParse({ action: "refresh", regenerate: true }).success).toBe(false);
  });
});
