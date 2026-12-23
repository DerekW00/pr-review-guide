import { z } from "zod";
import type { GuideSource } from "./guide-source.js";
import { DEPTHS } from "./types.js";

const cite = z.strictObject({ hunk: z.string(), line: z.number(), quote: z.string() });

export const WireGuide = z.strictObject({
  stops: z.array(
    z.strictObject({ title: z.string(), reason: z.string(), cite, hunks: z.array(z.string()) }),
  ),
  context: z.array(z.strictObject({ text: z.string(), cite: cite.nullable() })),
  question: z.string(),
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
