import { dayOf, END_STATES, type EndState, type RecordEvent } from "@prg/core";
import { readAllRecords } from "./all-records.js";
import { localIso } from "./clock.js";
import { readSettings } from "./settings.js";

type Closed = Extract<RecordEvent, { type: "unit_closed" }>;

export async function runToday(opts: { configDir: string; now: Date }): Promise<string> {
  const settings = await readSettings(opts.configDir);
  const date = dayOf(localIso(opts.now));
  const closes: Closed[] = [];
  let promptCompleted = false;
  for (const { records } of await readAllRecords(settings)) {
    for (const { events } of records) {
      for (const event of events) {
        if (dayOf(event.at) !== date) continue;
        if (event.type === "unit_closed") closes.push(event);
        if (event.type === "prompt_answered") promptCompleted = true;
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
  return JSON.stringify({ date, unitsClosed, promptCompleted, studyCompleted: false });
}
