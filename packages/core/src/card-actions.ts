import { z } from "zod";
import { guessWords, ownerWords } from "./record.js";

const name = z.string().min(1);

export const CardAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("open_card"), card: name }),
  z.strictObject({ action: z.literal("guess"), card: name, words: guessWords }),
  z.strictObject({ action: z.literal("answer_area"), area: name, words: ownerWords }),
  z.strictObject({ action: z.literal("answer_card"), card: name, words: ownerWords }),
  z.strictObject({ action: z.literal("skip_area"), area: name }),
  z.strictObject({ action: z.literal("skip_card"), card: name }),
  z.strictObject({ action: z.literal("self_mark"), card: name, ticked: z.array(name) }),
  z.strictObject({ action: z.literal("card_not_applicable"), card: name }),
]);
export type CardAction = z.infer<typeof CardAction>;
