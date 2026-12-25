import type { EndState } from "./types.js";

export const END_STATE_LABELS: Readonly<Record<EndState, string>> = {
  can_explain: "I can explain this",
  open_gaps: "I have open gaps",
  need_person: "I need another person",
  not_read_closely: "shipped, not read closely",
};

