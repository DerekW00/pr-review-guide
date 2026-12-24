import { refKey, tokenTotal, type PrRef, type TokenUsage } from "@prg/core";
import { createCliClient } from "./cli-client.js";
import { createModelClient, type ModelEvent, type ModelRequest } from "./model-client.js";
import { ModelFailure } from "./model-failure.js";
import { appendUsage, usageToday } from "./model-usage.js";
import { liveSettings, type Settings } from "./settings.js";

interface RunningCall {
  usage: TokenUsage | null;
}

export interface LiveRequest extends ModelRequest {
  confirm(): Promise<void>;
}

export interface LiveModel {
  call(request: LiveRequest, signal: AbortSignal): AsyncIterable<ModelEvent>;
  check(ref: PrRef): Promise<Settings>;
}

export function createLiveModel(configDir: string, now: () => Date): LiveModel {
  const running = new Set<RunningCall>();

  async function check(ref: PrRef): Promise<Settings> {
    const settings = await liveSettings(configDir, ref);
    const { tokens, limit } = await usageToday(configDir, settings.model.dailyTokens, now());
    const reported = [...running].reduce((sum, { usage }) => sum + (usage ? tokenTotal(usage) : 0), 0);
    if (tokens + reported >= limit) throw new ModelFailure("daily_limit");
    return settings;
  }

  async function settle(call: RunningCall): Promise<void> {
    if (!running.has(call)) return;
    try {
      if (call.usage) await appendUsage(configDir, now(), call.usage);
    } finally {
      running.delete(call);
    }
  }

  async function* call(request: LiveRequest, signal: AbortSignal): AsyncGenerator<ModelEvent> {
    const { ref, writer } = request.source;
    const others = request.turns.filter((turn) => turn.role === "assistant" && refKey(turn.replay.ref) !== refKey(ref));
    if (others.length > 0) throw new Error("a turn of another pull request");
    await request.confirm();
    await check(ref);
    const mine: RunningCall = { usage: null };
    running.add(mine);
    try {
      const createClient = writer.choice.access === "plan" ? createCliClient : createModelClient;
      const client = createClient(configDir, (usage) => {
        mine.usage = usage;
      });
      for await (const event of client.call(request, signal)) {
        if (event.type === "end") await settle(mine);
        if (signal.aborted) return;
        yield event;
      }
    } finally {
      await settle(mine);
    }
  }

  return { check, call };
}
