import { z } from "zod";
import type { Effort } from "./model.js";
import type { UnitView } from "./views.js";

export const PROVIDERS = ["claude", "codex", "antigravity"] as const;
export type Provider = (typeof PROVIDERS)[number];

export const PROVIDER_NAMES: Readonly<Record<Provider, string>> = {
  claude: "Claude",
  codex: "Codex",
  antigravity: "Antigravity",
};

export const ACCESSES = ["plan", "key"] as const;
export type Access = (typeof ACCESSES)[number];

export const WriterChoice = z
  .strictObject({
    provider: z.enum(PROVIDERS),
    access: z.enum(ACCESSES),
    model: z
      .string()
      .regex(/^(?!sk-)[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/)
      .nullable(),
  })
  .refine(({ provider, model }) => model !== null || provider === "claude", "a model is needed");
export type WriterChoice = z.infer<typeof WriterChoice>;
export type WriterPair = `${Provider}:${Access}`;

export interface ModelChoice {
  readonly id: string | null;
  readonly label: string;
  readonly efforts: readonly Effort[];
}

export type AccessView = {
  readonly access: Access;
  readonly goesTo: string;
  readonly paidBy: string;
} & (
  | { readonly ready: true; readonly models: readonly ModelChoice[] }
  | { readonly ready: false; readonly why: string }
);

export interface ProviderView {
  readonly provider: Provider;
  readonly name: string;
  readonly keptTool: string | null;
  readonly accesses: readonly AccessView[];
}

export interface WritersView {
  readonly choice: WriterChoice;
  readonly chosen: boolean;
  readonly confirmed: readonly WriterPair[];
  readonly providers: readonly ProviderView[];
}

export const WriterRequest = z.strictObject({ ref: z.string(), choice: WriterChoice, confirmed: z.boolean() });
export type WriterRequest = z.infer<typeof WriterRequest>;

export interface WritersSaved {
  readonly writers: WritersView;
  readonly view: UnitView;
}

export const WRITER_REFUSALS = ["route_off", "not_ready", "needs_confirmation", "unknown_model"] as const;
export type WriterRefusal = (typeof WRITER_REFUSALS)[number];
