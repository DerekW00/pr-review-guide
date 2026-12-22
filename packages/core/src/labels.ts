import type { EndState } from "./types.js";

export const END_STATE_LABELS: Readonly<Record<EndState, string>> = {
  can_explain: "I can explain this",
  open_gaps: "I have open gaps",
  need_person: "I need another person",
  not_read_closely: "shipped, not read closely",
};

export const WAYS_OUT = ["later", "ask another person", 'end it as "shipped, not read closely"'] as const;
