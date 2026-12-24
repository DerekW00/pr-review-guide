import { describe, expect, it } from "vitest";
import { addUsage, tokenTotal } from "./token-usage.js";

describe("tokenTotal", () => {
  it("adds every kind of token, and none for an output that was not reported", () => {
    const usage = { input: 1, cacheRead: 20, cacheWrite: 300, output: 4000 };
    expect(tokenTotal(usage)).toBe(4321);
    expect(tokenTotal({ ...usage, output: null })).toBe(321);
  });
});

describe("addUsage", () => {
  const usage = { input: 1, cacheRead: 20, cacheWrite: 300, output: 4000 };

  it("adds each kind, and keeps an output that is not known not known", () => {
    expect(addUsage(null, usage)).toEqual(usage);
    expect(addUsage(usage, usage)).toEqual({ input: 2, cacheRead: 40, cacheWrite: 600, output: 8000 });
    expect(addUsage(usage, { ...usage, output: null }).output).toBeNull();
  });
});
