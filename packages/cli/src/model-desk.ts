import { createHmac, randomBytes } from "node:crypto";
import { MODEL_KEY_LENGTH, refKey, type AskRequest, type GuideSource } from "@prg/core";
import { createLiveAsk } from "./live-ask.js";
import { createLiveGuide } from "./live-guide.js";
import { createLiveModel, type LiveModel } from "./live-model.js";
import { ModelFailure } from "./model-failure.js";
import type { ModelDesk } from "./server.js";
import type { Workbench } from "./workbench.js";
import type { Kits } from "./writer.js";

interface ModelDeskOptions {
  readonly workbench: Workbench;
  readonly configDir: string;
  readonly now: () => Date;
  readonly kits: Kits;
}

export interface DeskParts extends ModelDeskOptions {
  readonly live: LiveModel;
  blockKey(source: GuideSource): string;
}

const QUESTIONS_AT_ONCE = 3;

function oneForEachPlace(answer: ModelDesk["ask"]): ModelDesk["ask"] {
  const running = new Set<string>();
  return async function* (ref, request, signal) {
    const place = placeOf(refKey(ref), request);
    if (running.has(place) || running.size >= QUESTIONS_AT_ONCE) throw new ModelFailure("busy");
    running.add(place);
    try {
      yield* answer(ref, request, signal);
    } finally {
      running.delete(place);
    }
  };
}

function placeOf(ref: string, { part: { pr, path, contentHash, occurrence } }: AskRequest): string {
  return JSON.stringify([ref, pr, path, contentHash, occurrence]);
}

export function createModelDesk(options: ModelDeskOptions): ModelDesk {
  const secret = randomBytes(32);
  const parts: DeskParts = {
    ...options,
    live: createLiveModel(options.configDir, options.now, options.kits),
    blockKey: ({ unit, commits }) =>
      createHmac("sha256", secret).update(JSON.stringify([unit, commits])).digest("hex").slice(0, MODEL_KEY_LENGTH),
  };
  return { ask: oneForEachPlace(createLiveAsk(parts)), ...createLiveGuide(parts) };
}
