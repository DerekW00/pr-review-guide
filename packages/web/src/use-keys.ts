import { useEffect, useRef } from "react";
import { ignoresRepeat } from "./current-hunk.js";
import type { KeyName } from "./keys.js";
import { lettersArePaused, useTypingGuard } from "./typing-guard.js";
import { takesLetters } from "./typing-target.js";

export type KeyHandlers = Partial<Record<KeyName, () => void>>;

export function isDialogOpen(): boolean {
  return document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') !== null;
}

export function useKeys(handlers: KeyHandlers, enabled = true, onPaused?: () => void): void {
  const latest = useRef({ handlers, onPaused });
  latest.current = { handlers, onPaused };
  useTypingGuard();

  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (takesLetters(event.target) || isDialogOpen()) return;
      const current = latest.current.handlers;
      if (!Object.hasOwn(current, event.key)) return;
      const handler = current[event.key as KeyName];
      if (!handler) return;
      event.preventDefault();
      if (lettersArePaused()) {
        latest.current.onPaused?.();
        return;
      }
      if (ignoresRepeat(event.key, event.repeat)) return;
      handler();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
