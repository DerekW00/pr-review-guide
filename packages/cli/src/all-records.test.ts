import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RecordEvent } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readAllRecords, recordFolders } from "./all-records.js";
import { UserError } from "./errors.js";
import { appendEvents, recordPath } from "./record-store.js";
import { readSettings } from "./settings.js";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prg-all-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

async function write(dir: string, unit: string): Promise<void> {
  const event = RecordEvent.parse({
    type: "unit_closed",
    at: "2026-12-22T09:00:00-08:00",
    unit,
    commit: "aaa111",
    endState: "can_explain",
    prs: [1],
    parts: [],
  });
  await appendEvents(recordPath(dir, unit), [event]);
}

function settings(recordDirs: Record<string, string>) {
  writeFileSync(join(root, "settings.json"), JSON.stringify({ recordDirs }));
  return readSettings(root);
}

describe("readAllRecords", () => {
  it("reads a folder of two repositories once", async () => {
    const dir = join(root, "records");
    await write(dir, "octo/widgets#1");
    const both = await settings({ "octo/widgets": dir, "octo/gears": `${dir}/` });
    expect(recordFolders(both)).toEqual([dir]);
    const found = await readAllRecords(both);
    expect(found.map((each) => [each.folder, each.records.map((record) => record.unit)])).toEqual([
      [dir, ["octo/widgets#1"]],
    ]);
  });

  it("gives each folder its own records, and none for a folder that does not exist", async () => {
    const one = join(root, "one");
    await write(one, "octo/widgets#1");
    const found = await readAllRecords(await settings({ "octo/widgets": one, "octo/gears": join(root, "none") }));
    expect(found.map((each) => [each.folder, each.records.length])).toEqual([
      [one, 1],
      [join(root, "none"), 0],
    ]);
  });

  it("names a broken line in any folder", async () => {
    const two = join(root, "two");
    mkdirSync(two);
    writeFileSync(join(two, "octo__gears__2.jsonl"), "{\n");
    const run = readAllRecords(await settings({ "octo/widgets": join(root, "one"), "octo/gears": two }));
    const error: unknown = await run.catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(UserError);
    expect((error as UserError).message).toContain("octo__gears__2.jsonl, line 1");
  });
});
