import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RecordEvent } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserError } from "./errors.js";
import { appendEvents, findRecords, readRecords, recordPath, writeRecordPage } from "./record-store.js";

let root: string;
let dir: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prg-records-"));
  dir = join(root, "records");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function opened(unit: string, ...prs: number[]): RecordEvent {
  return RecordEvent.parse({ type: "unit_opened", at: "2026-12-22T10:00:00Z", unit, commit: "aaa111", prs });
}

const first = opened("octo/widgets#7", 7, 8);
const line = JSON.stringify(first);

function ref(number: number, repo = "widgets") {
  return { owner: "octo", repo, number };
}

async function save(event: RecordEvent): Promise<void> {
  await appendEvents(recordPath(dir, event.unit), [event]);
}

async function unitsFor(...refs: ReturnType<typeof ref>[]): Promise<string[]> {
  return findRecords(await readRecords(dir), refs).map((record) => record.unit);
}

describe("appendEvents", () => {
  it("creates the folder and writes one line per event after the earlier bytes", async () => {
    const path = recordPath(dir, "octo/widgets#7");
    expect(path).toBe(join(dir, "octo__widgets__7.jsonl"));
    await appendEvents(path, [first]);
    expect(readFileSync(path, "utf8")).toBe(`${line}\n`);
    await appendEvents(path, [first, first]);
    expect(readFileSync(path, "utf8")).toBe(`${line}\n`.repeat(3));
  });

  it("starts a new line when the file does not end with one", async () => {
    const path = join(root, "r.jsonl");
    writeFileSync(path, "cut");
    await appendEvents(path, [first]);
    expect(readFileSync(path, "utf8")).toBe(`cut\n${line}\n`);
  });

  it("takes back a part of the lines when the write fails", async () => {
    const path = join(root, "r.jsonl");
    writeFileSync(path, "cut");
    const handle = await open(path, "a+");
    const methods = Object.getPrototypeOf(handle) as FileHandle;
    await handle.close();
    const failing = vi.spyOn(methods, "appendFile").mockImplementation(async function (this: FileHandle, data) {
      await this.write(String(data).slice(0, line.length + 10));
      throw new Error("disk full");
    });
    await expect(appendEvents(path, [first, first])).rejects.toThrow("disk full");
    failing.mockRestore();
    expect(readFileSync(path, "utf8")).toBe("cut");
  });

  it("writes nothing that the record cannot hold", async () => {
    const path = join(root, "r.jsonl");
    writeFileSync(path, "");
    const withCode = { ...first, text: "const secret = 1" };
    await expect(appendEvents(path, [first, withCode])).rejects.toThrow();
    expect(readFileSync(path, "utf8")).toBe("");
  });
});

describe("readRecords", () => {
  it("names the broken line", async () => {
    const path = join(root, "octo__widgets__7.jsonl");
    const source = `${line}\n${line.slice(0, 30)}\n${line}\n`;
    writeFileSync(path, source);
    const error: unknown = await readRecords(root).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(UserError);
    expect((error as UserError).message).toContain(path);
    expect((error as UserError).message).toContain("line 2");
    expect(readFileSync(path, "utf8")).toBe(source);
  });

  it("gives nothing for a missing folder and reads only .jsonl files", async () => {
    await expect(readRecords(dir)).resolves.toEqual([]);
    await save(first);
    writeFileSync(join(dir, "octo__widgets__7.md"), "# page");
    writeFileSync(join(dir, "empty.jsonl"), "");
    await expect(readRecords(dir)).resolves.toEqual([
      { path: recordPath(dir, first.unit), unit: first.unit, events: [first] },
    ]);
  });
});

describe("findRecords", () => {
  it("finds a record by any PR it holds, in one repository only", async () => {
    await save(first);
    await save(opened("octo/other#8", 8));
    await expect(unitsFor(ref(8))).resolves.toEqual(["octo/widgets#7"]);
    await expect(unitsFor({ owner: "Octo", repo: "Widgets", number: 7 })).resolves.toEqual([
      "octo/widgets#7",
    ]);
    await expect(unitsFor(ref(9))).resolves.toEqual([]);
  });

  it("puts the record named by the bottom PR first", async () => {
    await save(first);
    await save(opened("octo/widgets#8", 8));
    await expect(unitsFor(ref(8), ref(7))).resolves.toEqual(["octo/widgets#8", "octo/widgets#7"]);
    await expect(unitsFor(ref(7), ref(8))).resolves.toEqual(["octo/widgets#7", "octo/widgets#8"]);
  });
});

describe("writeRecordPage", () => {
  it("writes the page beside the record and leaves the record", async () => {
    const path = recordPath(dir, first.unit);
    await appendEvents(path, [first]);
    await writeRecordPage(path, "# old\n");
    await writeRecordPage(path, "# page\n");
    expect(readFileSync(join(dir, "octo__widgets__7.md"), "utf8")).toBe("# page\n");
    expect(readFileSync(path, "utf8")).toBe(`${line}\n`);
  });
});
