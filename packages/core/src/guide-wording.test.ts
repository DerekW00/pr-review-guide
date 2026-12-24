import { describe, expect, it } from "vitest";
import { generalWordingProblems, wordingProblems } from "./guide-wording.js";

const VERDICT = "holds a verdict word";
const PERCENTAGE = "holds a percentage";
const AUTHOR = "says why the author chose something";

describe("wordingProblems", () => {
  it.each([
    ["Approved.", VERDICT],
    ["LGTM", VERDICT],
    ["safe  to\nmerge", VERDICT],
    ["This is _approved_.", VERDICT],
    ["__LGTM__", VERDICT],
    ["app**rove**d", VERDICT],
    ["`safe` * to ~merge~", VERDICT],
    ["**70**% risk", PERCENTAGE],
    ["70% risk", PERCENTAGE],
    ["70 percent", PERCENTAGE],
    ["The author wanted speed", AUTHOR],
    ["the author chose a map", AUTHOR],
    ["the author's intent", AUTHOR],
    ["was chosen because it is fast", AUTHOR],
  ])("gives one message for %j", (text, message) => {
    expect(wordingProblems(text)).toEqual([message]);
  });

  it.each([
    "The algorithm that was chosen for a key at creation now decides how it signs.",
    "The value is one that was chosen to fit the column.",
  ])("takes a passive that is about the code: %j", (text) => {
    expect(wordingProblems(text)).toEqual([]);
  });

  it.each(["This call is thread-safe", "The author field is new", "Reads the key before it signs", "Sets is_approved"])(
    "gives none for %j",
    (text) => {
      expect(wordingProblems(text)).toEqual([]);
    },
  );
});

describe("generalWordingProblems", () => {
  it.each([
    "A developer decides on a default and forgets that the default can change later.",
    "Developers often want them everywhere.",
    "An author chooses a name once.",
  ])("takes what people do in general: %j", (text) => {
    expect(generalWordingProblems(text)).toEqual([]);
  });

  it.each([
    ["The author wanted speed.", AUTHOR],
    ["The authors of this change chose a map.", AUTHOR],
    ["This developer prefers a map.", AUTHOR],
    ["It follows the author's intent.", AUTHOR],
    ["The map was chosen because it is fast.", AUTHOR],
    ["Approved.", VERDICT],
    ["It is 70% done.", PERCENTAGE],
  ])("still refuses %j", (text, message) => {
    expect(generalWordingProblems(text)).toEqual([message]);
  });
});
