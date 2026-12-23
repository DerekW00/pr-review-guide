import { z } from "zod";
import { CardAction } from "./card-actions.js";
import { ownerWords } from "./record.js";

const name = z.string().min(1);
const session = { session: name };
const item = { ...session, item: z.int().nonnegative() };

export const StudyAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("start") }),
  z.strictObject({ action: z.literal("show"), ...item }),
  z.strictObject({ action: z.literal("skip_item"), ...item }),
  z.strictObject({ action: z.literal("step"), ...item, step: CardAction }),
  z.strictObject({ action: z.literal("answer_case"), ...item, words: ownerWords }),
  z.strictObject({ action: z.literal("mark_case"), ...item, ticked: z.array(name) }),
  z.strictObject({ action: z.literal("end"), ...session }),
]);
export type StudyAction = z.infer<typeof StudyAction>;
