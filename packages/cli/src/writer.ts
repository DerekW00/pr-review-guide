import { isDeepStrictEqual } from "node:util";
import {
  EFFORTS,
  PROVIDER_NAMES,
  type Access,
  type AccessView,
  type Effort,
  type PrRef,
  type Provider,
  type TokenUsage,
  type WriterChoice,
  type WriterView,
} from "@prg/core";
import type { ModelClient } from "./model-client.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import { liveRouteFor, LiveRouteOff, type LiveRoute, type Settings } from "./settings.js";
import { changeWriter, pairOf, readWriter, type WriterEntry } from "./writers-store.js";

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

export type Kits = readonly ProviderKit[];

export function routeOf(access: Access): LiveRoute {
  return access === "plan" ? "cli" : "api";
}

export function defaultChoice(route: LiveRoute): WriterChoice {
  return { provider: "claude", access: route === "cli" ? "plan" : "key", model: null };
}

export function kitOf(kits: Kits, provider: Provider): ProviderKit {
  const kit = kits.find((each) => each.provider === provider);
  if (!kit) {
    throw new ModelRefusal("writer_not_ready", `This version of prg cannot use ${PROVIDER_NAMES[provider]}. Nothing was sent.`);
  }
  return kit;
}

function supported(wanted: Effort, efforts: readonly Effort[]): Effort {
  const known = EFFORTS.filter((each) => efforts.includes(each));
  const limit = EFFORTS.indexOf(wanted);
  return known.findLast((each) => EFFORTS.indexOf(each) <= limit) ?? known[0] ?? wanted;
}

async function destinationOf(kit: ProviderKit, access: Access): Promise<Destination> {
  try {
    return await kit.destination(access);
  } catch {
    throw new ModelFailure("writer_not_ready");
  }
}

async function currentWriter(
  settings: Settings,
  route: LiveRoute,
  kits: Kits,
  entry: WriterEntry | null,
): Promise<CurrentWriter> {
  const { choice, efforts } = entry ?? { choice: defaultChoice(route), efforts: [] };
  const { goesTo, paidBy } = await destinationOf(kitOf(kits, choice.provider), choice.access);
  const { id, askEffort, guideEffort } = settings.model;
  return {
    writer: {
      choice,
      model: choice.model ?? id,
      askEffort: supported(askEffort, efforts),
      guideEffort: supported(guideEffort, efforts),
      goesTo,
      paidBy,
    },
    chosen: entry !== null,
  };
}

export async function writerFor(
  configDir: string,
  settings: Settings,
  ref: PrRef,
  kits: Kits,
): Promise<CurrentWriter> {
  const route = liveRouteFor(settings, ref);
  if (route === null) throw new LiveRouteOff(configDir, ref);
  return currentWriter(settings, route, kits, await readWriter(configDir, ref, route));
}

export async function writerToShow(
  configDir: string,
  settings: Settings,
  ref: PrRef,
  kits: Kits,
): Promise<CurrentWriter | null> {
  const route = liveRouteFor(settings, ref);
  if (route === null) return null;
  const entry = await readWriter(configDir, ref, route).catch(() => null);
  return currentWriter(settings, route, kits, entry).catch(() => null);
}

export function writerView({ choice, paidBy }: Writer, chosen: boolean): WriterView {
  return { choice, name: PROVIDER_NAMES[choice.provider], paidBy, chosen };
}

export async function shownWriter(
  configDir: string,
  settings: Settings,
  ref: PrRef,
  kits: Kits,
  shown: WriterChoice,
): Promise<CurrentWriter> {
  const current = await writerFor(configDir, settings, ref, kits);
  if (!isDeepStrictEqual(current.writer.choice, shown)) throw new ModelFailure("writer_changed");
  return current;
}

export async function keepPressedWriter(
  configDir: string,
  settings: Settings,
  ref: PrRef,
  { choice }: Writer,
): Promise<void> {
  const route = liveRouteFor(settings, ref);
  if (route === null) throw new LiveRouteOff(configDir, ref);
  await changeWriter(configDir, ref, route, (current) => {
    if (current === null) return { choice, efforts: [], confirmed: [pairOf(choice)] };
    if (!isDeepStrictEqual(current.choice, choice)) throw new ModelFailure("writer_changed");
    return current;
  });
}
