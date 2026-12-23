import { afterEach, describe, expect, it } from "vitest";
import { readFocus, readFreeSpan, readRegion } from "./hunk-geometry.js";

function place(selector: string, top: number, bottom: number): void {
  const element = document.querySelector(selector);
  if (!element) throw new Error(`no ${selector}`);
  element.getBoundingClientRect = () => new DOMRect(0, top, 300, bottom - top);
}

function focusOn(selector: string): void {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`no ${selector}`);
  element.focus();
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("readFreeSpan", () => {
  it("runs from the top bar to the window edge, or to the real top of the dock", () => {
    document.body.innerHTML = `<div class="topbar"></div>`;
    place(".topbar", 0, 44);
    expect(readFreeSpan()).toEqual({ top: 44, bottom: window.innerHeight });
    document.body.innerHTML = `<div class="topbar"></div><div class="unit-dock"></div>`;
    place(".topbar", 0, 44);
    place(".unit-dock", 500, 768);
    expect(readFreeSpan()).toEqual({ top: 44, bottom: 500 });
  });
});

describe("readRegion", () => {
  it("measures the hunk with everything under it, not the code alone", () => {
    document.body.innerHTML = `<div class="hunk-wrap"><div id="h"></div><section></section></div>`;
    place("#h", 100, 200);
    place(".hunk-wrap", 100, 900);
    expect(readRegion("h")).toEqual({ id: "h", span: { top: 100, bottom: 900 } });
  });

  it("knows a hunk without layout from one that is not on the page", () => {
    document.body.innerHTML = `<div class="hunk-wrap"><div id="h"></div></div>`;
    expect(readRegion("h")).toEqual({ id: "h", span: null });
    expect(readRegion("gone")).toBeNull();
  });
});

describe("readFocus", () => {
  const nothing = { inField: false, inText: false, atDraft: false };

  it.each([
    ["textarea", { inField: true, inText: true, atDraft: false }],
    ["select", { inField: true, inText: true, atDraft: false }],
    ["input[type=text]", { inField: true, inText: true, atDraft: false }],
    ["input[type=radio]", { inField: true, inText: false, atDraft: false }],
    ["input[type=checkbox]", { inField: true, inText: false, atDraft: false }],
    ["button", nothing],
  ])("reads %s", (selector, expected) => {
    document.body.innerHTML =
      "<textarea></textarea><select></select><input type=text><input type=radio><input type=checkbox><button></button>";
    focusOn(selector);
    expect(readFocus()).toEqual(expected);
  });

  it("sees a started draft from the buttons of its form", () => {
    document.body.innerHTML = "<form><textarea></textarea><button></button></form>";
    focusOn("button");
    expect(readFocus()).toEqual(nothing);
    document.querySelector("textarea")!.value = "half an answer";
    expect(readFocus()).toEqual({ ...nothing, atDraft: true });
  });
});
