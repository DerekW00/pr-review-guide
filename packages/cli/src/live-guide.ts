import { isDeepStrictEqual } from "node:util";
import {
  addUsage,
  checkWrittenGuide,
  fromWire,
  Guide,
  GUIDE_LIMITS,
  GUIDE_OUTER_LIMITS,
  GUIDE_SYSTEM,
  modelSourceChars,
  plainLine,
  refKey,
  renderModelSource,
  WireGuide,
  type GuideFrame,
  type GuideLimits,
  type GuideSource,
  type LiveGuideRequest,
  type PrRef,
  type StoredGuide,
  type TokenUsage,
} from "@prg/core";
import type { z } from "zod";
import { localIso } from "./clock.js";
import { startGuideJob, type GuideJob } from "./guide-job.js";
import { appendStart, wasStarted } from "./guide-starts.js";
import type { DeskParts } from "./model-desk.js";
import { liveSource, type ModelEvent, type ModelTurn } from "./model-client.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { usageToday } from "./model-usage.js";
import type { ModelDesk } from "./server.js";
import { liveSettings, type Settings } from "./settings.js";
import type { ModelUnit } from "./workbench.js";
import { keepPressedWriter, routeOf, shownWriter, writerView, type Writer } from "./writer.js";

const MAX_TOKENS = 32_000;
const TRIES = 2;
const CUT_OFF = "the guide was cut off at the length limit of one answer";
const NOT_JSON = "the guide is not JSON";
const BROKE_OFF = "The last guide for these commits ended with an error. Nothing was stored.";
export const STARTED_BEFORE =
  "prg already asked for a guide for these commits, and there is no usable guide here. It does not ask again by itself.";

function notPressed({ owner, repo }: PrRef): string {
  return `Nothing is sent until you press the button. After that, prg starts guides for ${owner}/${repo} by itself.`;
}

type Ended = Extract<ModelEvent, { type: "end" }>;
interface Written {
  readonly stored: StoredGuide;
  readonly model: string;
}
type Read = { readonly stored: StoredGuide } | { readonly problems: readonly string[] };

function fieldProblems({ issues }: z.ZodError): string[] {
  return issues.map(({ code, path, message }) => {
    const said = code === "unrecognized_keys" ? "a field that the guide does not have" : message;
    return `${path.map(String).join(".") || "guide"}: ${said}`;
  });
}

function readGuide({ stop, text }: Ended, source: GuideSource, limits: GuideLimits): Read {
  if (stop === "max_tokens") return { problems: [CUT_OFF] };
  let wire: unknown;
  try {
    wire = JSON.parse(text);
  } catch {
    return { problems: [NOT_JSON] };
  }
  const guide = Guide.safeParse(fromWire(wire, source));
  if (!guide.success) return { problems: fieldProblems(guide.error) };
  const written = WireGuide.safeParse(wire);
  if (!written.success) return { problems: fieldProblems(written.error) };
  const checked = checkWrittenGuide(guide.data, source, limits);
  return checked.ok ? { stored: checked.stored } : { problems: checked.problems };
}

function retryText(problems: readonly string[]): string {
  return [
    "The check refused this guide:",
    ...problems.map((each) => `- ${each}`),
    "Write the whole guide again without these problems.",
  ].join("\n");
}

interface Asked {
  readonly ref: string;
  readonly left: AbortController;
}

const GUIDES_AT_ONCE = 3;

interface WriterJob extends GuideJob {
  readonly writer: Writer;
  readonly followed: Set<string>;
}

interface Unfinished {
  readonly commits: string;
  readonly frame: Extract<GuideFrame, { type: "error" | "stopped" }>;
}

function joinedFrame(writer: Writer): GuideFrame {
  const { model, guideEffort: effort, goesTo: host } = writer;
  return { type: "joined", writer: writerView(writer, true), model, effort, host };
}

function mayBeBilled(error: unknown): error is ModelFailure | ModelRefusal {
  if (error instanceof ModelFailure && error.mayBeBilled) return true;
  return (error instanceof ModelFailure || error instanceof ModelRefusal) && error.code === "timed_out";
}

function isModelError(error: unknown): error is ModelFailure | ModelRefusal {
  return error instanceof ModelFailure || error instanceof ModelRefusal;
}

