#!/usr/bin/env node
import { homedir } from "node:os";
import { parseCommand, USAGE, type Command } from "./args.js";
import { describeFailure } from "./errors.js";
import { fixturesRunner } from "./fixtures-runner.js";
import { ghRunner } from "./gh.js";
import { renderQueue } from "./queue.js";
import { runToday } from "./today.js";
import { runTune, type TuneResult } from "./tune.js";
import { createWorkbench } from "./workbench.js";

const now = () => new Date();

async function execute(command: Command): Promise<TuneResult> {
  switch (command.name) {
    case "tune":
      return runTune(ghRunner, command);
    case "queue": {
      const { fixtures, configDir } = command;
      const run = fixtures === undefined ? ghRunner : await fixturesRunner(fixtures);
      const view = await createWorkbench({ run, configDir, now }).queue();
      return { exitCode: 0, text: renderQueue(view) };
    }
    case "today":
      return { exitCode: 0, text: await runToday({ configDir: command.configDir, now: now() }) };
    case "open":
      return { exitCode: 2, text: "prg open is not built yet" };
  }
}

async function run(command: Command): Promise<TuneResult> {
  try {
    return await execute(command);
  } catch (error) {
    const text = describeFailure(error);
    if (text === null) throw error;
    return { exitCode: 2, text };
  }
}

const command = parseCommand(process.argv.slice(2), homedir());
if (command === null) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  const { exitCode, text } = await run(command);
  if (exitCode === 0) console.log(text);
  else console.error(text);
  process.exitCode = exitCode;
}
