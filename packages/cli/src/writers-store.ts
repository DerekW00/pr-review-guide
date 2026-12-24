import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { ACCESSES, Effort, PROVIDERS, WriterChoice, type PrRef, type WriterPair } from "@prg/core";
import { z } from "zod";
import { isMissingFile, UserError } from "./errors.js";
import { ModelRefusal } from "./model-failure.js";
import { LIVE_ROUTES, type LiveRoute } from "./settings.js";

const OWNER_ONLY = 0o600;

const Pair = z.templateLiteral([z.enum(PROVIDERS), ":", z.enum(ACCESSES)]);

const WriterEntry = z
  .strictObject({
    route: z.enum(LIVE_ROUTES),
    choice: WriterChoice,
    efforts: z.array(Effort).readonly(),
    confirmed: z.array(Pair).readonly(),
  })
  .refine(({ choice, confirmed }) => confirmed.includes(pairOf(choice)), "the choice is not confirmed");
export type WriterEntry = Readonly<z.infer<typeof WriterEntry>>;

const WritersFile = z.strictObject({
  version: z.literal(1),
  repositories: z.record(
    z.string().refine((name) => name === name.toLowerCase(), "not in lower case"),
    WriterEntry,
  ),
});
type Repositories = Readonly<z.infer<typeof WritersFile>["repositories"]>;

export type WriterChange = (current: WriterEntry | null) => Omit<WriterEntry, "route">;

export function pairOf({ provider, access }: WriterChoice): WriterPair {
  return `${provider}:${access}`;
}

export function writersPath(configDir: string): string {
  return join(configDir, "writers.json");
}

function nameOf({ owner, repo }: PrRef): string {
  return `${owner}/${repo}`.toLowerCase();
}

async function readRepositories(configDir: string): Promise<Repositories> {
  const path = writersPath(configDir);
  try {
    return WritersFile.parse(JSON.parse(await readFile(path, "utf8"))).repositories;
  } catch (error) {
    if (isMissingFile(error)) return {};
    throw new ModelRefusal(
      "writer_not_ready",
      `prg cannot read ${path}, so it makes no model call. Delete the file, then choose the writer on the page again.`,
    );
  }
}

async function writeRepositories(configDir: string, repositories: Repositories): Promise<void> {
  const path = writersPath(configDir);
  const draft = `${path}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  const content = `${JSON.stringify(WritersFile.parse({ version: 1, repositories }), null, 2)}\n`;
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(draft, content, { mode: OWNER_ONLY, flag: "wx" });
    await rename(draft, path);
  } catch (error) {
    await rm(draft, { force: true }).catch(() => undefined);
    throw new UserError(`cannot write ${path}`, { cause: error });
  }
}

function counting(repositories: Repositories, ref: PrRef, route: LiveRoute): WriterEntry | null {
  const entry = repositories[nameOf(ref)];
  return entry?.route === route ? entry : null;
}

export async function readWriter(configDir: string, ref: PrRef, route: LiveRoute): Promise<WriterEntry | null> {
  return counting(await readRepositories(configDir), ref, route);
}

const writing = new Map<string, Promise<unknown>>();

export async function inTurn<T>(path: string, turn: () => Promise<T>): Promise<T> {
  const result = (writing.get(path) ?? Promise.resolve()).then(turn, turn);
  writing.set(path, result);
  try {
    return await result;
  } finally {
    if (writing.get(path) === result) writing.delete(path);
  }
}

export function changeWriter(
  configDir: string,
  ref: PrRef,
  route: LiveRoute,
  change: WriterChange,
): Promise<WriterEntry> {
  return inTurn(writersPath(configDir), async () => {
    const repositories = await readRepositories(configDir);
    const current = counting(repositories, ref, route);
    const next = change(current);
    if (current !== null && next === current) return current;
    const entry = { ...next, route };
    await writeRepositories(configDir, { ...repositories, [nameOf(ref)]: entry });
    return entry;
  });
}
