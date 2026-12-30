import { isReadToEnd, type PartKey, type ReadingView, type TimeRequest } from "@prg/core";
import { useCallback, useEffect, useRef } from "react";
import type { Api } from "./api.js";
import { readingLine } from "./current-hunk.js";
import { isShown, sectionId, sectionNextId, type GuidePart, type OpenSections } from "./guide-parts.js";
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
  readonly linesOf: (part: GuidePart) => number;
  readonly hidesCode: (part: GuidePart) => boolean;
  readonly now: () => number;
  readonly isCovered: () => boolean;
  readonly onAnswer: (reading: ReadingView | null) => void;
  readonly onFailure: () => void;
}

interface OpenPart {
  readonly key: string;
  readonly id: string;
  readonly part: GuidePart;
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
    const linesOfEnded = new Map<string, number>();
    const sentAsRead = new Set<string>();
    let section: string | null = null;
    let sectionLeft = false;
    let frame: number | null = null;
    let endFrame: number | null = null;
    let asked = 0;
    let answered = 0;
    let stopped = false;

    function canRead(): boolean {
      return isAttentive() && !latest.current.isCovered();
    }

    function openParts(): OpenPart[] {
      const { parts, sections } = latest.current;
      return parts.flatMap((part) => {
        const [first] = part.stop.hunks;
        if (!first || !isShown(sections, part.stop)) return [];
        const key = keyOf(part);
        firstOf.set(key, first);
        return [{ key, id: sectionId(part.stop.id), part }];
      });
    }

    function sectionNow(open: readonly OpenPart[]): string | null {
      const free = readFreeSpan();
      const onLine = readIdOnLine(open.map((each) => each.id), free);
      if (onLine !== null) return open.find((each) => each.id === onLine)?.key ?? null;
      const top = open[0] && readSpan(open[0].id)?.top;
      return top !== undefined && top > readingLine(free) ? TOP : null;
    }

    function newEnds(open: readonly OpenPart[]): OpenPart[] {
      const free = readFreeSpan();
      return open.filter(({ key, id, part }) => {
        const bottom = (readSpan(sectionNextId(part.stop.id)) ?? readSpan(id))?.bottom;
        if (linesOfEnded.has(key) || latest.current.hidesCode(part)) return false;
        return bottom !== undefined && bottom > free.top && bottom <= free.bottom;
      });
    }

    function newlyRead(): string[] {
      return [...linesOfEnded].flatMap(([key, lines]) =>
        !sentAsRead.has(key) && isReadToEnd({ lines, seconds: clock.seconds(key), endSeen: true }) ? [key] : [],
      );
    }

    function seeEndsThatStay(before: readonly OpenPart[]): void {
      const stay = canRead() ? newEnds(openParts()).filter(({ key }) => before.some((each) => each.key === key)) : [];
      for (const { key, part } of stay) {
        clock.endSeen(key);
        linesOfEnded.set(key, latest.current.linesOf(part));
      }
      if (stay.length > 0 || sectionLeft) send();
    }

    function send(keepalive = false): void {
      sectionLeft = false;
      const ready = newlyRead();
      const items = clock.take();
      const grouped = new Set(latest.current.parts.map(keyOf));
      const sentKeys = new Set<string>();
      const sections = items.flatMap((item): TimeRequest["sections"] => {
        const first = firstOf.get(item.section);
        if (first === undefined) return [];
        const endSeen = item.endSeen && grouped.has(item.section);
        sentKeys.add(item.section);
        return [{ first, seconds: item.seconds, endSeen }];
      });
      if (sections.length === 0) return;
      const addedRead = ready.filter((key) => sentKeys.has(key));
      for (const key of addedRead) sentAsRead.add(key);
      const turn = ++asked;
      const sent = api.time(id, sections, keepalive).then(
        (reading) => {
          if (stopped || turn < answered) return;
          answered = turn;
          latest.current.onAnswer(reading);
        },
        () => {
          for (const key of addedRead) sentAsRead.delete(key);
          clock.giveBack(items);
          if (!stopped) latest.current.onFailure();
        },
      );
      inFlight.current = Promise.all([inFlight.current, sent]);
    }

    function step(): void {
      const open = canRead() ? openParts() : [];
      const before = section;
      section = sectionNow(open);
      const at = latest.current.now();
      if (section === null) clock.pause(at);
      else {
        clock.resume(at);
        clock.input(at, section);
      }
      sectionLeft ||= section !== before;
      const ends = newEnds(open);
      if (ends.length > 0) {
        endFrame ??= requestAnimationFrame(() => {
          endFrame = null;
          seeEndsThatStay(ends);
        });
      } else if (sectionLeft || newlyRead().length > 0) send();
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
      if (endFrame !== null) cancelAnimationFrame(endFrame);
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
