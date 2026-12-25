import type { PartKey, ReadingView, TimeRequest } from "@prg/core";
import { useCallback, useEffect, useRef } from "react";
import type { Api } from "./api.js";
import { readingLine } from "./current-hunk.js";
import { isShown, sectionId, type GuidePart, type OpenSections } from "./guide-parts.js";
import { readFreeSpan, readIdOnLine, readSpan } from "./hunk-geometry.js";
import { hunkId } from "./parts.js";
import { createReadingClock } from "./reading-clock.js";

export const SEND_EVERY_MS = 60_000;

const INPUTS = ["scroll", "keydown", "click", "pointermove"] as const;
const TOP = "top";

export interface ReadingClockOptions {
  readonly id: string;
  readonly api: Api;
  readonly isOn: boolean;
  readonly parts: readonly GuidePart[];
  readonly sections: OpenSections;
  readonly now: () => number;
  readonly onAnswer: (reading: ReadingView | null) => void;
  readonly onFailure: () => void;
}

interface RunningClock {
  readonly stop: () => void;
}

function keyOf({ stop }: GuidePart): string {
  return JSON.stringify(stop.hunks.map(hunkId));
}

function isAttentive(): boolean {
  return document.visibilityState === "visible" && document.hasFocus();
}

export function useReadingClock({ id, api, isOn, ...options }: ReadingClockOptions): () => Promise<void> {
  const latest = useRef(options);
  latest.current = options;
  const running = useRef<RunningClock | null>(null);
  const inFlight = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (!isOn) return;
    const clock = createReadingClock();
    const firstOf = new Map<string, PartKey | null>([[TOP, null]]);
    const endsSeen = new Set<string>();
    let section: string | null = null;
    let frame: number | null = null;
    let asked = 0;
    let answered = 0;
    let stopped = false;

    function openParts(): { key: string; id: string }[] {
      const { parts, sections } = latest.current;
      return parts.flatMap((part) => {
        const [first] = part.stop.hunks;
        if (!first || !isShown(sections, part.stop)) return [];
        const key = keyOf(part);
        firstOf.set(key, first);
        return [{ key, id: sectionId(part.stop.id) }];
      });
    }

    function sectionNow(open: ReturnType<typeof openParts>): string | null {
      const free = readFreeSpan();
      const onLine = readIdOnLine(open.map((each) => each.id), free);
      if (onLine !== null) return open.find((each) => each.id === onLine)?.key ?? null;
      const top = open[0] && readSpan(open[0].id)?.top;
      return top !== undefined && top > readingLine(free) ? TOP : null;
    }

    function seeEnds(open: ReturnType<typeof openParts>): boolean {
      const free = readFreeSpan();
      const before = endsSeen.size;
      for (const each of open) {
        const bottom = readSpan(each.id)?.bottom;
        if (bottom === undefined || bottom <= free.top || bottom > free.bottom) continue;
        clock.endSeen(each.key);
        endsSeen.add(each.key);
      }
      return endsSeen.size > before;
    }

    function send(keepalive = false): void {
      const items = clock.take();
      const grouped = new Set(latest.current.parts.map(keyOf));
      const sections = items.flatMap((item): TimeRequest["sections"] => {
        const first = firstOf.get(item.section);
        if (first === undefined) return [];
        return [{ first, seconds: item.seconds, endSeen: item.endSeen && grouped.has(item.section) }];
      });
      if (sections.length === 0) return;
      const turn = ++asked;
      const sent = api.time(id, sections, keepalive).then(
        (reading) => {
          if (stopped || turn < answered) return;
          answered = turn;
          latest.current.onAnswer(reading);
        },
        () => {
          clock.giveBack(items);
          if (!stopped) latest.current.onFailure();
        },
      );
      inFlight.current = Promise.all([inFlight.current, sent]);
    }

    function step(): void {
      const open = isAttentive() ? openParts() : [];
      const before = section;
      section = sectionNow(open);
      const at = latest.current.now();
      if (section === null) clock.pause(at);
      else {
        clock.resume(at);
        clock.input(at, section);
      }
      const newEnd = seeEnds(open);
      if (newEnd || section !== before) send();
    }

    function onInput(): void {
      frame ??= requestAnimationFrame(() => {
        frame = null;
        step();
      });
    }

    function onBlur(): void {
      clock.pause(latest.current.now());
    }

    function onHide(): void {
      clock.pause(latest.current.now());
      send(true);
    }

    function onVisibility(): void {
      if (document.visibilityState === "visible") step();
      else onHide();
    }

    function stop(): void {
      if (stopped) return;
      stopped = true;
      if (frame !== null) cancelAnimationFrame(frame);
      window.clearInterval(timer);
      for (const input of INPUTS) window.removeEventListener(input, onInput, { capture: true });
      window.removeEventListener("focus", step);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      onHide();
    }

    const timer = window.setInterval(() => send(), SEND_EVERY_MS);
    for (const input of INPUTS) window.addEventListener(input, onInput, { capture: true, passive: true });
    window.addEventListener("focus", step);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    running.current = { stop };
    step();
    return stop;
  }, [api, id, isOn]);

  return useCallback(async () => {
    running.current?.stop();
    await inFlight.current;
  }, []);
}
