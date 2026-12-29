import { z } from "zod";
import type { CiteView } from "./guide-view.js";
import { PartKey } from "./record.js";
import { WriterChoice } from "./writer.js";

export const ASK_LIMITS = { question: 2000, turns: 8, sentence: 1000 } as const;

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export const Effort = z.enum(EFFORTS);
export type Effort = z.infer<typeof Effort>;

export const AskScope = z.enum(["hunk", "file", "unit"]);
export type AskScope = z.infer<typeof AskScope>;

export const AskRequest = z.strictObject({
  ref: z.string(),
  thread: z
    .string()
    .regex(/^[\w-]{22}$/)
    .nullable(),
  part: PartKey,
  scope: AskScope,
  question: z.string().regex(/\S/).max(ASK_LIMITS.question),
  writer: WriterChoice,
});
export type AskRequest = z.infer<typeof AskRequest>;

export const LiveGuideRequest = z.strictObject({
  ref: z.string(),
  regenerate: z.boolean(),
  automatic: z.boolean().optional(),
  writer: WriterChoice,
});
export type LiveGuideRequest = z.infer<typeof LiveGuideRequest>;

export const StopGuideRequest = z.strictObject({ ref: z.string() });

export interface TokenUsage {
  readonly input: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  readonly output: number | null;
}

export interface DayUsage {
  readonly tokens: number;
  readonly limit: number | null;
}

export interface WriterView {
  readonly choice: WriterChoice;
  readonly name: string;
  readonly paidBy: string;
  readonly chosen: boolean;
}

export interface ModelView {
  readonly writer: WriterView;
  readonly model: string;
  readonly askEffort: Effort;
  readonly guideEffort: Effort;
  readonly hunks: number;
  readonly chars: number;
  readonly maxContextChars: number;
  readonly today: DayUsage;
  readonly host?: string;
}

export const MODEL_ERRORS = [
  "route_off",
  "no_key",
  "key_refused",
  "daily_limit",
  "spend_cap",
  "rate_limited",
  "overloaded",
  "too_large",
  "busy",
  "thread_ended",
  "model_unknown",
  "request_refused",
  "model_refused",
  "check_failed",
  "moved",
  "writer_changed",
  "writer_not_ready",
  "timed_out",
  "network",
  "api_error",
] as const;
export type ModelErrorCode = (typeof MODEL_ERRORS)[number];

export interface ModelError {
  readonly code: ModelErrorCode;
  readonly error: string;
  readonly retryAfterSeconds?: number;
  readonly problems?: readonly string[];
}

export type ErrorFrame = {
  readonly type: "error";
  readonly usage: TokenUsage | null;
  readonly today?: DayUsage;
} & ModelError;

export const GUIDE_PHASES = ["waiting", "writing", "checking", "retrying"] as const;
export type GuidePhase = (typeof GUIDE_PHASES)[number];

export type AskFrame =
  | {
      readonly type: "sent";
      readonly thread: string;
      readonly turn: number;
      readonly scope: AskScope;
      readonly hunks: number;
      readonly listedOnly: number;
      readonly chars: number;
      readonly model: string;
      readonly effort: Effort;
      readonly host?: string;
    }
  | { readonly type: "hint" }
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "cite"; readonly cite: CiteView }
  | { readonly type: "bad_cite"; readonly raw: string }
  | { readonly type: "removed"; readonly reason: string }
  | {
      readonly type: "done";
      readonly end: "complete" | "cut_off";
      readonly model: string;
      readonly usage: TokenUsage;
      readonly today: DayUsage;
    }
  | ErrorFrame;

export type GuideFrame =
  | {
      readonly type: "joined";
      readonly writer: WriterView;
      readonly model: string;
      readonly effort: Effort;
      readonly host: string;
    }
  | {
      readonly type: "sent";
      readonly hunks: number;
      readonly chars: number;
      readonly model: string;
      readonly effort: Effort;
      readonly host?: string;
    }
  | { readonly type: "progress"; readonly phase: GuidePhase; readonly chars: number }
  | {
      readonly type: "done";
      readonly cached: boolean;
      readonly model: string | null;
      readonly usage: TokenUsage | null;
      readonly today: DayUsage;
    }
  | { readonly type: "stopped" }
  | ErrorFrame;
