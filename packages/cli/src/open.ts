import type { PrRef } from "@prg/core";
import { UserError } from "./errors.js";
import { createModelDesk } from "./model-desk.js";
import { keepPageToken, readPageToken } from "./page-token.js";
import { providerKits } from "./provider-kits.js";
import { startServer, type RunningServer } from "./server.js";
import { noRecordLocation, readSettings, recordDirFor, settingsPath } from "./settings.js";
import { readStaticFiles } from "./static-files.js";
import type { StudyDesk } from "./study-desk.js";
import type { Workbench } from "./workbench.js";
import { sweepRuns } from "./writer-run.js";
import type { Kits } from "./writer.js";
import { createWritersDesk } from "./writers-desk.js";

export function pageUrl({ origin, token }: Pick<RunningServer, "origin" | "token">, ref: PrRef | null, screen?: "study"): string {
  const unit = ref ? `&unit=${encodeURIComponent(`${ref.owner}/${ref.repo}#${ref.number}`)}` : "";
  return `${origin}/#token=${token}${unit}${screen ? `&${screen}` : ""}`;
}

function noPort(configDir: string): UserError {
  return new UserError(`"port" is not set in ${settingsPath(configDir)}. A page that stays on needs a fixed port.`);
}

export async function servedUrl(configDir: string, ref: PrRef | null, screen?: "study"): Promise<string> {
  const { port } = await readSettings(configDir);
  if (port === undefined) throw noPort(configDir);
  const token = await readPageToken(configDir);
  if (token === null) throw new UserError("prg serve has not run yet. Start it first.");
  return pageUrl({ origin: `http://127.0.0.1:${port}`, token }, ref, screen);
}

export async function openServer({
  workbench,
  webDir,
  configDir,
  ref,
  study,
  screen,
  now = () => new Date(),
  keepToken = false,
  kits = providerKits(configDir),
}: {
  workbench: Workbench;
  webDir: string;
  configDir: string;
  ref: PrRef | null;
  study?: StudyDesk;
  screen?: "study";
  now?: () => Date;
  keepToken?: boolean;
  kits?: Kits;
}): Promise<{ url: string; server: RunningServer }> {
  const files = await readStaticFiles(webDir);
  if (!files.has("/")) throw new UserError("The page is not built. Run: pnpm build");
  const settings = await readSettings(configDir);
  if (ref && recordDirFor(settings, ref) === null) {
    throw noRecordLocation(configDir, ref);
  }
  if (keepToken && settings.port === undefined) throw noPort(configDir);
  await sweepRuns();
  const parts = { workbench, configDir, now, kits };
  const server = await startServer(
    workbench,
    files,
    study,
    settings.port,
    createModelDesk(parts),
    createWritersDesk(parts),
    keepToken ? await keepPageToken(configDir) : undefined,
  );
  return { url: pageUrl(server, ref, screen), server };
}
