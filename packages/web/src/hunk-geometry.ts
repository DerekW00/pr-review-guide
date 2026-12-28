import { readingLine, type ReaderFocus, type Region, type Span } from "./current-hunk.js";
import { isField, takesLetters } from "./typing-target.js";

export function hasRealRect(rect: DOMRect): boolean {
  return !(rect.width === 0 && rect.height === 0 && rect.top === 0 && rect.bottom === 0);
}

function spanOf(element: Element | null): Span | null {
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return hasRealRect(rect) ? { top: rect.top, bottom: rect.bottom } : null;
}

export function readSpan(id: string): Span | null {
  return spanOf(document.getElementById(id));
}

export function readFreeSpan(): Span {
  const topbar = spanOf(document.querySelector(".topbar"));
  const dock = spanOf(document.querySelector(".unit-dock"));
  const windowBottom = window.innerHeight || document.documentElement.clientHeight;
  return {
    top: Math.max(0, topbar?.bottom ?? 0),
    bottom: Math.min(windowBottom, dock?.top ?? windowBottom),
  };
}

const CITED_LINE_AT = 0.4;

export function scrollToLine(line: Element): void {
  const free = readFreeSpan();
  const { top, height } = line.getBoundingClientRect();
  const wanted = free.top + (free.bottom - free.top - height) * CITED_LINE_AT;
  window.scrollBy({ top: top - wanted, behavior: "instant" });
}

export function readRegion(id: string): Region | null {
  const hunk = document.getElementById(id);
  if (!hunk) return null;
  return { id, span: spanOf(hunk.closest(".hunk-wrap") ?? hunk) };
}

export function readRegions(ids: readonly string[]): Region[] {
  return ids.flatMap((id) => readRegion(id) ?? []);
}

export function readIdOnLine(ids: readonly string[], free: Span): string | null {
  const line = readingLine(free);
  const onLine = ids.find((id) => {
    const span = spanOf(document.getElementById(id));
    return span !== null && span.top <= line && span.bottom > line;
  });
  return onLine ?? null;
}

export function readIdsNotPassed(ids: readonly string[], free: Span): string[] {
  return ids.filter((id) => {
    const span = spanOf(document.getElementById(id));
    return span !== null && span.top >= free.top;
  });
}

function holdsText(field: Element): boolean {
  return (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) && field.value.trim() !== "";
}

export function readFocus(): ReaderFocus {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return { inField: false, inText: false, atDraft: false };
  const drafts = active.closest("form")?.querySelectorAll('textarea, input[type="text"]') ?? [];
  return {
    inField: isField(active),
    inText: takesLetters(active),
    atDraft: !isField(active) && [...drafts].some(holdsText),
  };
}

export function followDockHeight(dock: HTMLElement): () => void {
  const root = document.documentElement;
  const update = () => root.style.setProperty("--dock-h", `${dock.offsetHeight}px`);
  update();
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
  observer?.observe(dock);
  return () => {
    observer?.disconnect();
    root.style.removeProperty("--dock-h");
  };
}
