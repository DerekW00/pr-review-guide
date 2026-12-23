import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UserError } from "./errors.js";
import { readSettings } from "./settings.js";
import { teachingOf } from "./teaching-settings.js";

let configDir: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-teaching-"));
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

async function teaching(fields: object) {
  writeFileSync(join(configDir, "settings.json"), JSON.stringify(fields));
  return teachingOf(await readSettings(configDir));
}

const LEARN = { teaching: true, promptCap: 2, gapDays: [3, 7], guess: true, activeCards: [] };

describe("teachingOf", () => {
  it("is learn when there is no settings file", async () => {
    expect(teachingOf(await readSettings(configDir))).toEqual(LEARN);
  });

  it.each([
    ["ship", { teaching: false, promptCap: 0, gapDays: [3, 7], guess: false, activeCards: [] }],
    ["learn", LEARN],
    ["study", { ...LEARN, promptCap: 4 }],
  ])("gives the values of the preset %s", async (preset, expected) => {
    await expect(teaching({ preset })).resolves.toEqual(expected);
  });

  it("lets a setting that is present win over the preset", async () => {
    await expect(teaching({ preset: "study", promptCap: 1 })).resolves.toEqual({ ...LEARN, promptCap: 1 });
    await expect(teaching({ preset: "ship", teaching: "on" })).resolves.toMatchObject({
      teaching: true,
      promptCap: 0,
    });
    await expect(
      teaching({ teaching: "off", guess: "off", gapDays: [1, 365], activeCards: ["a"] }),
    ).resolves.toEqual({ teaching: false, promptCap: 2, gapDays: [1, 365], guess: false, activeCards: ["a"] });
  });

  it.each([
    [{ promptCap: -1 }, "promptCap"],
    [{ promptCap: 11 }, "promptCap"],
    [{ promptCap: 1.5 }, "promptCap"],
    [{ gapDays: [3] }, "gapDays"],
    [{ gapDays: [3, 7, 9] }, "gapDays"],
    [{ gapDays: [0, 7] }, "gapDays"],
    [{ gapDays: [3, 366] }, "gapDays"],
    [{ guess: true }, "guess"],
    [{ teaching: false }, "teaching"],
    [{ preset: "fast" }, "preset"],
    [{ activeCards: [" "] }, "activeCards"],
    [{ recordSkips: false }, "recordSkips"],
    [{ readOnly: false }, "readOnly"],
    [{ verdict: "on" }, "verdict"],
    [{ modelLabel: "off" }, "modelLabel"],
  ])("refuses %j and names the field on one line", async (fields, named) => {
    const error: unknown = await teaching(fields).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(UserError);
    const { message } = error as UserError;
    expect(message).toContain(named);
    expect(message).not.toContain("\n");
  });
});
