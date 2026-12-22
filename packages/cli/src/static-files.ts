import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { isMissingFile } from "./errors.js";

export type StaticFiles = ReadonlyMap<string, { body: Buffer; type: string }>;

const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

export async function readStaticFiles(dir: string): Promise<StaticFiles> {
  const files = new Map<string, { body: Buffer; type: string }>();
  async function walk(folder: string, prefix: string): Promise<void> {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      const key = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) await walk(path, key);
      else if (entry.isFile()) {
        const type = TYPES[extname(entry.name)] ?? "application/octet-stream";
        files.set(key, { body: await readFile(path), type });
      }
    }
  }
  try {
    await walk(dir, "");
  } catch (error) {
    if (!isMissingFile(error)) throw error;
  }
  const index = files.get("/index.html");
  if (index) files.set("/", index);
  return files;
}
