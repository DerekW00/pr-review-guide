import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseRulePack, type PrRef, type RulePack } from "@prg/core";
import { z, ZodError } from "zod";
import { isMissingFile, UserError } from "./errors.js";

export type PackLoader = (ref: PrRef) => Promise<RulePack>;

const DEFAULT_RULES = new URL("../../../rules/default.json", import.meta.url);
const CARD_RULES = new URL("../../../rules/cards.json", import.meta.url);

const packShape = z.object({ rules: z.array(z.unknown()) });
const ruleShape = z.object({ id: z.string() });

function describeProblem(error: unknown, json: unknown): string {
  if (!(error instanceof ZodError)) return "it cannot be parsed";
  const [issue] = error.issues;
  if (!issue) return "it cannot be parsed";
  const [top, index, ...field] = issue.path;
  if (top !== "rules" || typeof index !== "number") {
    return `${issue.path.map(String).join(".") || "file"}: ${issue.message}`;
  }
  const rule = ruleShape.safeParse(packShape.safeParse(json).data?.rules[index]);
  const name = rule.success ? JSON.stringify(rule.data.id) : String(index + 1);
  return `rule ${name}: ${[...field.map(String), issue.message].join(": ")}`;
}

async function readPack(path: string | URL, what: string): Promise<RulePack | null> {
  let source: string;
  try {
    source = await readFile(path, "utf8");
  } catch (error) {
    if (isMissingFile(error)) return null;
    throw new UserError(`cannot read ${what}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch {
    throw new UserError(`${what} is not JSON`);
  }
  try {
    return parseRulePack(json);
  } catch (error) {
    throw new UserError(`${what} is not valid: ${describeProblem(error, json)}`);
  }
}

export async function readBasePack(path?: string): Promise<RulePack> {
  const what = path === undefined ? "the default rules file" : "the --rules file";
  const pack = await readPack(path ?? DEFAULT_RULES, what);
  if (!pack) throw new UserError(`cannot read ${what}`);
  return pack;
}

export async function readCardPack(): Promise<RulePack> {
  const what = "the card rules file";
  const pack = await readPack(CARD_RULES, what);
  if (!pack) throw new UserError(`cannot read ${what}`);
  return pack;
}

function mergePacks(base: RulePack, over: RulePack): RulePack {
  const rules = new Map([...base.rules, ...over.rules].map((rule) => [rule.id, rule]));
  return { areaDepths: { ...base.areaDepths, ...over.areaDepths }, rules: [...rules.values()] };
}

export function packLoader(
  base: RulePack,
  configDir: string,
  { folder, what } = { folder: "rules", what: "a private rules file" },
): PackLoader {
  const loaded = new Map<string, RulePack>();
  const dir = join(configDir, folder);
  return async ({ owner, repo }) => {
    const exact = `${owner}__${repo}.json`;
    const key = exact.toLowerCase();
    let pack = loaded.get(key);
    if (!pack) {
      let own = await readPack(join(dir, exact), what);
      if (!own) {
        const entries = await readdir(dir).catch(() => []);
        const match = entries.find((entry) => entry.toLowerCase() === key && entry !== exact);
        if (match !== undefined) own = await readPack(join(dir, match), what);
      }
      pack = own ? mergePacks(base, own) : base;
      loaded.set(key, pack);
    }
    return pack;
  };
}

export function cardPackLoader(base: RulePack, configDir: string): PackLoader {
  return packLoader(base, configDir, { folder: "card-rules", what: "a private card rules file" });
}
