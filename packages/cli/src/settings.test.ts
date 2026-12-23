import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UserError } from "./errors.js";
import {
  modelRouteFor,
  modelRouteOff,
  noRecordLocation,
  readSettings,
  recordDirFor,
} from "./settings.js";

let configDir: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-settings-"));
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

function write(source: string): void {
  writeFileSync(join(configDir, "settings.json"), source);
}

const ref = { owner: "octo", repo: "widgets", number: 7 };

describe("readSettings", () => {
  it("has defaults when there is no file", async () => {
    await expect(readSettings(configDir)).resolves.toEqual({
      dailyMinutes: 60,
      recordDirs: {},
      modelRoute: {},
    });
  });

  it.each([
    ['{"dailyMinutes":0}', "dailyMinutes"],
    ['{"dailyMinutes":1441}', "dailyMinutes"],
    ['{"dailyMinutes":1.5}', "dailyMinutes"],
    ['{"daily\\nMinutes":5}', "daily"],
    ['{"recordDirs":{"octo/widgets":"records"}}', "recordDirs.octo/widgets"],
    ['{"recordDirs":{"widgets":"/records"}}', "recordDirs.widgets"],
    ['{"modelRoute":{"widgets":"agent"}}', "modelRoute"],
    ['{"modelRoute":{"octo/widgets":"api"}}', "modelRoute"],
    ["{dailyMinutes", "not JSON"],
  ])("refuses %s on one line", async (source, named) => {
    write(source);
    const error: unknown = await readSettings(configDir).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(UserError);
    const { message } = error as UserError;
    expect(message).toContain(named);
    expect(message).not.toContain("\n");
  });
});

describe("record location", () => {
  it("is found without case and expands the home folder", async () => {
    write('{"recordDirs":{"Octo/Widgets":"~/records","octo/gears":"/srv/records"}}');
    const settings = await readSettings(configDir);
    expect(recordDirFor(settings, ref)).toBe(join(homedir(), "records"));
    expect(recordDirFor(settings, { ...ref, repo: "gears" })).toBe("/srv/records");
    expect(recordDirFor(settings, { ...ref, repo: "other" })).toBeNull();
  });

  it("names what to set when there is none", () => {
    const error = noRecordLocation(configDir, ref);
    expect(error).toBeInstanceOf(UserError);
    expect(error.message).toContain("octo/widgets");
    expect(error.message).toContain(join(configDir, "settings.json"));
    expect(error.message).toContain("recordDirs");
  });
});

describe("model route", () => {
  it.each([
    ["{}", "off"],
    ['{"modelRoute":{"octo/gears":"agent"}}', "off"],
    ['{"modelRoute":{"octo/widgets":"off"}}', "off"],
    ['{"modelRoute":{"Octo/Widgets":"agent"}}', "agent"],
    ['{"modelRoute":{"Octo/Widgets":"agent","octo/widgets":"off"}}', "off"],
    ['{"modelRoute":{"Octo/Widgets":"off","octo/widgets":"agent"}}', "off"],
  ])("reads %s as %s", async (source, route) => {
    write(source);
    expect(modelRouteFor(await readSettings(configDir), ref)).toBe(route);
  });

  it("names what to set when it is off", () => {
    const error = modelRouteOff(configDir, ref);
    expect(error).toBeInstanceOf(UserError);
    expect(error.message).toBe(
      `the model route is off for octo/widgets. To use it, set "modelRoute": {"octo/widgets": "agent"} in ${join(configDir, "settings.json")}`,
    );
  });
});
