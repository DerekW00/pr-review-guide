import { refKey, tokenTotal, type Access, type ModelErrorCode, type PrRef, type TokenUsage } from "@prg/core";
import { UserError } from "./errors.js";
import { replayText, type ModelEvent, type ModelRequest } from "./model-client.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { appendUsage, usageToday } from "./model-usage.js";
import { liveSettings } from "./settings.js";
import { kitOf, type Kits } from "./writer.js";

const CHARS_PER_TOKEN = 4;
const NOT_BILLED: ReadonlySet<ModelErrorCode> = new Set([
  "route_off",
  "no_key",
  "key_refused",
  "spend_cap",
  "rate_limited",
  "overloaded",
  "model_unknown",
  "request_refused",
  "writer_not_ready",
  "writer_changed",
  "moved",
]);

interface RunningCall {
  readonly access: Access;
  usage: TokenUsage | null;
}

export interface LiveRequest extends ModelRequest {
  confirm(): Promise<void>;
}

export interface LiveModel {
  call(request: LiveRequest, signal: AbortSignal): AsyncIterable<ModelEvent>;
  check(ref: PrRef, access: Access): Promise<void>;
}

function estimateOf({ system, source, turns }: ModelRequest): TokenUsage {
  const said = turns.map((turn) => (turn.role === "user" ? turn.text : replayText(turn.replay)));
  const chars = [system, source.text, ...said].reduce((sum, each) => sum + each.length, 0);
  return { input: Math.ceil(chars / CHARS_PER_TOKEN), cacheRead: 0, cacheWrite: 0, output: null };
}

function wasRefused(error: unknown): boolean {
  if (error instanceof ModelFailure || error instanceof ModelRefusal) return NOT_BILLED.has(error.code);
  return error instanceof UserError;
}

export function createLiveModel(configDir: string, now: () => Date, kits: Kits): LiveModel {
  const running = new Set<RunningCall>();

  async function check(ref: PrRef, access: Access): Promise<void> {
    const { dailyTokens } = (await liveSettings(configDir, ref)).model;
    const { tokens, limit } = await usageToday(configDir, dailyTokens, now());
    if (limit === null) return;
    const paid = [...running].filter((each) => each.access === "key");
    const reported = paid.reduce((sum, { usage }) => sum + (usage ? tokenTotal(usage) : 0), 0);
    if (limit === 0 || (access === "key" && tokens + reported >= limit)) throw new ModelFailure("daily_limit");
  }

  async function settle(call: RunningCall): Promise<void> {
    if (!running.has(call)) return;
    try {
      if (call.usage) await appendUsage(configDir, now(), { ...call.usage, access: call.access });
    } finally {
      running.delete(call);
    }
  }

  async function admit(request: LiveRequest): Promise<RunningCall> {
    const { ref, writer } = request.source;
    const { access } = writer.choice;
    const call: RunningCall = { access, usage: null };
    await check(ref, access);
    if (access === "key") call.usage = estimateOf(request);
    running.add(call);
    return call;
  }

  async function* call(request: LiveRequest, signal: AbortSignal): AsyncGenerator<ModelEvent> {
    const { ref, writer } = request.source;
    const others = request.turns.filter((turn) => turn.role === "assistant" && refKey(turn.replay.ref) !== refKey(ref));
    if (others.length > 0) throw new Error("a turn of another pull request");
    const kit = kitOf(kits, writer.choice.provider);
    await request.confirm();
    if (signal.aborted) return;
    const mine = await admit(request);
    let answered = false;
    try {
      if (signal.aborted) {
        mine.usage = null;
        return;
      }
      const client = kit.client((usage) => {
        answered = true;
        mine.usage = usage;
      });
      for await (const event of client.call(request, signal)) {
        answered = true;
        if (event.type === "end") await settle(mine);
        if (signal.aborted) return;
        yield event;
      }
    } catch (error) {
      const unsent = !answered && wasRefused(error);
      if (unsent) mine.usage = null;
      if (unsent && signal.aborted) return;
      throw error;
    } finally {
      await settle(mine);
    }
  }

  return { check, call };
}
