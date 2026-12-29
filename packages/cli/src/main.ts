#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCommand, USAGE, type Command } from "./args.js";
import { clockFrom } from "./clock.js";
import { DEMO_FIXTURES, prepareDemo } from "./demo.js";
import { describeFailure } from "./errors.js";
import { fixturesRunner } from "./fixtures-runner.js";
import { ghRunner, type Runner } from "./gh.js";
import { exportGuide, importGuide } from "./guide-command.js";
import { openServer, servedUrl } from "./open.js";
import { providerKits } from "./provider-kits.js";
import { renderQueue } from "./queue.js";
import type { RunningServer } from "./server.js";
import { createStudyDesk } from "./study-desk.js";
import { runToday } from "./today.js";
import { runTune, type TuneResult } from "./tune.js";
import { createWorkbench } from "./workbench.js";

type Outcome = TuneResult & { readonly note?: string };

const webDir = fileURLToPath(new URL("../../web/dist/", import.meta.url));

function closeOnStop(server: RunningServer): void {
  let closing = false;
  const stop = () => {
    if (closing) return;
    closing = true;
    void server.close().finally(() => process.exit(0));
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

async function runnerFor(fixtures: string | undefined): Promise<Runner> {
  return fixtures === undefined ? ghRunner : fixturesRunner(fixtures);
}

async function execute(command: Command): Promise<Outcome> {
  switch (command.name) {
    case "help":
      return { exitCode: 0, text: USAGE };
    case "version": {
      const { version } = JSON.parse(
        readFileSync(new URL("../../../package.json", import.meta.url), "utf8"),
      ) as { version: string };
      return { exitCode: 0, text: version };
    }
    case "demo": {
      const { configDir, ref } = await prepareDemo(tmpdir());
      const opened = await execute({ name: "open", ref, fixtures: DEMO_FIXTURES, configDir });
      return { ...opened, note: `Sample data only. Your marks go to ${dirname(configDir)}.\nPress Ctrl-C to stop.` };
    }
    case "tune":
      return runTune(ghRunner, command);
    case "queue": {
      const { fixtures, configDir } = command;
      const view = await createWorkbench({ run: await runnerFor(fixtures), configDir, now: clockFrom() }).queue();
      return { exitCode: 0, text: renderQueue(view) };
    }
    case "today": {
      const { configDir } = command;
      return { exitCode: 0, text: await runToday({ configDir, now: clockFrom(command.now)() }) };
    }
    case "open":
    case "study": {
      const { fixtures, configDir, cards, cases } = command;
      const options = {
        run: await runnerFor(fixtures),
        configDir,
        now: clockFrom(command.now),
        kits: providerKits(configDir),
        ...(cards === undefined ? {} : { cardsDir: cards }),
      };
      const { url, server } = await openServer({
        workbench: createWorkbench(options),
        study: createStudyDesk({ ...options, ...(cases === undefined ? {} : { casesFile: cases }) }),
        webDir,
        configDir,
        now: options.now,
        kits: options.kits,
        ...(command.name === "open" ? { ref: command.ref } : { ref: null, screen: "study" }),
      });
      closeOnStop(server);
      return { exitCode: 0, text: url, note: "Press Ctrl-C to stop." };
    }
    case "serve": {
      const { fixtures, configDir } = command;
      const options = { run: await runnerFor(fixtures), configDir, now: clockFrom(), kits: providerKits(configDir) };
      const { server } = await openServer({
        ...options,
        workbench: createWorkbench(options),
        study: createStudyDesk(options),
        webDir,
        ref: null,
        keepToken: true,
      });
      closeOnStop(server);
      return { exitCode: 0, text: `The page runs at ${server.origin}. Run "prg url" for its full address.` };
    }
    case "url": {
      const { configDir, ref, screen } = command;
      return { exitCode: 0, text: await servedUrl(configDir, ref, screen) };
    }
    case "guide": {
      const { fixtures, configDir } = command;
      const workbench = createWorkbench({ run: await runnerFor(fixtures), configDir, now: clockFrom() });
      const text =
        command.action === "export"
          ? await exportGuide(workbench, command.ref)
          : await importGuide(workbench, configDir, command.file);
      return { exitCode: 0, text };
    }
  }
}

async function run(command: Command): Promise<Outcome> {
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
  const { exitCode, text, note } = await run(command);
  if (exitCode === 0) console.log(text);
  else console.error(text);
  if (note !== undefined) console.error(note);
  process.exitCode = exitCode;
}
