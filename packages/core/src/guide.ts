import { z } from "zod";
import { PartKey } from "./record.js";
import { DEPTHS } from "./types.js";
import { ACCESSES, PROVIDERS } from "./writer.js";

export const GUIDE_LIMITS = {
  title: 50,
  reason: 150,
  look: 140,
  says: 220,
  summary: 280,
  why: 200,
  stops: 30,
  context: 3,
  contextText: 170,
  hereText: 170,
  closingQuestion: 130,
  closingAnswer: 260,
  raiseReason: 120,
  concepts: 3,
  conceptName: 50,
  explains: 380,
  conceptQuestion: 130,
  fewestPoints: 2,
  points: 3,
  point: 110,
} as const;

export type GuideLimits = Readonly<Record<keyof typeof GUIDE_LIMITS, number>>;

export const GUIDE_OUTER_LIMITS: GuideLimits = {
  title: 80,
  reason: 500,
  look: 240,
  says: 400,
  summary: 600,
  why: 400,
  stops: 30,
  context: 6,
  contextText: 300,
  hereText: 300,
  closingQuestion: 300,
  closingAnswer: 500,
  raiseReason: 300,
  concepts: 3,
  conceptName: 60,
  explains: 700,
  conceptQuestion: 240,
  fewestPoints: 2,
  points: 4,
  point: 160,
};

const text = z.string().regex(/\S/);
const positive = z.int().positive();
const hunkId = z.string().regex(/^h[1-9]\d*$/);
const depth = z.enum(DEPTHS);
const commits = z.array(z.strictObject({ pr: positive, commit: text }));

export const Cite = z.strictObject({ hunk: hunkId, line: positive, quote: text });
export type Cite = z.infer<typeof Cite>;

export const StopKind = z.enum(["core", "supporting"]);
export type StopKind = z.infer<typeof StopKind>;

const stopText = { title: text, kind: StopKind.optional(), reason: text, look: text.optional(), says: text.optional() };
const conceptText = { name: text, explains: text, question: text, points: z.array(text) };

export const Guide = z.strictObject({
  unit: text,
  commits,
  summary: text.optional(),
  why: text.nullable().optional(),
  stops: z
    .array(z.strictObject({ ...stopText, cite: Cite, answer: Cite.optional(), hunks: z.array(hunkId).min(1) }))
    .min(1),
  concepts: z.array(z.strictObject({ ...conceptText, here: z.strictObject({ text, cite: Cite }) })).optional(),
  context: z.array(z.strictObject({ text, cite: Cite.nullable() })),
  question: text,
  answer: z.strictObject({ text, cite: Cite }).optional(),
  raiseDepth: z
    .strictObject({ depth, reason: text, cite: Cite })
    .nullable()
    .transform((v) => v ?? undefined)
    .optional(),
});
export type Guide = z.infer<typeof Guide>;

export const StoredCite = z.strictObject({ part: PartKey, line: positive });
export type StoredCite = z.infer<typeof StoredCite>;

export const GuideOrigin = z.strictObject({
  route: z.enum(["agent", "api", "cli"]),
  model: text.nullable(),
  at: z.iso.datetime({ offset: true }),
  provider: z.enum(PROVIDERS).optional(),
  access: z.enum(ACCESSES).optional(),
});
export type GuideOrigin = z.infer<typeof GuideOrigin>;

export const StoredGuide = z.strictObject({
  unit: text,
  commits,
  summary: text.optional(),
  why: text.nullable().optional(),
  stops: z.array(
    z.strictObject({ ...stopText, cite: StoredCite, answer: StoredCite.optional(), hunks: z.array(PartKey) }),
  ),
  concepts: z.array(z.strictObject({ ...conceptText, here: z.strictObject({ text, cite: StoredCite }) })).optional(),
  context: z.array(z.strictObject({ text, cite: StoredCite.nullable() })),
  question: text,
  answer: z.strictObject({ text, cite: StoredCite }).optional(),
  raiseDepth: z.strictObject({ depth, reason: text, cite: StoredCite }).nullable(),
  origin: GuideOrigin.optional(),
});
export type StoredGuide = z.infer<typeof StoredGuide>;

export type StoredGuideRead = StoredGuide | "unreadable" | null;
