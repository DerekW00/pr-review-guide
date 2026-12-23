import type { StudySettings } from "@prg/core";
import { z } from "zod";
import type { Settings } from "./settings.js";

export const studyFields = {
  study: z
    .strictObject({
      items: z.int().min(1).max(10).optional(),
      cases: z.enum(["on", "off"]).optional(),
    })
    .optional(),
};

export function studyOf({ study }: Settings): StudySettings {
  return { items: study?.items ?? 5, cases: study?.cases !== "off" };
}
