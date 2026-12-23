import {
  checkGuide,
  fromWire,
  Guide,
  GUIDE_SYSTEM,
  modelSourceChars,
  plainLine,
  renderModelSource,
  WireGuide,
  type GuideFrame,
  type GuideSource,
  type LiveGuideRequest,
  type PrRef,
  type StoredGuide,
  type TokenUsage,
} from "@prg/core";
import { localIso } from "./clock.js";
import type { DeskParts } from "./model-desk.js";
import { apiSource, type ModelEvent, type ModelTurn } from "./model-client.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { usageToday } from "./model-usage.js";
import type { ModelDesk } from "./server.js";
import { apiSettings } from "./settings.js";

const MAX_TOKENS = 16_000;
const TRIES = 2;
const CUT_OFF = "the guide was cut off at the length limit of one answer";
const NOT_JSON = "the guide is not JSON";
const NOT_THE_SCHEMA = "the guide does not have the required fields";

type Ended = Extract<ModelEvent, { type: "end" }>;
type Read = { readonly stored: StoredGuide } | { readonly problems: readonly string[] };

function readGuide({ stop, text }: Ended, source: GuideSource): Read {
  if (stop === "max_tokens") return { problems: [CUT_OFF] };
  let wire: unknown;
  try {
    wire = JSON.parse(text);
  } catch {
    return { problems: [NOT_JSON] };
  }
  const guide = Guide.safeParse(fromWire(wire, source));
  if (guide.success) {
    const checked = checkGuide(guide.data, source);
    if (!checked.ok) return { problems: checked.problems };
    return stop === "schema_failed" ? { problems: [NOT_THE_SCHEMA] } : { stored: checked.stored };
  }
  const problems = guide.error.issues.map(({ code, path, message }) => {
    const said = code === "unrecognized_keys" ? "a field that the guide does not have" : message;
    return `${path.map(String).join(".") || "guide"}: ${said}`;
  });
  return { problems };
}

function retryText(problems: readonly string[]): string {
  return [
    "The check refused this guide:",
    ...problems.map((each) => `- ${each}`),
    "Write the whole guide again without these problems.",
  ].join("\n");
}

function added(a: TokenUsage | null, b: TokenUsage): TokenUsage {
  if (a === null) return b;
  return {
    input: a.input + b.input,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
    output: a.output === null || b.output === null ? null : a.output + b.output,
  };
}

export function createLiveGuide({ workbench, configDir, now, live, blockKey }: DeskParts): ModelDesk["guide"] {
  return async function* guide(
    ref: PrRef,
    { regenerate }: LiveGuideRequest,
    signal: AbortSignal,
  ): AsyncGenerator<GuideFrame> {
    const settings = await apiSettings(configDir, ref);
    const { id: model, guideEffort: effort, dailyTokens, maxContextChars } = settings.model;
    const today = () => usageToday(configDir, dailyTokens, now());
    const unit = await workbench.modelUnit(ref);
    const state = unit.guide?.state;
    if (!regenerate && (state === "open" || state === "closed")) {
      yield { type: "done", cached: true, model: null, usage: null, today: await today() };
      return;
    }
    const hunks = unit.source.hunks.length;
    const chars = modelSourceChars(unit.source, "all");
    if (chars > maxContextChars) throw new ModelFailure("too_large");
    const text = renderModelSource(unit.source, "all", blockKey(unit.source));
    const source = apiSource(settings, unit.ref, text, configDir);

    let turns: readonly ModelTurn[] = [];
    let usage: TokenUsage | null = null;
    let problems: readonly string[] = [];
    try {
      for (let tried = 1; tried <= TRIES; tried += 1) {
        let ended: Ended | null = null;
        let written = 0;
        const events = live.call(
          {
            kind: "guide",
            system: GUIDE_SYSTEM,
            source,
            turns,
            effort,
            maxTokens: MAX_TOKENS,
            json: WireGuide,
            confirm: unit.confirm,
          },
          signal,
        );
        for await (const event of events) {
          if (event.type === "end") ended = event;
          else if (event.type === "restart") written = 0;
          else if (event.type === "text") {
            written += event.text.length;
            yield { type: "progress", phase: "writing", chars: written };
          } else if (tried === 1) {
            yield { type: "sent", hunks, chars, model, effort, ...(event.host === null ? {} : { host: event.host }) };
          }
        }
        if (!ended) return;
        usage = added(usage, ended.usage);
        if (ended.stop === "refusal") throw new ModelFailure("model_refused");
        if (ended.stop === "other") throw new ModelFailure("api_error");

        yield { type: "progress", phase: "checking", chars: written };
        const read = readGuide(ended, unit.source);
        if ("stored" in read) {
          const origin = { route: "api", model: ended.model, at: localIso(now()) } as const;
          await unit.storeGuide({ ...read.stored, origin }, signal);
          if (signal.aborted) return;
          yield { type: "done", cached: false, model: ended.model, usage, today: await today() };
          return;
        }
        problems = read.problems.map(plainLine);
        if (tried === TRIES || ended.stop === "max_tokens" || ended.text.trim() === "") break;
        yield { type: "progress", phase: "retrying", chars: 0 };
        turns = [
          { role: "assistant", replay: ended.replay },
          { role: "user", text: retryText(problems) },
        ];
      }
      throw new ModelFailure("check_failed", undefined, problems);
    } catch (error) {
      if (usage === null || !(error instanceof ModelFailure || error instanceof ModelRefusal)) throw error;
      yield { type: "error", usage, ...error.view() };
    }
  };
}
