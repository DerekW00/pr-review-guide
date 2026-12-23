import { describe, expect, it } from "vitest";
import { wordingProblems } from "./guide-wording.js";

const VERDICT = "holds a verdict word";
const PERCENTAGE = "holds a percentage";
const AUTHOR = "says why the author chose something";

describe("wordingProblems", () => {
  it.each([
    ["Approved.", VERDICT],
    ["LGTM", VERDICT],
    ["safe  to\nmerge", VERDICT],
    ["70% risk", PERCENTAGE],
    ["70 percent", PERCENTAGE],
    ["The author wanted speed", AUTHOR],
    ["the author chose a map", AUTHOR],
    ["the author's intent", AUTHOR],
    ["was chosen because it is fast", AUTHOR],
  ])("gives one message for %j", (text, message) => {
    expect(wordingProblems(text)).toEqual([message]);
  });

  it.each(["This call is thread-safe", "The author field is new", "Reads the key before it signs"])(
    "gives none for %j",
    (text) => {
      expect(wordingProblems(text)).toEqual([]);
    },
  );
});
