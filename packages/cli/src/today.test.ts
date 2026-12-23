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

describe("runToday promptCompleted", () => {
  const part = { pr: 1, path: "src/a.ts", contentHash: "0123456789abcdef", occurrence: 0 };
  const area = { prompt: "area", area: "auth" };
  const answer = { type: "prompt_answered", ...area, words: "it signs in", earlier: null, earlierMissing: null };
  const today = "2026-12-22T09:00:00-08:00";

  async function record(dir: string, at: string, fields: object): Promise<void> {
    const base = { at, unit: "octo/widgets#1", commit: "aaa111", ...part, range: { start: 1, count: 1 } };
    await appendEvents(recordPath(dir, "octo/widgets#1"), [RecordEvent.parse({ ...base, ...fields })]);
  }

  async function prompted(): Promise<boolean> {
    return (JSON.parse(await runToday({ configDir, now })) as { promptCompleted: boolean }).promptCompleted;
  }

  function folders(): [string, string] {
    const dirs: [string, string] = [join(configDir, "records"), join(configDir, "other")];
    writeFileSync(
      join(configDir, "settings.json"),
      JSON.stringify({ recordDirs: { "octo/widgets": dirs[0], "octo/gears": dirs[1] } }),
    );
    return dirs;
  }

  it("is true after an answer today", async () => {
    const [first] = folders();
    await record(first, today, answer);
    await expect(prompted()).resolves.toBe(true);
  });

  it("finds the answer in the second folder", async () => {
    const [, second] = folders();
    await record(second, today, answer);
    await expect(prompted()).resolves.toBe(true);
  });

  it.each([
    ["an answer yesterday", "2026-12-21T23:59:00-08:00", answer],
    ["an offer", today, { type: "prompt_offered", ...area }],
    ["a skip", today, { type: "prompt_skipped", ...area }],
    ["a guess", today, { type: "card_guessed", card: "errors-swallowed-failure", words: "lost" }],
  ])("stays false after %s", async (_, at, fields) => {
    const [first] = folders();
    await record(first, at, fields);
    await expect(prompted()).resolves.toBe(false);
  });
});
