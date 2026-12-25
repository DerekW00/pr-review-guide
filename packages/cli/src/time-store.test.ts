import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PartKey, RecordEvent, TIME_LIMITS, TimeFile, type AddedTime } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UserError } from "./errors.js";
import { appendEvents, readRecords, recordPath } from "./record-store.js";
import {
  deleteTimes,
  keepTime,
  MOST_TIME_FILES,
  readingIsOn,
  readTime,
  readTimes,
  switchPath,
  timePath,
  turnReading,
} from "./time-store.js";

const UNIT = "octo/widgets#12";
const DAY = "2026-12-25";
const size = { unit: UNIT, depth: "Standard" as const, lines: 120, prs: 1 };

let root: string;
let dir: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prg-time-"));
  dir = join(root, "records");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function section(occurrence: number, seconds = 30, path = "src/a.ts"): AddedTime {
  const first = PartKey.parse({ pr: 12, path, contentHash: "0123456789abcdef", occurrence });
  return { first, lines: 4, seconds, endSeen: true };
}

function keep(added: readonly AddedTime[], unit = UNIT) {
  return keepTime(root, dir, { ...size, unit }, added, DAY);
}

function fileOf(unit: string, over: object = {}): string {
  return JSON.stringify({ version: 1, ...size, unit, last: null, sections: [], concepts: [], ...over });
}

function put(name: string, content: string): string {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
}

describe("keepTime", () => {
  it("writes one file beside the record, for the owner alone, and leaves no draft", async () => {
    expect(timePath(dir, UNIT)).toBe(join(dir, "octo__widgets__12.time.json"));
    await keep([section(0)]);
    await keep([section(0), { concept: "Partial index" }]);
    expect(readdirSync(dir)).toEqual(["octo__widgets__12.time.json"]);
    expect(statSync(timePath(dir, UNIT)).mode & 0o777).toBe(0o600);
    expect(await readTime(dir, UNIT)).toMatchObject({
      ...size,
      sections: [{ seconds: 60, day: DAY }],
      concepts: [{ name: "Partial index", day: DAY }],
    });
  });

  it("writes nothing when there is nothing to add", async () => {
    expect(await keep([])).toBeNull();
    expect(existsSync(dir)).toBe(false);
  });

  it("can read back a file at the size limit", async () => {
    const long = "d/".repeat(400);
    for (let from = 0; from < 400; from += 50) {
      await keep(Array.from({ length: 50 }, (_, index) => section(from + index, 1, long)));
    }
    expect(statSync(timePath(dir, UNIT)).size).toBeGreaterThan(TIME_LIMITS.bytes - 2000);
    expect(await readTime(dir, UNIT)).toMatchObject({ unit: UNIT });
  });

  it("loses nothing when many times and many record events arrive together", async () => {
    const path = recordPath(dir, UNIT);
    const event = RecordEvent.parse({ type: "unit_opened", at: "2026-12-25T10:00:00Z", unit: UNIT, commit: "aaa111", prs: [12] });
    const rounds = Array.from({ length: 60 }, (_, index) => index);
    await Promise.all(rounds.flatMap((index) => [keep([section(index % 6, 7)]), appendEvents(path, [event])]));
    const [record] = await readRecords(dir);
    expect(record?.events).toEqual(rounds.map(() => event));
    const time = TimeFile.parse(JSON.parse(readFileSync(timePath(dir, UNIT), "utf8")));
    expect(time.sections.map(({ seconds }) => seconds)).toEqual(Array.from({ length: 6 }, () => 70));
    expect(readdirSync(dir)).toHaveLength(2);
  });

  it.skipIf(process.getuid?.() === 0)("fails when the folder cannot be written, so the page can send again", async () => {
    mkdirSync(dir, { mode: 0o500 });
    await expect(keep([section(0)])).rejects.toBeInstanceOf(UserError);
  });
});

describe("a file that is not a time file of this version", () => {
  const name = "octo__widgets__12.time.json";
  const cases: readonly (readonly [string, string])[] = [
    ["broken", "{"],
    ["of a later version", fileOf(UNIT, { version: 2 })],
    ["with another key", fileOf(UNIT, { note: "mine" })],
    ["of another unit", fileOf("octo/widgets#13")],
    ["with no unit id", fileOf("../../widgets")],
    ["too large", `${fileOf(UNIT)}${" ".repeat(TIME_LIMITS.bytes)}`],
  ];

  it.each(cases)("%s: counts as no data, is not written or deleted, and is named", async (_what, content) => {
    const path = put(name, content);
    expect(await keep([section(0)])).toBe("unreadable");
    expect(await readTimes([dir])).toEqual([]);
    await expect(deleteTimes(root, [dir])).rejects.toThrow(path);
    expect(readFileSync(path, "utf8")).toBe(content);
    expect(readdirSync(dir)).toEqual([name]);
  });

  it("a symbolic link: is not read, written or deleted, and neither is its target", async () => {
    mkdirSync(dir);
    const target = join(root, name);
    writeFileSync(target, fileOf(UNIT));
    symlinkSync(target, join(dir, name));
    expect(await keep([section(0)])).toBe("unreadable");
    expect(await readTimes([dir])).toEqual([]);
    await expect(deleteTimes(root, [dir])).rejects.toThrow(join(dir, name));
    expect(readFileSync(target, "utf8")).toBe(fileOf(UNIT));
    expect(readdirSync(dir)).toEqual([name]);
  });
});

