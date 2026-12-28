import { z } from "zod";
import type { GuideSource } from "./guide-source.js";
import { StopKind } from "./guide.js";
import { DEPTHS } from "./types.js";

const cite = z.strictObject({ hunk: z.string(), line: z.number(), quote: z.string() });

export const WireGuide = z.strictObject({
  summary: z.string(),
  why: z.string().nullable(),
  stops: z.array(
    z.strictObject({
      title: z.string(),
      kind: StopKind,
      reason: z.string(),
      cite,
      answer: cite,
      look: z.string(),
      says: z.string(),
      hunks: z.array(z.string()),
    }),
  ),
  concepts: z.array(
    z.strictObject({
      name: z.string(),
      explains: z.string(),
      here: z.strictObject({ text: z.string(), cite }),
      question: z.string(),
      points: z.array(z.string()),
    }),
  ),
  context: z.array(z.strictObject({ text: z.string(), cite: cite.nullable() })),
  question: z.string(),
  answer: z.strictObject({ text: z.string(), cite }),
  raiseDepth: z.strictObject({ depth: z.enum(DEPTHS), reason: z.string(), cite }).nullable(),
});
export type WireGuide = z.infer<typeof WireGuide>;

export function fromWire(wire: unknown, { unit, commits }: GuideSource): unknown {
  if (typeof wire !== "object" || wire === null) return wire;
  const filled = { ...wire, unit, commits };
  if (!("raiseDepth" in filled) || filled.raiseDepth !== null) return filled;
  const { raiseDepth: _, ...rest } = filled;
  return rest;
}
