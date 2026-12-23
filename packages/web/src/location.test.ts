import { beforeEach, describe, expect, it } from "vitest";
import { readHash, takeToken, unitHash } from "./location.js";

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("readHash", () => {
  it("reads the token and the unit", () => {
    expect(readHash("#token=abc&unit=octo%2Fwidgets%237")).toEqual({ token: "abc", unit: "octo/widgets#7" });
    expect(readHash("")).toEqual({ token: null, unit: null });
    expect(readHash(unitHash("octo/widgets#7")).unit).toBe("octo/widgets#7");
  });
});

describe("takeToken", () => {
  it("removes the token from the address, keeps the unit, and gives it again after a reload", () => {
    window.history.replaceState(null, "", "/#token=abc&unit=octo%2Fwidgets%237");
    expect(takeToken(window)).toBe("abc");
    expect(window.location.hash).toBe("#unit=octo%2Fwidgets%237");
    expect(takeToken(window)).toBe("abc");
  });

  it("gives nothing when there was never a token", () => {
    expect(takeToken(window)).toBeNull();
  });
});
