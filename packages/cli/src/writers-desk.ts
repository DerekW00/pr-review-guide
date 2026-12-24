import {
  ACCESSES,
  type Access,
  type AccessView,
  type PrRef,
  type WriterChoice,
  type WriterRefusal,
  type WritersSaved,
  type WritersView,
} from "@prg/core";
import { UserError } from "./errors.js";
import { liveRouteFor, LiveRouteOff, liveSettings, type LiveRoute, type Settings } from "./settings.js";
import type { Workbench } from "./workbench.js";
import { defaultChoice, type Kits, type ProviderKit } from "./writer.js";
import { changeWriter, pairOf, readWriter } from "./writers-store.js";

const KEPT_MS = 60_000;
const NO_CHECK = "prg could not check this writer on the machine where it runs. The other writers still work.";

interface WritersDeskOptions {
  readonly workbench: Workbench;
  readonly configDir: string;
  readonly now: () => Date;
  readonly kits: Kits;
}

export interface WritersDesk {
  view(ref: PrRef, again: boolean): Promise<WritersView>;
  save(ref: PrRef, choice: WriterChoice, confirmed: boolean): Promise<WritersSaved>;
}

interface Checked {
  readonly at: number;
  readonly view: Promise<AccessView>;
}

export class WriterRefused extends UserError {
  constructor(
    readonly code: WriterRefusal,
    message: string,
  ) {
    super(message);
  }

  view(): { readonly code: WriterRefusal; readonly error: string } {
    return { code: this.code, error: this.message };
  }
}

async function unchecked(kit: ProviderKit, access: Access): Promise<AccessView> {
  const unknown = { goesTo: kit.name, paidBy: "not known" };
  const { goesTo, paidBy } = await kit.destination(access).catch(() => unknown);
  return { access, goesTo, paidBy, ready: false, why: NO_CHECK };
}

export function createWritersDesk({ workbench, configDir, now, kits }: WritersDeskOptions): WritersDesk {
  const kept = new Map<string, Checked>();

  function check(kit: ProviderKit, access: Access, settings: Settings, again: boolean): Promise<AccessView> {
    const key = JSON.stringify([kit.provider, access, settings.model.id]);
    const at = now().getTime();
    const earlier = kept.get(key);
    if (!again && earlier && Math.abs(at - earlier.at) < KEPT_MS) return earlier.view;
    const ask = async () => kit.access(access, { again, settings });
    const view: Promise<AccessView> = ask().catch(() => {
      if (kept.get(key)?.view === view) kept.delete(key);
      return unchecked(kit, access);
    });
    kept.set(key, { at, view });
    return view;
  }

  async function routed(ref: PrRef): Promise<{ readonly settings: Settings; readonly route: LiveRoute }> {
    const settings = await liveSettings(configDir, ref);
    const route = liveRouteFor(settings, ref);
    if (route === null) throw new LiveRouteOff(configDir, ref);
    return { settings, route };
  }

  async function view(ref: PrRef, again: boolean): Promise<WritersView> {
    const { settings, route } = await routed(ref);
    const providers = await Promise.all(
      kits.map(async (kit) => ({
        provider: kit.provider,
        name: kit.name,
        keptTool: kit.keptTool,
        accesses: await Promise.all(ACCESSES.map((access) => check(kit, access, settings, again))),
      })),
    );
    const entry = await readWriter(configDir, ref, route);
    return {
      choice: entry?.choice ?? defaultChoice(route),
      chosen: entry !== null,
      confirmed: entry?.confirmed ?? [],
      providers,
    };
  }

  async function save(ref: PrRef, choice: WriterChoice, confirmed: boolean): Promise<WritersSaved> {
    const { settings, route } = await routed(ref);
    const kit = kits.find((each) => each.provider === choice.provider);
    if (!kit) throw new WriterRefused("not_ready", "This version of prg cannot use this writer.");
    const access = await check(kit, choice.access, settings, false);
    if (!access.ready) throw new WriterRefused("not_ready", access.why);
    const model = access.models.find(({ id }) => id === choice.model);
    if (!model) throw new WriterRefused("unknown_model", `${kit.name} does not offer this model here. Choose another one.`);
    await workbench.act(ref, { action: "refresh" });
    const pair = pairOf(choice);
    await changeWriter(configDir, ref, route, (current) => {
      const earlier = current?.confirmed ?? [];
      const known = earlier.includes(pair);
      if (!known && !confirmed) {
        throw new WriterRefused("needs_confirmation", `Confirm first that code of ${ref.owner}/${ref.repo} may go to ${access.goesTo}.`);
      }
      return { choice, efforts: model.efforts, confirmed: known ? earlier : [...earlier, pair] };
    });
    return { writers: await view(ref, false), view: await workbench.act(ref, { action: "refresh" }) };
  }

  return { view, save };
}