describe("readTimes", () => {
  it("reads every folder, and leaves out one that it cannot read", async () => {
    await keep([section(0)]);
    const other = join(root, "other");
    await keepTime(root, other, { ...size, unit: "octo/gears#3" }, [section(0)], DAY);
    const locked = join(root, "locked");
    writeFileSync(locked, "a file");
    const units = (await readTimes([dir, join(root, "none"), locked, other])).map(({ unit }) => unit);
    expect(units.sort()).toEqual(["octo/gears#3", UNIT]);
  });

  it("reads the newest files up to the limit", async () => {
    for (let number = 1; number <= MOST_TIME_FILES + 5; number += 1) {
      const path = put(`octo__widgets__${number}.time.json`, fileOf(`octo/widgets#${number}`));
      const written = new Date(2026, 0, 1, 0, number);
      utimesSync(path, written, written);
    }
    const units = (await readTimes([dir])).map(({ unit }) => unit);
    expect(units).toHaveLength(MOST_TIME_FILES);
    expect(units[0]).toBe(`octo/widgets#${MOST_TIME_FILES + 5}`);
    expect(units).toContain(`octo/widgets#${MOST_TIME_FILES + 5}`);
    expect(units).not.toContain("octo/widgets#5");
  });

  it("counts a unit once when two folders hold it", async () => {
    await keep([section(0)]);
    const other = join(root, "other");
    await keepTime(root, other, size, [section(0)], DAY);
    expect(await readTimes([dir, other])).toHaveLength(1);
  });
});

describe("deleteTimes", () => {
  it("deletes the time files of the given folders and no other name", async () => {
    await keep([section(0)]);
    await keep([section(0)], "octo/widgets#13");
    const outside = join(root, "outside");
    await keepTime(root, outside, size, [section(0)], DAY);
    const others = [
      "octo__widgets__12.jsonl",
      "octo__widgets__12.md",
      "octo__widgets__12.time.json.bak",
      "octo__widgets__12.time.json.tmp",
      "octo__widgets__x.time.json",
      "octo__widgets.time.json",
      "queue-hints.json",
      "time.json",
    ];
    for (const name of others) put(name, fileOf(UNIT));
    await deleteTimes(root, [dir, join(root, "none")]);
    expect(readdirSync(dir).sort()).toEqual([...others].sort());
    expect(readdirSync(outside)).toEqual(["octo__widgets__12.time.json"]);
  });

  it("deletes a draft that a stopped write left", async () => {
    put("octo__widgets__12.time.json.96645.5d56328a159b.tmp", fileOf(UNIT));
    put("octo__widgets__13.time.json.7.0123456789ab.tmp", "");
    await deleteTimes(root, [dir]);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("deletes in every other folder, and in the same one, when a folder or a file cannot be read", async () => {
    const bad = join(root, "bad");
    writeFileSync(bad, "a file");
    const broken = put("octo__widgets__11.time.json", "{");
    await keep([section(0)]);
    const deleting = deleteTimes(root, [bad, dir]);
    await expect(deleting).rejects.toBeInstanceOf(UserError);
    await expect(deleting).rejects.toThrow(bad);
    await expect(deleting).rejects.toThrow(broken);
    expect(readdirSync(dir)).toEqual(["octo__widgets__11.time.json"]);
  });

  it("deletes also what an earlier time message still writes", async () => {
    const writes = [1, 2, 3].map((number) => keep([section(0)], `octo/widgets#${number}`));
    await deleteTimes(root, [dir]);
    await Promise.all(writes);
    expect(readdirSync(dir)).toEqual([]);
  });

  it.skipIf(process.getuid?.() === 0)("says which files it could not delete", async () => {
    await keep([section(0)]);
    chmodSync(dir, 0o500);
    try {
      await expect(deleteTimes(root, [dir])).rejects.toThrow("octo__widgets__12.time.json");
    } finally {
      chmodSync(dir, 0o700);
    }
  });
});

describe("the switch", () => {
  it("is on without a file, and keeps what the reader chose", async () => {
    expect(await readingIsOn(root)).toBe(true);
    await turnReading(root, false);
    expect(await readingIsOn(root)).toBe(false);
    expect(JSON.parse(readFileSync(switchPath(root), "utf8"))).toEqual({ version: 1, on: false });
    await turnReading(root, true);
    expect(await readingIsOn(root)).toBe(true);
  });

  it.each(["{", JSON.stringify({ version: 2, on: true }), JSON.stringify({ version: 1, on: "yes" })])(
    "is off with a broken file, and does not write over it: %s",
    async (content) => {
      writeFileSync(switchPath(root), content);
      expect(await readingIsOn(root)).toBe(false);
      await turnReading(root, false);
      await expect(turnReading(root, true)).rejects.toBeInstanceOf(UserError);
      expect(readFileSync(switchPath(root), "utf8")).toBe(content);
    },
  );

  it("is off when the file is a link to nothing, and keeps the link", async () => {
    symlinkSync(join(root, "gone.json"), switchPath(root));
    expect(await readingIsOn(root)).toBe(false);
    await expect(turnReading(root, true)).rejects.toBeInstanceOf(UserError);
    expect(lstatSync(switchPath(root)).isSymbolicLink()).toBe(true);
  });

  it("lets no write through after it is off", async () => {
    await keep([section(0)]);
    const before = readFileSync(timePath(dir, UNIT), "utf8");
    const off = turnReading(root, false);
    expect(await keep([section(0)])).toBe("off");
    await off;
    expect(readFileSync(timePath(dir, UNIT), "utf8")).toBe(before);
  });
});
