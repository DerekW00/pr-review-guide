import type { StudyAction, StudyReply, StudyView } from "@prg/core";
import { createSender } from "./api.js";

export interface StudyApi {
  view(): Promise<StudyView>;
  act(action: StudyAction): Promise<StudyReply>;
}

export function createStudyApi(token: string, fetcher: typeof fetch = fetch): StudyApi {
  const send = createSender(token, fetcher);
  return {
    view: async () => (await (await send("/api/study")).json()) as StudyView,
    act: async (action) => (await (await send("/api/study/actions", { action })).json()) as StudyReply,
  };
}
