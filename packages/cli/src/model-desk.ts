import { createHmac, randomBytes } from "node:crypto";
import { MODEL_KEY_LENGTH, type GuideSource, type PrRef } from "@prg/core";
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

type Answer<Request, Frame> = (ref: PrRef, request: Request, signal: AbortSignal) => AsyncIterable<Frame>;

function oneAtATime<Request, Frame>(answer: Answer<Request, Frame>): Answer<Request, Frame> {
  let running = false;
  return async function* (ref, request, signal) {
    if (running) throw new ModelFailure("busy");
    running = true;
    try {
      yield* answer(ref, request, signal);
    } finally {
      running = false;
    }
  };
}

export function createModelDesk(options: ModelDeskOptions): ModelDesk {
  const secret = randomBytes(32);
  const parts: DeskParts = {
    ...options,
    live: createLiveModel(options.configDir, options.now, options.kits),
    blockKey: ({ unit, commits }) =>
      createHmac("sha256", secret).update(JSON.stringify([unit, commits])).digest("hex").slice(0, MODEL_KEY_LENGTH),
  };
  return { ask: oneAtATime(createLiveAsk(parts)), ...createLiveGuide(parts) };
}
