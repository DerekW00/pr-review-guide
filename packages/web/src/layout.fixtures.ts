import { vi } from "vitest";

const measured = Element.prototype.getBoundingClientRect;

export function measureRegions(): void {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return this.classList.contains("hunk-wrap") ? new DOMRect(0, 100, 500, 300) : measured.call(this);
  });
}

export function setRect(element: Element, top: number, bottom: number): void {
  element.getBoundingClientRect = () => new DOMRect(0, top, 500, bottom - top);
}

export function unhurriedClock(): () => number {
  let at = 0;
  return () => (at += 1000);
}

export function codeLines(text: string): Element[] {
  return [...document.querySelectorAll(".diff-code")].filter((line) => line.textContent === text);
}
