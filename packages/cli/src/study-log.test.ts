import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RecordEvent, StudyEvent } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UserError } from "./errors.js";
import { appendEvents, readRecords, recordPath } from "./record-store.js";
import { readSettings } from "./settings.js";
import { appendStudyEvents, readStudyLog, studyLogPath } from "./study-log.js";
import { studyOf } from "./study-settings.js";

let configDir: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-study-log-"));
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

const ended = StudyEvent.parse({ type: "study_ended", at: "2026-12-25T10:00:00-08:00", session: "2026-12-25-1" });
const line = JSON.stringify(ended);

function settings(source: object): void {
  writeFileSync(join(configDir, "settings.json"), JSON.stringify(source));
}

describe("study log", () => {
  it("gives back what was appended, one line per event, in study.ndjson", async () => {
    await expect(readStudyLog(configDir)).resolves.toEqual([]);
    await appendStudyEvents(configDir, [ended]);
    await appendStudyEvents(configDir, [ended, ended]);
    expect(studyLogPath(configDir)).toBe(join(configDir, "study.ndjson"));
    expect(readFileSync(studyLogPath(configDir), "utf8")).toBe(`${line}\n`.repeat(3));
    await expect(readStudyLog(configDir)).resolves.toEqual([ended, ended, ended]);
  });

  it("starts a new line after a last line without a newline", async () => {
    writeFileSync(studyLogPath(configDir), line);
    await appendStudyEvents(configDir, [ended]);
    await expect(readStudyLog(configDir)).resolves.toEqual([ended, ended]);
  });

  it("writes nothing that the log cannot hold", async () => {
    writeFileSync(studyLogPath(configDir), "");
    const withCode = { ...ended, code: "const secret = 1" };
    await expect(appendStudyEvents(configDir, [ended, withCode])).rejects.toThrow();
    expect(readFileSync(studyLogPath(configDir), "utf8")).toBe("");
  });

  it("names the file and the broken line", async () => {
    writeFileSync(studyLogPath(configDir), `${line}\n${line.slice(0, 20)}\n`);
    const error: unknown = await readStudyLog(configDir).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(UserError);
    expect((error as UserError).message).toContain(studyLogPath(configDir));
    expect((error as UserError).message).toContain("line 2");
  });

  it("is not read as a record when the record folder is the config folder", async () => {
    const opened = RecordEvent.parse({
      type: "unit_opened",
      at: "2026-12-22T10:00:00Z",
      unit: "octo/widgets#7",
      commit: "aaa111",
      prs: [7],
    });
    await appendEvents(recordPath(configDir, opened.unit), [opened]);
    await appendStudyEvents(configDir, [ended]);
    await expect(readRecords(configDir)).resolves.toHaveLength(1);
  });
});

describe("study settings", () => {
  it.each([
    [{}, { items: 5, cases: true }],
    [{ study: {} }, { items: 5, cases: true }],
    [{ study: { items: 1, cases: "off" } }, { items: 1, cases: false }],
    [{ study: { items: 10, cases: "on" } }, { items: 10, cases: true }],
  ])("reads %j", async (source, expected) => {
    settings(source);
    expect(studyOf(await readSettings(configDir))).toEqual(expected);
  });

  it.each([
    [{ items: 0 }, "study.items"],
    [{ items: 11 }, "study.items"],
    [{ cases: true }, "study.cases"],
    [{ minutes: 10 }, "minutes"],
  ])("refuses %j and names the field", async (study, named) => {
    settings({ study });
    await expect(readSettings(configDir)).rejects.toThrow(named);
  });
});
