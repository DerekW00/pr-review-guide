import { z } from "zod";
import { ownerWords, PartKey, partRange } from "./record.js";

const name = z.string().min(1);
const index = z.int().nonnegative();

export const StudyItem = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("own"),
    card: name,
    meeting: z.literal([1, 2, 3]),
    rule: name,
    label: z.enum(["Confirmed", "Likely"]),
    unit: name,
    commit: name,
    part: PartKey,
    range: partRange,
    why: z.enum(["due", "shipped", "new"]),
    reason: name,
  }),
  z.strictObject({ kind: z.literal("case"), case: name, card: name, reason: name }),
]);
export type StudyItem = z.infer<typeof StudyItem>;
export type StudyOwnItem = Extract<StudyItem, { kind: "own" }>;
export type StudyCaseItem = Extract<StudyItem, { kind: "case" }>;

export const SKIP_CAUSES = ["owner", "unread", "gone", "changed"] as const;
export type SkipCause = (typeof SKIP_CAUSES)[number];

const sessionFields = { at: z.iso.datetime({ offset: true }), session: name };
const caseFields = { ...sessionFields, item: index, case: name, card: name, commit: name };

export const StudyEvent = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("study_started"), ...sessionFields, items: z.array(StudyItem).min(1).max(10) }),
  z.strictObject({
    type: z.literal("study_item_skipped"),
    ...sessionFields,
    item: index,
    cause: z.enum(SKIP_CAUSES),
  }),
  z.strictObject({ type: z.literal("case_answered"), ...caseFields, words: ownerWords }),
  z.strictObject({ type: z.literal("case_skipped"), ...caseFields }),
  z.strictObject({
    type: z.literal("case_self_marked"),
    ...caseFields,
    cardVersion: z.int().positive(),
    points: z.record(name, z.boolean()),
  }),
  z.strictObject({ type: z.literal("study_ended"), ...sessionFields }),
]);
export type StudyEvent = z.infer<typeof StudyEvent>;
