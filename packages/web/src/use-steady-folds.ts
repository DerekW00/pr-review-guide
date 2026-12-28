import { useEffect } from "react";
import { readFreeSpan } from "./hunk-geometry.js";

const FOLDS = ".hunk-bar, .diff-row, summary, [aria-expanded]";

export function useSteadyFolds(): void {
  useEffect(() => {
    function holdPlace(event: MouseEvent): void {
      const pressed = event.target instanceof Element ? event.target.closest(FOLDS) : null;
      if (!pressed?.closest(".code-pane")) return;
      const before = pressed.getBoundingClientRect().top;
      requestAnimationFrame(() => {
        if (!pressed.isConnected) return;
        const moved = pressed.getBoundingClientRect().top - before;
        const bar = pressed.closest(".hunk-bar");
        const room = bar ? bar.getBoundingClientRect().top - readFreeSpan().top : moved;
        const by = Math.min(moved, room);
        if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
      });
    }
    document.addEventListener("click", holdPlace, true);
    return () => document.removeEventListener("click", holdPlace, true);
  }, []);
}
