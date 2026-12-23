import { z } from "zod";
import { overrideReason, PartKey } from "./record.js";
import { DEPTHS, END_STATES } from "./types.js";

const mark = z.enum(["explained", "gap", "skip", "not_applicable"]);

function allDiffer(parts: readonly PartKey[]): boolean {
  const keys = parts.map(({ pr, path, contentHash, occurrence }) => JSON.stringify([pr, path, contentHash, occurrence]));
  return new Set(keys).size === keys.length;
}

const parts = z.array(PartKey).min(1).refine(allDiffer);

export const UnitAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("opened") }),
  z.strictObject({ action: z.literal("shown"), pr: z.number().int().positive(), stopId: z.string().min(1) }),
  z.strictObject({ action: z.literal("mark"), part: PartKey, mark }),
  z.strictObject({ action: z.literal("mark_parts"), parts, mark }),
  z.strictObject({ action: z.literal("withdraw"), parts }),
  z.strictObject({ action: z.literal("override"), depth: z.enum(DEPTHS), reason: overrideReason }),
  z.strictObject({ action: z.literal("close"), endState: z.enum(END_STATES) }),
  z.strictObject({ action: z.literal("refresh") }),
  z.strictObject({ action: z.literal("guide_shown"), stopId: z.string().min(1) }),
]);
export type UnitAction = z.infer<typeof UnitAction>;
