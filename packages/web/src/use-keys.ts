import { useEffect, useRef } from "react";
import { ignoresRepeat } from "./current-hunk.js";
import type { KeyName } from "./keys.js";

export type KeyHandlers = Partial<Record<KeyName, () => void>>;

const FIELD_TAGS: ReadonlySet<string> = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const CHOICE_TYPES: ReadonlySet<string> = new Set(["radio", "checkbox"]);

function isContentEditable(element: HTMLElement): boolean {
  if (element.isContentEditable) return true;
  const host = element.closest("[contenteditable]");
  if (!host) return false;
  const value = host.getAttribute("contenteditable");
  return value !== null && value.toLowerCase() !== "false";
}

export function isField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return FIELD_TAGS.has(target.tagName) || isContentEditable(target);
}

export function takesLetters(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement && CHOICE_TYPES.has(target.type)) return false;
  return isField(target);
}

export function isDialogOpen(): boolean {
  return document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') !== null;
}

export function useKeys(handlers: KeyHandlers, enabled = true): void {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (takesLetters(event.target) || isDialogOpen()) return;
      const current = latest.current;
      if (!Object.hasOwn(current, event.key)) return;
      const handler = current[event.key as KeyName];
      if (!handler) return;
      event.preventDefault();
      if (ignoresRepeat(event.key, event.repeat)) return;
      handler();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
