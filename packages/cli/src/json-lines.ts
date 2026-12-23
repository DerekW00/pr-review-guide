import { mkdir, open, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { UserError } from "./errors.js";

export async function readJsonLines<T>(path: string, what: string, parse: (value: unknown) => T): Promise<T[]> {
  let source: string;
  try {
    source = await readFile(path, "utf8");
  } catch (error) {
    throw new UserError(`cannot read ${what} ${path}`, { cause: error });
  }
  return source.split("\n").flatMap((line, index) => {
    if (line.trim() === "") return [];
    try {
      return [parse(JSON.parse(line))];
    } catch {
      throw new UserError(`${what} ${path}, line ${index + 1} is broken. Fix it by hand.`);
    }
  });
}

const writing = new Map<string, Promise<void>>();

export async function appendJsonLines(path: string, values: readonly unknown[], mode?: number): Promise<void> {
  const append = () => appendOnce(path, values, mode);
  const appended = (writing.get(path) ?? Promise.resolve()).then(append, append);
  writing.set(path, appended);
  try {
    await appended;
  } finally {
    if (writing.get(path) === appended) writing.delete(path);
  }
}

async function appendOnce(path: string, values: readonly unknown[], mode: number | undefined): Promise<void> {
  const lines = values.map((value) => `${JSON.stringify(value)}\n`).join("");
  await mkdir(dirname(path), { recursive: true });
  const file = await open(path, "a+", mode);
  try {
    if (mode !== undefined) await file.chmod(mode);
    const { size } = await file.stat();
    const last = Buffer.from("\n");
    if (size > 0) await file.read(last, 0, 1, size - 1);
    try {
      await file.appendFile(last.toString() === "\n" ? lines : `\n${lines}`);
    } catch (error) {
      await file.truncate(size);
      throw error;
    }
  } finally {
    await file.close();
  }
}
