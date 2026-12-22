import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RecordEvent, type EndState } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appendEvents, recordPath } from "./record-store.js";
import { runToday } from "./today.js";

let configDir: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-today-"));
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

const now = new Date(2026, 11, 22, 23, 30);

async function close(unit: string, at: string, endState: EndState): Promise<void> {
  const event = RecordEvent.parse({
    type: "unit_closed",
    at,
    unit,
    commit: "aaa111",
    endState,
    prs: [Number(unit.split("#")[1])],
    parts: [],
  });
  await appendEvents(recordPath(join(configDir, "records"), unit), [event]);
}

function line(canExplain: number, notReadClosely: number): string {
  return `{"date":"2026-12-22","unitsClosed":{"can_explain":${canExplain},"open_gaps":0,"need_person":0,"not_read_closely":${notReadClosely}},"promptCompleted":false,"studyCompleted":false}`;
}

describe("runToday", () => {
  it("counts each unit closed today once, by its last close", async () => {
    const dir = join(configDir, "records");
    writeFileSync(
      join(configDir, "settings.json"),
      JSON.stringify({ recordDirs: { "octo/widgets": dir, "octo/gears": `${dir}/` } }),
    );
    await close("octo/widgets#1", "2026-12-22T09:00:00-08:00", "open_gaps");
    await close("octo/widgets#1", "2026-12-22T11:00:00-08:00", "can_explain");
    await close("octo/gears#2", "2026-12-22T12:00:00-08:00", "not_read_closely");
    await close("octo/widgets#3", "2026-12-21T12:00:00-08:00", "need_person");
    await expect(runToday({ configDir, now })).resolves.toBe(line(1, 1));
  });

  it("gives zeros with no settings file", async () => {
    await expect(runToday({ configDir, now })).resolves.toBe(line(0, 0));
  });
});
