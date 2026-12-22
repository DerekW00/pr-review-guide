#!/usr/bin/env node
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ghRunner } from "./gh.js";
import { runTune, type TuneOptions } from "./tune.js";

const USAGE = "Usage: prg tune [--limit 100] [--rules <file>]";

function tuneOptions(argv: string[]): TuneOptions | null {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { limit: { type: "string", default: "100" }, rules: { type: "string" } },
    });
    const limit = Number(values.limit);
    if (positionals.join(" ") !== "tune" || !Number.isInteger(limit) || limit < 1) return null;
    return {
      limit,
      configDir: join(homedir(), ".config", "prg"),
      ...(values.rules === undefined ? {} : { rules: values.rules }),
    };
  } catch {
    return null;
  }
}

const options = tuneOptions(process.argv.slice(2));
if (options === null) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  const { exitCode, text } = await runTune(ghRunner, options);
  if (exitCode === 0) console.log(text);
  else console.error(text);
  process.exitCode = exitCode;
}
