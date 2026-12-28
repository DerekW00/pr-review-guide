import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UserError } from "./errors.js";
import {
  contextCommandFor,
  linksFor,
  LiveRouteOff,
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
      contextCommand: {},
      linearReview: [],
      model: {
        id: "claude-opus-5-6",
        askEffort: "medium",
        guideEffort: "medium",
        dailyTokens: 1_000_000,
        maxContextChars: 240_000,
        fallback: "default",
      },
    });
  });

  it("keeps the defaults of the model fields that are not set", async () => {
    write('{"model":{"id":"claude-opus-5-5","dailyTokens":0}}');
    expect((await readSettings(configDir)).model).toEqual({
      id: "claude-opus-5-5",
      askEffort: "medium",
      guideEffort: "medium",
      dailyTokens: 0,
      maxContextChars: 240_000,
      fallback: "default",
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
    ['{"contextCommand":{"widgets":{"command":["/x"]}}}', "contextCommand"],
    ['{"contextCommand":{"octo/widgets":{"command":[]}}}', "contextCommand.octo/widgets.command"],
    ['{"contextCommand":{"octo/widgets":{"command":["tool"]}}}', "contextCommand.octo/widgets.command.0"],
    ['{"contextCommand":{"octo/widgets":{"command":["/x"],"name":""}}}', "name"],
    [`{"contextCommand":{"octo/widgets":{"command":["/x"],"name":"${"n".repeat(41)}"}}}`, "name"],
    ['{"contextCommand":{"octo/widgets":{"command":["/x"],"timeoutMs":499}}}', "timeoutMs"],
    ['{"contextCommand":{"octo/widgets":{"command":["/x"],"timeoutMs":30001}}}', "timeoutMs"],
    ['{"contextCommand":{"octo/widgets":{"command":["/x"],"shell":true}}}', "shell"],
    ['{"contextCommand":{"octo/widgets":{"command":["/x"]},"octo/widgets":{"command":["/y"]}}}', "contextCommand: the key"],
    ['{"contextCommand":{"octo/widgets":{"command":["/x"],"command":["/y"]}}}', "contextCommand: the key"],
    ['{"modelRoute":{"octo/widgets":"API"}}', "modelRoute"],
    ['{"modelRoute":{"octo/widgets":"on"}}', "modelRoute"],
    ['{"model":{"id":"gpt-5"}}', "model.id"],
    ['{"model":{"askEffort":"most"}}', "model.askEffort"],
    ['{"model":{"dailyTokens":-1}}', "model.dailyTokens"],
    ['{"model":{"maxContextChars":100}}', "model.maxContextChars"],
    ['{"model":{"fallback":"claude-opus-5"}}', "model.fallback"],
    ["{dailyMinutes", "not JSON"],
  ])("refuses %s on one line", async (source, named) => {
    write(source);
    const error: unknown = await readSettings(configDir).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(UserError);
    const { message } = error as UserError;
    expect(message).toContain(named);
    expect(message).not.toContain("\n");
  });

  it.each([
    ['{"model":{"apiKey":"sk-ant-CANARY"}}', "apiKey"],
    ['{"apiKey":"sk-ant-CANARY"}', "apiKey"],
    ['{"model":{"id":"sk-ant-CANARY"}}', "model.id"],
    ['{"modelRoute":{"octo/widgets":"sk-ant-CANARY"}}', "modelRoute"],
  ])("refuses a key in %s and does not repeat it", async (source, named) => {
    write(source);
    const error: unknown = await readSettings(configDir).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(UserError);
    expect((error as UserError).message).toContain(named);
    expect((error as UserError).message).not.toContain("CANARY");
  });
});

describe("a repeated key in modelRoute", () => {
  it.each([
    '{"modelRoute":{"octo/widgets":"off","octo/widgets":"api"}}',
    '{"modelRoute":{"octo/widgets":"off","octo\\/widget\\u0073":"api"}}',
    '{"modelRoute":{"octo/widgets":"off"},"modelRoute":{"octo/widgets":"api"}}',
    '{"modelRoute":{"octo/widgets":"off"},"model\\u0052oute":{}}',
    '{"study":{"items":3},"modelRoute" : { "a/b" : "off" ,\n "octo/widgets":"off", "a/b":"off" }}',
  ])("is refused in %s", async (source) => {
    write(source);
    await expect(readSettings(configDir)).rejects.toMatchObject({
      name: "UserError",
      message: expect.stringMatching(/modelRoute: the key "[^"]+" is there more than once/) as string,
    });
  });

  it.each([
    '{"modelRoute":{"modelRoute/off":"off","octo/widgets":"api"},"recordDirs":{"octo/widgets":"~/a"}}',
    '{"modelRoute":{"octo/widgets":"api"},"recordDirs":{"a/b":"/{\\"x/y\\":1,\\"x/y\\":2}","c/d":"/["}}',
  ])("is not seen in %s", async (source) => {
    write(source);
    expect(modelRouteFor(await readSettings(configDir), ref)).toBe("api");
  });
});

