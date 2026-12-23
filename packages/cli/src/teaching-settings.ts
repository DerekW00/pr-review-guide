import type { Teaching } from "@prg/core";
import { z } from "zod";
import type { Settings } from "./settings.js";

const onOff = z.enum(["on", "off"]);
const days = z.int().min(1).max(365);

export const teachingFields = {
  preset: z.enum(["ship", "learn", "study"]).optional(),
  teaching: onOff.optional(),
  promptCap: z.int().min(0).max(10).optional(),
  gapDays: z.tuple([days, days]).optional(),
  guess: onOff.optional(),
  activeCards: z.array(z.string().regex(/\S/)).optional(),
};

type Preset = NonNullable<Settings["preset"]>;

const PRESETS: Readonly<Record<Preset, Omit<Teaching, "activeCards">>> = {
  ship: { teaching: false, promptCap: 0, gapDays: [3, 7], guess: false },
  learn: { teaching: true, promptCap: 2, gapDays: [3, 7], guess: true },
  study: { teaching: true, promptCap: 4, gapDays: [3, 7], guess: true },
};

export function teachingOf(settings: Settings): Teaching {
  const preset = PRESETS[settings.preset ?? "learn"];
  return {
    teaching: settings.teaching ? settings.teaching === "on" : preset.teaching,
    promptCap: settings.promptCap ?? preset.promptCap,
    gapDays: settings.gapDays ?? preset.gapDays,
    guess: settings.guess ? settings.guess === "on" : preset.guess,
    activeCards: settings.activeCards ?? [],
  };
}
