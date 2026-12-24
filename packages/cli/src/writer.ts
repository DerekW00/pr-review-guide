import type { Access, AccessView, Effort, PrRef, Provider, TokenUsage, WriterChoice } from "@prg/core";
import type { ModelClient } from "./model-client.js";
import { liveRouteFor, LiveRouteOff, type LiveRoute, type Settings } from "./settings.js";

export interface Destination {
  readonly goesTo: string;
  readonly paidBy: string;
}

export interface Writer extends Destination {
  readonly choice: WriterChoice;
  readonly model: string;
  readonly askEffort: Effort;
  readonly guideEffort: Effort;
}

export interface CurrentWriter {
  readonly writer: Writer;
  readonly chosen: boolean;
}

export interface AccessOptions {
  readonly again: boolean;
  readonly settings: Settings;
}

export interface ProviderKit {
  readonly provider: Provider;
  readonly name: string;
  readonly keptTool: string | null;
  destination(access: Access): Promise<Destination>;
  access(access: Access, options: AccessOptions): Promise<AccessView>;
  client(onUsage: (usage: TokenUsage) => void): ModelClient;
}

const CLAUDE: Readonly<Record<LiveRoute, Destination & { readonly access: Access }>> = {
  cli: { access: "plan", goesTo: "Anthropic, through your Claude Code sign-in", paidBy: "your Claude Code sign-in" },
  api: { access: "key", goesTo: "Anthropic", paidBy: "your Claude API key or profile" },
};

export function routeOf(access: Access): LiveRoute {
  return access === "plan" ? "cli" : "api";
}

export async function writerFor(configDir: string, settings: Settings, ref: PrRef): Promise<CurrentWriter> {
  const route = liveRouteFor(settings, ref);
  if (route === null) throw new LiveRouteOff(configDir, ref);
  const { access, ...destination } = CLAUDE[route];
  const { id: model, askEffort, guideEffort } = settings.model;
  const choice: WriterChoice = { provider: "claude", access, model: null };
  return { writer: { choice, model, askEffort, guideEffort, ...destination }, chosen: false };
}
