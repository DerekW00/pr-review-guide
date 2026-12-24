import { randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { jsonOf } from "./writer-run.js";
import { inTurn } from "./writers-store.js";

const OWNER_ONLY = 0o600;

const WriterChecks = z.record(z.string(), z.unknown()).catch({});
export type WriterChecks = Readonly<z.infer<typeof WriterChecks>>;

export function checksPath(configDir: string): string {
  return join(configDir, "writer-checks.json");
}

export async function readChecks(configDir: string): Promise<WriterChecks> {
  return WriterChecks.parse(jsonOf(await readFile(checksPath(configDir), "utf8").catch(() => "")));
}

export function changeChecks(configDir: string, change: (checks: WriterChecks) => WriterChecks): Promise<void> {
  const path = checksPath(configDir);
  return inTurn(path, async () => {
    const checks = change(await readChecks(configDir));
    const draft = `${path}.${randomUUID()}.tmp`;
    await mkdir(configDir, { recursive: true });
    try {
      await writeFile(draft, `${JSON.stringify(checks, null, 2)}\n`, { mode: OWNER_ONLY });
      await chmod(draft, OWNER_ONLY);
      await rename(draft, path);
    } finally {
      await rm(draft, { force: true });
    }
  });
}
