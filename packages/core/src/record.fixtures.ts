export const base = { at: "2026-12-22T10:00:00Z", unit: "octo/widgets#7", commit: "aaa111" };

export const part = {
  pr: 7,
  path: "src/retry.ts",
  contentHash: "0123456789abcdef",
  occurrence: 0,
  range: { start: 10, count: 4 },
};

export function keyOf({ pr, path, contentHash, occurrence }: typeof part) {
  return { pr, path, contentHash, occurrence };
}

export const shown = { ...base, ...part, type: "stop_shown" };
export const answered = { ...base, ...part, type: "answered" };
export const selfMarked = { ...base, ...part, type: "self_marked", result: "explained" };
export const gap = { ...selfMarked, result: "gap" };
export const skipped = { ...base, ...part, type: "skipped" };
export const notApplicable = { ...base, ...part, type: "not_applicable" };
export const closed = { ...base, type: "unit_closed", endState: "can_explain", prs: [7], parts: [keyOf(part)] };

export const overridden = { ...base, type: "depth_overridden", depth: "Skim", reason: "generated file" };

export const allEvents = [
  { ...base, type: "unit_opened", prs: [7] },
  shown,
  { ...base, ...part, type: "card_shown" },
  { ...base, ...part, type: "prompt_offered" },
  answered,
  selfMarked,
  skipped,
  notApplicable,
  overridden,
  closed,
];
