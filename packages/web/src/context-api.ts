import type { CommandAnswer } from "@prg/core";
import { createSender } from "./api.js";

export interface ContextApi {
  context(id: string, again: boolean, signal: AbortSignal): Promise<CommandAnswer>;
}

export function createContextApi(token: string, fetcher: typeof fetch = fetch): ContextApi {
  const send = createSender(token, fetcher);
  return {
    context: async (id, again, signal) => {
      const path = `/api/unit/context?ref=${encodeURIComponent(id)}&again=${again ? 1 : 0}`;
      const answer: CommandAnswer = await (await send(path, undefined, signal)).json();
      return answer;
    },
  };
}
