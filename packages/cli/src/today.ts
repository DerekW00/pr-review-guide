import { resolve } from "node:path";
import { END_STATES, type EndState, type RecordEvent } from "@prg/core";
import { localIso } from "./clock.js";
import { readRecords } from "./record-store.js";
import { expandHome, readSettings } from "./settings.js";

type Closed = Extract<RecordEvent, { type: "unit_closed" }>;

function day(at: string): string {
  return at.slice(0, 10);
}

export async function runToday(opts: { configDir: string; now: Date }): Promise<string> {
  const settings = await readSettings(opts.configDir);
  const dirs = new Set(Object.values(settings.recordDirs).map((dir) => resolve(expandHome(dir))));
  const date = day(localIso(opts.now));
  const closes: Closed[] = [];
  for (const dir of dirs) {
    for (const { events } of await readRecords(dir)) {
      for (const event of events) {
        if (event.type === "unit_closed" && day(event.at) === date) closes.push(event);
      }
    }
  }
  closes.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const lastByUnit = new Map<string, EndState>(
    closes.map((event) => [event.unit.toLowerCase(), event.endState]),
  );
  const ended = [...lastByUnit.values()];
  const unitsClosed = Object.fromEntries(
    END_STATES.map((state) => [state, ended.filter((each) => each === state).length]),
  );
  return JSON.stringify({ date, unitsClosed, promptCompleted: false, studyCompleted: false });
}
