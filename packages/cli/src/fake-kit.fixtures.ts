import type { Access, AccessView, ModelChoice, Provider, TokenUsage } from "@prg/core";
import { textReplay, type ModelEvent, type ModelRequest } from "./model-client.js";
import type { Destination, ProviderKit } from "./writer.js";

export const USED: TokenUsage = { input: 100, cacheRead: 20, cacheWrite: 0, output: 30 };

export const MODELS: readonly ModelChoice[] = [
  { id: "model-large", label: "Large", efforts: ["low", "high"] },
  { id: "model-small", label: "Small", efforts: [] },
];

export type Script = (request: ModelRequest, onUsage: (usage: TokenUsage) => void) => AsyncIterable<ModelEvent>;

export interface FakeKit extends ProviderKit {
  readonly calls: ModelRequest[];
  readonly checks: { readonly access: Access; readonly again: boolean }[];
  answer(...scripts: Script[]): void;
  states: Record<Access, () => Promise<AccessView>>;
}

export function says(text: string, model = "model-large"): Script {
  return async function* ({ source }, onUsage) {
    yield { type: "start", usage: { ...USED, output: null }, host: null };
    yield { type: "text", text };
    onUsage(USED);
    yield { type: "end", stop: "end_turn", model, text, usage: USED, replay: textReplay(source.ref, text) };
  };
}

export function breaks(error: Error, billed: boolean): Script {
  return async function* () {
    if (billed) yield { type: "start", usage: { ...USED, output: null }, host: null };
    throw error;
  };
}

export function fakeKit(provider: Provider, name: string, models: readonly ModelChoice[] = MODELS): FakeKit {
  const calls: ModelRequest[] = [];
  const checks: { access: Access; again: boolean }[] = [];
  let queue: Script[] = [];
  const to = (access: Access): Destination => ({ goesTo: `${name} Company by ${access}`, paidBy: `your ${name} ${access}` });
  const ready = (access: Access) => async (): Promise<AccessView> => ({ access, ...to(access), ready: true, models });
  const kit: FakeKit = {
    provider,
    name,
    keptTool: null,
    calls,
    checks,
    states: { plan: ready("plan"), key: ready("key") },
    answer: (...scripts) => void (queue = scripts),
    destination: async (access) => to(access),
    access(access, { again }) {
      checks.push({ access, again });
      return kit.states[access]();
    },
    client: (onUsage) => ({
      async *call(request) {
        calls.push(request);
        const script = queue.shift();
        if (!script) throw new Error("no answer was prepared");
        yield* script(request, onUsage);
      },
    }),
  };
  return kit;
}
