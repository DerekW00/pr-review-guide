import { describe, expect, it } from "vitest";
import { showBidi } from "./text.js";

const CONTROLS = [0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069];

describe("showBidi", () => {
  it.each(CONTROLS)("writes the control character %i as an escape", (code) => {
    const escape = `\\u${code.toString(16).toUpperCase()}`;
    expect(showBidi(`a${String.fromCharCode(code)}b`)).toBe(`a${escape}b`);
  });

  it("keeps other text, also line breaks, tabs and right-to-left letters", () => {
    const text = "a\n\tb \u05d0\u0628 \u200d";
    expect(showBidi(text)).toBe(text);
  });
});
