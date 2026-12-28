import {
  anchorHunk,
  ASK_SYSTEM,
  askContext,
  askText,
  citeFilter,
  renderModelSource,
  type AskFrame,
  type AskRequest,
  type PrRef,
  type WriterChoice,
} from "@prg/core";
import { askNotes, placeNote } from "./ask-notes.js";
import { askedTurns, createAskThreads, type AskThread } from "./ask-threads.js";
import type { DeskParts } from "./model-desk.js";
import { liveSource, type ModelTurn } from "./model-client.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { usageToday } from "./model-usage.js";
import type { ModelDesk } from "./server.js";
import { liveSettings } from "./settings.js";
import { PART_CHANGED, type ModelUnit } from "./workbench.js";
import { shownWriter } from "./writer.js";

const MAX_TOKENS = 8000;
const TAKEN_BACK = "another model took over here, and the unfinished part above is not part of the answer";

function writerKey({ provider, access, model }: WriterChoice): readonly unknown[] {
  return [provider, access, model];
}

function aboutOf({ version }: ModelUnit, { part, scope, writer }: AskRequest): string {
  const { pr, path, contentHash, occurrence } = part;
  return JSON.stringify([version, pr, path, contentHash, occurrence, scope, writerKey(writer)]);
}

export function createLiveAsk({ workbench, configDir, now, kits, live, blockKey }: DeskParts): ModelDesk["ask"] {
  const threads = createAskThreads(now);

  function threadFor(unit: ModelUnit, request: AskRequest, maxChars: number): AskThread {
    const about = aboutOf(unit, request);
    if (request.thread !== null) {
      const thread = threads.find(request.thread, about);
      if (thread.context.chars > maxChars) throw new ModelFailure("thread_ended");
      return thread;
    }
    const context = askContext(unit.source, request.part, request.scope, maxChars);
    if (!context) throw new ModelFailure("too_large");
    return { about, context, text: renderModelSource(unit.source, context, blockKey(unit.source)), turns: [] };
  }

  return async function* ask(ref: PrRef, request: AskRequest, signal: AbortSignal): AsyncGenerator<AskFrame> {
    await liveSettings(configDir, ref);
    const unit = await workbench.modelUnit(ref);
    const settings = await liveSettings(configDir, ref);
    const { dailyTokens, maxContextChars } = settings.model;
    const { writer } = await shownWriter(configDir, settings, ref, kits, request.writer);
    const { model, askEffort: effort } = writer;
    await live.check(ref, writer.choice.access);
    const anchor = anchorHunk(unit.source, request.part);
    if (!anchor) throw new ModelRefusal("moved", PART_CHANGED);
    if (signal.aborted) return;
    const { thread, scope, turn, notes } = await unit.asked(request.part, (moment) => {
      const thread = threadFor(unit, request, maxContextChars);
      return { thread, scope: thread.context.scope, turn: askedTurns(thread) + 1, notes: [placeNote(anchor.id), ...askNotes(moment)] };
    });
    const { sent, listedOnly, chars } = thread.context;
    const asked: ModelTurn = { role: "user", text: askText(notes, request.question) };
    const source = liveSource(settings, unit.ref, thread.text, configDir, writer);

    const id = request.thread ?? threads.create();
    const turns = [...thread.turns, asked];
    let filter = citeFilter(sent);
    let shown = false;
    let latest = thread;
    let kept = request.thread !== null;
    try {
      const events = live.call(
        {
          kind: "ask",
          system: ASK_SYSTEM,
          source,
          turns,
          effort,
          maxTokens: MAX_TOKENS,
          json: null,
          confirm: unit.confirm,
        },
        signal,
      );
      for await (const event of events) {
        switch (event.type) {
          case "start":
            kept = true;
            yield {
              type: "sent",
              thread: id,
              turn,
              scope,
              hunks: sent.length,
              listedOnly: listedOnly.length,
              chars,
              model,
              effort,
              host: writer.goesTo,
            };
            break;
          case "text":
            for (const frame of filter.push(event.text)) {
              shown = true;
              yield frame;
            }
            break;
          case "restart":
            filter = citeFilter(sent);
            if (shown) yield { type: "removed", reason: TAKEN_BACK };
            shown = false;
            break;
          case "end": {
            yield* filter.end();
            const { stop, usage } = event;
            if (stop !== "end_turn" && stop !== "max_tokens") {
              const failure = new ModelFailure(stop === "refusal" ? "model_refused" : "api_error");
              yield { type: "error", usage, today: await usageToday(configDir, dailyTokens, now()), ...failure.view() };
              return;
            }
            const today = await usageToday(configDir, dailyTokens, now());
            if (signal.aborted) return;
            if (stop === "end_turn") {
              latest = { ...thread, turns: [...turns, { role: "assistant", replay: event.replay }] };
            }
            yield { type: "done", end: stop === "end_turn" ? "complete" : "cut_off", model: event.model, usage, today };
          }
        }
      }
    } catch (error) {
      yield* filter.end();
      throw error;
    } finally {
      if (kept) threads.hold(id, latest);
    }
  };
}
