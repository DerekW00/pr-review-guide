import { randomBytes } from "node:crypto";
import { mkdir, open, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isMissingFile, UserError } from "./errors.js";

const OWNER_ONLY = 0o600;
const OTHERS = 0o077;
const TOKEN = /^[\w-]{43}$/;

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function pageTokenPath(configDir: string): string {
  return join(configDir, "page-token");
}

export async function readPageToken(configDir: string): Promise<string | null> {
  const path = pageTokenPath(configDir);
  let file;
  try {
    file = await open(path, "r");
  } catch (error) {
    if (isMissingFile(error)) return null;
    throw new UserError(`${path} could not be read`, { cause: error });
  }
  try {
    const { mode } = await file.stat();
    if (process.platform !== "win32" && (mode & OTHERS) !== 0) {
      throw new UserError(`Other users can read ${path}. Delete it, then start prg serve again.`);
    }
    const token = (await file.readFile("utf8")).trim();
    if (!TOKEN.test(token)) throw new UserError(`${path} is damaged. Delete it, then start prg serve again.`);
    return token;
  } finally {
    await file.close();
  }
}

export async function keepPageToken(configDir: string): Promise<string> {
  const kept = await readPageToken(configDir);
  if (kept !== null) return kept;
  const token = newToken();
  await mkdir(configDir, { recursive: true });
  await writeFile(pageTokenPath(configDir), `${token}\n`, { flag: "wx", mode: OWNER_ONLY });
  return token;
}
