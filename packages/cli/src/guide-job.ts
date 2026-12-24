import type { GuideFrame } from "@prg/core";

type Write = (signal: AbortSignal) => AsyncIterable<GuideFrame>;

export interface GuideJob {
  readonly unit: string;
  readonly settled: Promise<void>;
  running(): boolean;
  follow(signal: AbortSignal): AsyncGenerator<GuideFrame>;
  stop(): void;
}

export function startGuideJob(unit: string, write: Write): GuideJob {
  const stopper = new AbortController();
  const readers = new Set<() => void>();
  const frames: GuideFrame[] = [];
  let failure: { readonly error: unknown } | null = null;
  let ended = false;

  function wake(): void {
    for (const reader of [...readers]) reader();
  }

  function end(): void {
    ended = true;
    wake();
  }

  async function run(): Promise<void> {
    try {
      for await (const frame of write(stopper.signal)) {
        if (ended) continue;
        frames.push(frame);
        wake();
      }
    } catch (error) {
      if (!ended) failure = { error };
    } finally {
      end();
    }
  }

  function change(signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        readers.delete(done);
        signal.removeEventListener("abort", done);
        resolve();
      };
      readers.add(done);
      signal.addEventListener("abort", done, { once: true });
    });
  }

  return {
    unit,
    settled: run(),
    running: () => !ended,
    async *follow(signal) {
      const [first] = frames;
      if (first && frames.length > 1) yield first;
      let at = Math.max(0, frames.length - 1);
      while (!signal.aborted) {
        const frame = frames[at];
        if (frame) {
          at += 1;
          yield frame;
        } else if (!ended) {
          await change(signal);
        } else {
          if (failure) throw failure.error;
          return;
        }
      }
    },
    stop() {
      if (ended) return;
      frames.push({ type: "stopped" });
      end();
      stopper.abort();
    },
  };
}
