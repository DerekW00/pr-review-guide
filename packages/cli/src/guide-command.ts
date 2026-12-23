import { readFile } from "node:fs/promises";
import { checkGuide, Guide, plainLine, renderGuideExport, type PrRef } from "@prg/core";
import { parseRef } from "./args.js";
import { UserError } from "./errors.js";
import { writeGuide } from "./guide-store.js";
import type { Workbench } from "./workbench.js";

function refused(problems: readonly string[]): UserError {
  const count = problems.length === 1 ? "1 problem" : `${problems.length} problems`;
  return new UserError([`Guide refused, ${count}:`, ...problems.map((each) => `- ${plainLine(each)}`)].join("\n"));
}

async function readGuideFile(file: string): Promise<Guide> {
  let source: string;
  try {
    source = await readFile(file, "utf8");
  } catch {
    throw new UserError(`cannot read guide file ${file}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch {
    throw new UserError(`guide file ${file} is not JSON`);
  }
  const result = Guide.safeParse(json);
  if (result.success) return result.data;
  throw refused(result.error.issues.map(({ path, message }) => `${path.map(String).join(".") || "file"}: ${message}`));
}

export async function exportGuide(workbench: Workbench, ref: PrRef): Promise<string> {
  return renderGuideExport(await workbench.guideSource(ref));
}

export async function importGuide(workbench: Workbench, configDir: string, file: string): Promise<string> {
  const guide = await readGuideFile(file);
  const ref = parseRef(guide.unit);
  if (!ref) throw refused(["unit: not owner/repo#number"]);
  const result = checkGuide(guide, await workbench.guideSource(ref));
  if (!result.ok) throw refused(result.problems);
  await writeGuide(configDir, result.stored);
  return `Guide stored for ${result.stored.unit}.`;
}
