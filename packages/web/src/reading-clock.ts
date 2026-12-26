const GAP_LIMIT_MS = 120_000;
const SECONDS_PER_ITEM = 600;
const ITEMS_PER_SEND = 50;

export interface SectionTime {
  readonly section: string;
  readonly seconds: number;
  readonly endSeen: boolean;
}

export interface ReadingClock {
  input(at: number, section: string): void;
  pause(at: number): void;
  resume(at: number): void;
  endSeen(section: string): void;
  seconds(section: string): number;
  take(): SectionTime[];
  giveBack(items: readonly SectionTime[]): void;
}

export function createReadingClock(): ReadingClock {
  const unsent = new Map<string, number>();
  const counted = new Map<string, number>();
  const ended = new Set<string>();
  let current: string | null = null;
  let since: number | null = null;
  let paused = false;

  function add(section: string, ms: number): void {
    const sum = (unsent.get(section) ?? 0) + ms;
    unsent.delete(section);
    unsent.set(section, sum);
  }

  function closeGap(at: number): void {
    if (current === null || since === null) return;
    const ms = Math.min(Math.max(at - since, 0), GAP_LIMIT_MS);
    add(current, ms);
    counted.set(current, (counted.get(current) ?? 0) + ms);
  }

  return {
    input(at, section) {
      if (!paused) {
        closeGap(at);
        since = at;
      }
      current = section;
    },
    pause(at) {
      if (paused) return;
      closeGap(at);
      paused = true;
      since = null;
    },
    resume(at) {
      if (!paused) return;
      paused = false;
      since = at;
    },
    endSeen(section) {
      ended.add(section);
    },
    seconds(section) {
      return Math.floor((counted.get(section) ?? 0) / 1000);
    },
    take() {
      const items: SectionTime[] = [];
      for (const [section, ms] of unsent) {
        if (items.length === ITEMS_PER_SEND) break;
        const seconds = Math.min(Math.floor(ms / 1000), SECONDS_PER_ITEM);
        if (seconds === 0) continue;
        items.push({ section, seconds, endSeen: ended.has(section) });
        unsent.set(section, ms - seconds * 1000);
      }
      return items;
    },
    giveBack(items) {
      const newer = [...unsent];
      unsent.clear();
      for (const { section, seconds, endSeen } of items) {
        add(section, seconds * 1000);
        if (endSeen) ended.add(section);
      }
      for (const [section, ms] of newer) add(section, ms);
    },
  };
}