describe("context command", () => {
  const layer = (repository: string | null) => ({ pr: { ref }, repository });

  async function found(contextCommand: object, ...repositories: (string | null)[]) {
    write(JSON.stringify({ contextCommand }));
    const layers = (repositories.length > 0 ? repositories : ["octo/widgets"]).map(layer);
    return contextCommandFor(await readSettings(configDir), layers);
  }

  it("is none without an entry for this repository", async () => {
    await expect(found({ "octo/gears": { command: ["/x"] } })).resolves.toEqual({ state: "none" });
  });

  it("is refused, not silent, when only the new name of a renamed repository has an entry", async () => {
    await expect(found({ "octo/Gears": { command: ["/x"] } }, "octo/gears")).resolves.toEqual({
      state: "refused",
      reason: "other_repository",
    });
  });

  it("is the entry of the repository in any letter case, with its defaults", async () => {
    await expect(
      found({ "Octo/Widgets": { command: ["~/bin/tickets", "~/kept", "a b"] } }, "OCTO/widgets"),
    ).resolves.toEqual({
      state: "set",
      program: { command: [join(homedir(), "bin/tickets"), "~/kept", "a b"], name: "tickets", timeoutMs: 8000 },
    });
  });

  it("keeps the name and the time that the owner set", async () => {
    await expect(
      found({ "octo/widgets": { command: ["/opt/x"], name: "notes", timeoutMs: 500 } }),
    ).resolves.toMatchObject({ program: { name: "notes", timeoutMs: 500 } });
  });

  it.each(["/x", "/y"])("is refused when two entries name the repository, the second running %s", async (second) => {
    await expect(
      found({ "octo/widgets": { command: ["/x"] }, "Octo/Widgets": { command: [second] } }),
    ).resolves.toEqual({ state: "refused", reason: "two_entries" });
  });

  it.each([[["octo/gears"]], [[null]], [["octo/widgets", "octo/gears"]], [["octo/widgets", null]]])(
    "is refused when GitHub names %j for the layers",
    async (repositories) => {
      await expect(found({ "octo/widgets": { command: ["/x"] } }, ...repositories)).resolves.toEqual({
        state: "refused",
        reason: "other_repository",
      });
    },
  );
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
    ['{"modelRoute":{"octo/gears":"api"}}', "off"],
    ['{"modelRoute":{"OCTO/widgets":"api"}}', "api"],
    ['{"modelRoute":{"Octo/Widgets":"api","octo/widgets":"api"}}', "api"],
    ['{"modelRoute":{"Octo/Widgets":"api","octo/widgets":"agent"}}', "agent"],
    ['{"modelRoute":{"OCTO/widgets":"cli"}}', "cli"],
    ['{"modelRoute":{"Octo/Widgets":"api","octo/widgets":"cli"}}', "agent"],
    ['{"modelRoute":{"Octo/Widgets":"cli","octo/widgets":"off"}}', "off"],
    ['{"modelRoute":{"Octo/Widgets":"agent","octo/widgets":"api"}}', "agent"],
    ['{"modelRoute":{"Octo/Widgets":"api","octo/widgets":"off"}}', "off"],
    ['{"modelRoute":{"Octo/Widgets":"off","octo/widgets":"api","OCTO/WIDGETS":"agent"}}', "off"],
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

  it("names both values that let a call out when that is what was wanted", () => {
    const error = new LiveRouteOff(configDir, ref);
    expect(error).toBeInstanceOf(UserError);
    expect(error.message).toBe(
      `live model calls are off for octo/widgets. To allow them, set "modelRoute": {"octo/widgets": "cli"} in ${join(configDir, "settings.json")} to start with your own Claude Code, or "api" to start with the Claude API. The page can then change the writer`,
    );
  });
});

describe("linearReview", () => {
  const github = "https://github.com/octo/widgets/pull/7";
  const linear = "https://linear.review/octo/widgets/pull/7";

  it("adds the Linear link for a listed repository in any letter case", async () => {
    write('{"linearReview":["Octo/Widgets"]}');
    const settings = await readSettings(configDir);
    expect(linksFor(settings, ref, "octo/widgets")).toEqual({ github, linear });
    expect(linksFor(settings, { ...ref, repo: "gears" }, "octo/gears")).toEqual({
      github: "https://github.com/octo/gears/pull/7",
    });
  });

  it("adds it when only the new name of a renamed repository is listed", async () => {
    write('{"linearReview":["octo/gadgets"]}');
    const settings = await readSettings(configDir);
    expect(linksFor(settings, ref, "Octo/Gadgets")).toEqual({ github, linear });
    expect(linksFor(settings, ref, null)).toEqual({ github });
  });

  it.each(['{"linearReview":["widgets"]}', '{"linearReview":"octo/widgets"}'])("refuses %s", async (source) => {
    write(source);
    await expect(readSettings(configDir)).rejects.toThrow(/is not valid: linearReview/);
  });
});
