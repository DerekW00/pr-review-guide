import { randomBytes } from "node:crypto";
import { ASK_LIMITS, type AskContext } from "@prg/core";
import type { ModelTurn } from "./model-client.js";
import { ModelFailure } from "./model-failure.js";

const THREADS = 20;
const IDLE_MS = 30 * 60_000;

export interface AskThread {
  readonly about: string;
  readonly context: AskContext;
  readonly text: string;
  readonly turns: readonly ModelTurn[];
}

interface HeldThread extends AskThread {
  readonly usedAt: number;
}

export interface AskThreads {
  create(): string;
  find(id: string, about: string): AskThread;
  hold(id: string, thread: AskThread): void;
}

export function askedTurns({ turns }: AskThread): number {
  return turns.filter((turn) => turn.role === "user").length;
}

export function createAskThreads(now: () => Date): AskThreads {
  const held = new Map<string, HeldThread>();

  function dropIdle(): void {
    for (const [id, { usedAt }] of held) if (now().getTime() - usedAt > IDLE_MS) held.delete(id);
  }

  return {
    create: () => randomBytes(16).toString("base64url"),

    find(id, about) {
      dropIdle();
      const thread = held.get(id);
      if (!thread || thread.about !== about || askedTurns(thread) >= ASK_LIMITS.turns) {
        throw new ModelFailure("thread_ended");
      }
      return thread;
    },

    hold(id, thread) {
      dropIdle();
      held.delete(id);
      held.set(id, { ...thread, usedAt: now().getTime() });
      const [oldest] = held.keys();
      if (held.size > THREADS && oldest !== undefined) held.delete(oldest);
    },
  };
}
