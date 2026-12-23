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
export const withdrawn = { ...base, ...part, type: "mark_withdrawn" };
export const questionAsked = { ...base, ...part, type: "question_asked", scope: "file", turn: 2 };
export const closed = { ...base, type: "unit_closed", endState: "can_explain", prs: [7], parts: [keyOf(part)] };

export const overridden = { ...base, type: "depth_overridden", depth: "Skim", reason: "generated file" };

const card = "errors-swallowed-failure";
const area = "retries";
const rule = "swallowed-failure";
const earlier = {
  unit: "octo/widgets#5",
  pr: 5,
  path: "src/fetch.ts",
  contentHash: "00112233445566aa",
  occurrence: 0,
  commit: "999fff",
  range: { start: 3, count: 2 },
};

function onPart<const Type extends string, Extra extends object>(type: Type, extra: Extra) {
  return { ...base, ...part, type, ...extra };
}

export const matched = onPart("card_matched", { card, rule, label: "Confirmed" });
export const cardShown = onPart("card_shown", {
  card,
  cardVersion: 1,
  rule,
  label: "Possible",
  meeting: 1,
  view: "full",
  why: "new",
});
export const guessed = onPart("card_guessed", { card, words: "the error is lost" });
export const areaOffered = onPart("prompt_offered", { prompt: "area", area });
export const cardOffered = onPart("prompt_offered", { prompt: "card", card, meeting: 2 });
export const areaAnswered = onPart("prompt_answered", {
  prompt: "area",
  area,
  words: "it retries a failed call",
  earlier: null,
  earlierMissing: null,
});
export const cardAnswered = onPart("prompt_answered", {
  prompt: "card",
  card,
  meeting: 2,
  words: "both drop the error",
  earlier,
  earlierMissing: null,
});
export const areaSkipped = onPart("prompt_skipped", { prompt: "area", area });
export const cardSkipped = onPart("prompt_skipped", { prompt: "card", card, meeting: 3 });
export const cardSelfMarked = onPart("card_self_marked", {
  card,
  cardVersion: 1,
  meeting: 2,
  points: { a: true, b: false },
});
export const cardNotApplicable = onPart("card_not_applicable", { card, rule });

export const cardEvents = [
  matched,
  cardShown,
  guessed,
  areaOffered,
  cardOffered,
  areaAnswered,
  cardAnswered,
  areaSkipped,
  cardSkipped,
  cardSelfMarked,
  cardNotApplicable,
];

export const allEvents = [
  { ...base, type: "unit_opened", prs: [7] },
  shown,
  ...cardEvents,
  answered,
  selfMarked,
  skipped,
  notApplicable,
  withdrawn,
  questionAsked,
  overridden,
  closed,
];