function aborted(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
}

export function createLiveGuide({
  workbench,
  configDir,
  now,
  kits,
  live,
  blockKey,
}: DeskParts): Pick<ModelDesk, "guide" | "stopGuide" | "close"> {
  const asking = new Set<Asked>();
  const unfinished = new Map<string, Unfinished>();
  const jobs = new Map<string, WriterJob>();
  let settled = 0;

  async function* write(
    unit: ModelUnit,
    settings: Settings,
    writer: Writer,
    signal: AbortSignal,
  ): AsyncGenerator<GuideFrame> {
    const { dailyTokens } = settings.model;
    const { model, guideEffort: effort } = writer;
    const today = () => usageToday(configDir, dailyTokens, now());
    const hunks = unit.source.hunks.length;
    const chars = modelSourceChars(unit.source, "all");
    const text = renderModelSource(unit.source, "all", blockKey(unit.source));
    const source = liveSource(settings, unit.ref, text, configDir, writer);

    let turns: readonly ModelTurn[] = [];
    let usage: TokenUsage | null = null;
    let problems: readonly string[] = [];
    let sent = false;
    let tooLong: Written | null = null;

    async function* tries(): AsyncGenerator<GuideFrame, Written | null> {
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
          } else if (!sent) {
            sent = true;
            yield { type: "sent", hunks, chars, model, effort, host: writer.goesTo };
          }
        }
        if (!ended) return null;
        usage = addUsage(usage, ended.usage);
        if (ended.stop === "refusal") throw new ModelFailure("model_refused");
        if (ended.stop === "other") throw new ModelFailure("api_error");

        yield { type: "progress", phase: "checking", chars: written };
        const read = readGuide(ended, unit.source, tried === TRIES ? GUIDE_OUTER_LIMITS : GUIDE_LIMITS);
        if ("stored" in read) return { stored: read.stored, model: ended.model };
        problems = read.problems.map(plainLine);
        const wider = readGuide(ended, unit.source, GUIDE_OUTER_LIMITS);
        if ("stored" in wider) tooLong = { stored: wider.stored, model: ended.model };
        if (tried === TRIES || ended.stop === "max_tokens" || ended.text.trim() === "") break;
        yield { type: "progress", phase: "retrying", chars: 0 };
        turns = [
          { role: "assistant", replay: ended.replay },
          { role: "user", text: retryText(problems) },
        ];
      }
      throw new ModelFailure("check_failed", undefined, problems);
    }

    async function* usable(): AsyncGenerator<GuideFrame, Written | null> {
      try {
        return yield* tries();
      } catch (error) {
        if (tooLong === null || !isModelError(error)) throw error;
        return tooLong;
      }
    }

    try {
      const written = yield* usable();
      if (written === null || signal.aborted) return;
      const { stored, model: writtenBy } = written;
      const { provider, access } = writer.choice;
      const origin = { route: routeOf(access), model: writtenBy, at: localIso(now()), provider, access };
      await unit.storeGuide({ ...stored, origin }, signal);
      if (signal.aborted) return;
      yield { type: "done", cached: false, model: writtenBy, usage, today: await today() };
    } catch (error) {
      if (!sent || !isModelError(error)) throw error;
      yield { type: "error", usage, today: await today(), ...error.view() };
    }
  }

  async function* remember(unit: string, commits: string, frames: AsyncIterable<GuideFrame>, signal: AbortSignal) {
    unfinished.delete(unit);
    signal.addEventListener("abort", () => unfinished.set(unit, { commits, frame: { type: "stopped" } }));
    let sent = false;
    await appendStart(configDir, now(), { unit, commits, state: "started" });
    try {
      for await (const frame of frames) {
        if (frame.type === "sent") sent = true;
        if (frame.type === "error" && !signal.aborted) unfinished.set(unit, { commits, frame });
        yield frame;
      }
    } catch (error) {
      const unclear = mayBeBilled(error) ? error.view() : null;
      const frame = { type: "error", usage: null, ...(unclear ?? { code: "api_error", error: BROKE_OFF }) } as const;
      const maybeBilled = sent || unclear !== null;
      if (maybeBilled && !signal.aborted) unfinished.set(unit, { commits, frame });
      if (!maybeBilled && !signal.aborted) await appendStart(configDir, now(), { unit, commits, state: "not_sent" });
      throw error;
    }
  }

  function isFull(id: string): boolean {
    return jobs.has(id) || jobs.size >= GUIDES_AT_ONCE;
  }

  function start(unit: ModelUnit, settings: Settings, writer: Writer): WriterJob {
    const { unit: id, commits } = unit.source;
    const running = startGuideJob(id, (signal) =>
      remember(id, JSON.stringify(commits), write(unit, settings, writer, signal), signal),
    );
    const started = { ...running, writer, followed: new Set<string>() };
    jobs.set(id, started);
    void started.settled.then(() => {
      settled += 1;
      jobs.delete(id);
    });
    return started;
  }

  async function* answer(
    ref: PrRef,
    { regenerate, automatic = false, writer: shown }: LiveGuideRequest,
    signal: AbortSignal,
  ): AsyncGenerator<GuideFrame> {
    let waited = false;
    while (!signal.aborted) {
      const before = settled;
      await liveSettings(configDir, ref);
      const unit = await workbench.modelUnit(ref);
      if (signal.aborted) return;
      const settings = await liveSettings(configDir, ref);
      const { dailyTokens, maxContextChars } = settings.model;
      const today = () => usageToday(configDir, dailyTokens, now());
      const { writer, chosen } = await shownWriter(configDir, settings, ref, kits, shown);
      if (!chosen && automatic) throw new ModelRefusal("writer_not_ready", notPressed(ref));
      if (!chosen) await keepPressedWriter(configDir, settings, ref, writer);
      if (signal.aborted) return;
      if (before !== settled) continue;
      const id = unit.source.unit;
      const joined = jobs.get(id);
      if (joined?.running()) {
        joined.followed.add(refKey(ref));
        if (!isDeepStrictEqual(joined.writer.choice, writer.choice)) yield joinedFrame(joined.writer);
        yield* joined.follow(signal);
        return;
      }
      if (!regenerate && unit.guide?.state === "open") {
        yield { type: "done", cached: true, model: null, usage: null, today: await today() };
        return;
      }
      const kept = unfinished.get(id);
      const commits = JSON.stringify(unit.source.commits);
      if (automatic && kept?.commits === commits) {
        yield kept.frame.type === "error" ? { ...kept.frame, today: await today() } : kept.frame;
        return;
      }
      if (automatic && !isFull(id)) {
        const startedBefore = await wasStarted(configDir, id, commits);
        if (isFull(id) || before !== settled) continue;
        if (startedBefore) {
          yield { type: "error", usage: null, code: "api_error", error: STARTED_BEFORE, today: await today() };
          return;
        }
      }
      if (modelSourceChars(unit.source, "all") > maxContextChars) throw new ModelFailure("too_large");
      if (!isFull(id)) {
        const started = start(unit, settings, writer);
        started.followed.add(refKey(ref));
        yield* started.follow(signal);
        return;
      }
      if (!waited) yield { type: "progress", phase: "waiting", chars: 0 };
      waited = true;
      await Promise.race([...[...jobs.values()].map((each) => each.settled), aborted(signal)]);
    }
  }

  return {
    async *guide(ref, request, signal) {
      const asked: Asked = { ref: refKey(ref), left: new AbortController() };
      asking.add(asked);
      let last: GuideFrame | null = null;
      try {
        for await (const frame of answer(ref, request, AbortSignal.any([signal, asked.left.signal]))) {
          last = frame;
          yield frame;
        }
        if (asked.left.signal.aborted && last?.type !== "stopped") yield { type: "stopped" };
      } finally {
        asking.delete(asked);
      }
    },
    stopGuide(ref) {
      const wanted = refKey(ref);
      for (const job of jobs.values()) if (job.followed.has(wanted)) job.stop();
      for (const asked of asking) if (asked.ref === wanted) asked.left.abort();
    },
    async close() {
      for (const { left } of asking) left.abort();
      const active = [...jobs.values()];
      for (const job of active) job.stop();
      await Promise.allSettled(active.map((job) => job.settled));
    },
  };
}
