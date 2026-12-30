import { join } from "node:path";
import { parseArgs } from "node:util";
import type { PrRef } from "@prg/core";
import { z } from "zod";

export type Command =
  | { readonly name: "help" }
  | { readonly name: "version" }
  | { readonly name: "tune"; readonly limit: number; readonly rules?: string; readonly configDir: string }
  | { readonly name: "demo" }
  | { readonly name: "queue"; readonly fixtures?: string; readonly configDir: string }
  | {
      readonly name: "open";
      readonly ref: PrRef | null;
      readonly fixtures?: string;
      readonly now?: string;
      readonly cards?: string;
      readonly cases?: string;
      readonly configDir: string;
    }
  | {
      readonly name: "study";
      readonly fixtures?: string;
      readonly now?: string;
      readonly cards?: string;
      readonly cases?: string;
      readonly configDir: string;
    }
  | { readonly name: "serve"; readonly fixtures?: string; readonly configDir: string }
  | { readonly name: "url"; readonly ref: PrRef | null; readonly screen?: "study"; readonly configDir: string }
  | { readonly name: "today"; readonly now?: string; readonly configDir: string }
  | {
      readonly name: "guide";
      readonly action: "export";
      readonly ref: PrRef;
      readonly fixtures?: string;
      readonly configDir: string;
    }
  | {
      readonly name: "guide";
      readonly action: "import";
      readonly file: string;
      readonly fixtures?: string;
      readonly configDir: string;
    };

type SubCommandName = Exclude<Command["name"], "help" | "version">;

export const USAGE = [
  "Usage:",
  "  prg demo",
  "  prg queue",
  "  prg open [owner/repo#number]",
  "  prg study",
  "  prg serve",
  "  prg url [owner/repo#number | study]",
  "  prg today",
  "  prg tune [--limit 100] [--rules <file>]",
  "  prg guide export <owner/repo#number>",
  "  prg guide import <file>",
].join("\n");

const FLAGS: Readonly<Record<SubCommandName, readonly string[]>> = {
  demo: [],
  tune: ["limit", "rules", "config-dir"],
  queue: ["fixtures", "config-dir"],
  open: ["fixtures", "now", "cards", "cases", "config-dir"],
  study: ["fixtures", "now", "cards", "cases", "config-dir"],
  serve: ["fixtures", "config-dir"],
  url: ["config-dir"],
  today: ["now", "config-dir"],
  guide: ["fixtures", "config-dir"],
};

const isoTime = z.iso.datetime({ offset: true, local: true });

const TARGETS: Readonly<Record<SubCommandName, number>> = { demo: 0, tune: 0, queue: 0, open: 1, study: 0, serve: 0, url: 1, today: 0, guide: 2 };

const REF = /^([\w.-]+)\/([\w.-]+)#([1-9]\d*)$/;
const PR_URL = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/([1-9]\d*)\/?$/;

export function parseRef(text: string): PrRef | null {
  const [, owner, repo, number] = REF.exec(text) ?? PR_URL.exec(text) ?? [];
  return owner && repo && number ? { owner, repo, number: Number(number) } : null;
}

function readArgs(argv: readonly string[]) {
  try {
    return parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        limit: { type: "string" },
        rules: { type: "string" },
        fixtures: { type: "string" },
        now: { type: "string" },
        cards: { type: "string" },
        cases: { type: "string" },
        "config-dir": { type: "string" },
      },
    });
  } catch {
    return null;
  }
}

function isCommandName(name: string): name is SubCommandName {
  return Object.hasOwn(FLAGS, name);
}

export function parseCommand(argv: readonly string[], home: string): Command | null {
  if (argv.length === 1) {
    if (argv[0] === "--help" || argv[0] === "-h" || argv[0] === "help") return { name: "help" };
    if (argv[0] === "--version" || argv[0] === "-v" || argv[0] === "version") return { name: "version" };
  }
  const parsed = readArgs(argv);
  if (!parsed) return null;
  const { values, positionals } = parsed;
  const [name = "", ...targets] = positionals;
  if (!isCommandName(name) || targets.length > TARGETS[name]) return null;
  if (Object.keys(values).some((flag) => !FLAGS[name].includes(flag))) return null;
  if (values.now !== undefined && !isoTime.safeParse(values.now).success) return null;
  const [target, value] = targets;

  const configDir = values["config-dir"] ?? join(home, ".config", "prg");
  const fixtures = values.fixtures === undefined ? {} : { fixtures: values.fixtures };
  const now = values.now === undefined ? {} : { now: values.now };
  const cards = values.cards === undefined ? {} : { cards: values.cards };
  const cases = values.cases === undefined ? {} : { cases: values.cases };
  switch (name) {
    case "demo":
      return { name };
    case "tune": {
      const limit = Number(values.limit ?? 100);
      if (!Number.isInteger(limit) || limit < 1) return null;
      const rules = values.rules === undefined ? {} : { rules: values.rules };
      return { name, limit, ...rules, configDir };
    }
    case "queue":
      return { name, ...fixtures, configDir };
    case "open": {
      const ref = target === undefined ? null : parseRef(target);
      if (target !== undefined && !ref) return null;
      return { name, ref, ...fixtures, ...now, ...cards, ...cases, configDir };
    }
    case "study":
      return { name, ...fixtures, ...now, ...cards, ...cases, configDir };
    case "serve":
      return { name, ...fixtures, configDir };
    case "url": {
      if (target === "study") return { name, ref: null, screen: target, configDir };
      const ref = target === undefined ? null : parseRef(target);
      return target !== undefined && !ref ? null : { name, ref, configDir };
    }
    case "today":
      return { name, ...now, configDir };
    case "guide": {
      if (value === undefined) return null;
      if (target === "import") return { name, action: target, file: value, ...fixtures, configDir };
      const ref = parseRef(value);
      return target === "export" && ref ? { name, action: target, ref, ...fixtures, configDir } : null;
    }
  }
}
