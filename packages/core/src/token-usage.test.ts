import { describe, expect, it } from "vitest";
import { tokenTotal } from "./token-usage.js";

describe("tokenTotal", () => {
  it("adds every kind of token, and none for an output that was not reported", () => {
    const usage = { input: 1, cacheRead: 20, cacheWrite: 300, output: 4000 };
    expect(tokenTotal(usage)).toBe(4321);
    expect(tokenTotal({ ...usage, output: null })).toBe(321);
  });
});
