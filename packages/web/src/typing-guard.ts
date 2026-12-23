import { useCallback, useEffect, type RefCallback } from "react";
import { takesLetters } from "./typing-target.js";

type TextField = HTMLInputElement | HTMLTextAreaElement;

interface LostCaret {
  readonly key: string;
  readonly start: number | null;
  readonly end: number | null;
}

let watchers = 0;
let typingIn: Element | null = null;
let paused = false;
let lostCaret: LostCaret | null = null;

function pauseIfGone(): void {
  if (typingIn === null || typingIn.isConnected) return;
  typingIn = null;
  paused = true;
}

function release(): void {
  if (typingIn !== null && !typingIn.isConnected) typingIn = null;
  paused = false;
  lostCaret = null;
}

function onFocusIn({ target }: FocusEvent): void {
  if (!(target instanceof Element) || !takesLetters(target)) return;
  typingIn = target;
  paused = false;
}

function onFocusOut({ target }: FocusEvent): void {
  if (target !== typingIn) return;
  queueMicrotask(() => {
    if (typingIn !== target) return;
    pauseIfGone();
    if (document.activeElement !== target) typingIn = null;
  });
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === "Tab") release();
}

export function lettersArePaused(): boolean {
  pauseIfGone();
  return paused;
}

function watch(): () => void {
  watchers += 1;
  if (watchers === 1) {
    if (takesLetters(document.activeElement)) typingIn = document.activeElement;
    window.addEventListener("focusin", onFocusIn, true);
    window.addEventListener("focusout", onFocusOut, true);
    window.addEventListener("pointerdown", release, true);
    window.addEventListener("click", release, true);
    window.addEventListener("keydown", onKeyDown, true);
  }
  return () => {
    watchers -= 1;
    if (watchers > 0) return;
    window.removeEventListener("focusin", onFocusIn, true);
    window.removeEventListener("focusout", onFocusOut, true);
    window.removeEventListener("pointerdown", release, true);
    window.removeEventListener("click", release, true);
    window.removeEventListener("keydown", onKeyDown, true);
    typingIn = null;
    paused = false;
    lostCaret = null;
  };
}

export function useTypingGuard(): void {
  useEffect(watch, []);
}

function hasNoFocus(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

export function useKeptCaret(key: string): RefCallback<TextField> {
  return useCallback(
    (field: TextField | null) => {
      if (field === null) return;
      if (lostCaret?.key === key && hasNoFocus()) {
        const { start, end } = lostCaret;
        lostCaret = null;
        field.focus({ preventScroll: true });
        field.setSelectionRange(start, end);
      }
      return () => {
        if (document.activeElement !== field) return;
        lostCaret = { key, start: field.selectionStart, end: field.selectionEnd };
      };
    },
    [key],
  );
}
