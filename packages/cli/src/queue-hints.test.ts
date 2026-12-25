import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readQueueHints } from "./queue-hints.js";

const NOW = new Date("2026-12-25T12:00:00-08:00");
const READ_AT = "2026-12-25T09:00:00-08:00";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "prg-hints-test-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function fileWith(prs: unknown, over: Record<string, unknown> = {}): string {
  return JSON.stringify({ version: 1, readAt: READ_AT, prs, ...over });
}

async function read(source: string) {
  const path = join(dir, "queue-hints.json");
  await writeFile(path, source);
  const written = new Date(2026, 11, 3, 12);
  await utimes(path, written, written);
  return readQueueHints(dir, NOW);
}

const one = { "55": { label: "W-9", due: "2026-12-26" } };

describe("readQueueHints", () => {
  it("gives nothing and says nothing without a file or a folder", async () => {
    expect(await readQueueHints(dir, NOW)).toEqual({ dues: new Map(), notice: null });
    expect(await readQueueHints(join(dir, "none"), NOW)).toEqual({ dues: new Map(), notice: null });
  });

  it("reads dues and urgent marks by PR number and leaves the file as it was", async () => {
    const source = fileWith({ ...one, "61": { label: "W-12", urgent: true } });
    const hints = await read(source);
    expect(hints).toEqual({
      dues: new Map([
        [55, { label: "W-9", due: "2026-12-26", urgent: false }],
        [61, { label: "W-12", due: null, urgent: true }],
      ]),
      notice: null,
    });
    expect(await readFile(join(dir, "queue-hints.json"), "utf8")).toBe(source);
    expect(await readdir(dir)).toEqual(["queue-hints.json"]);
  });

  it("makes control characters in a label visible", async () => {
    const hints = await read(fileWith({ "55": { label: "W\n\u202e9", urgent: true } }));
    expect(hints.dues.get(55)?.label).toBe("W\uFFFD\\u202E9");
  });

  it("takes a label of 40 characters and 500 PRs", async () => {
    const prs = Object.fromEntries(
      Array.from({ length: 500 }, (_, index) => [String(index + 1), { label: "x".repeat(40), urgent: true }]),
    );
    expect((await read(fileWith(prs))).dues.size).toBe(500);
  });

  it.each([
    ["48 hours old", "2026-12-23T12:00:00-08:00"],
    ["from this moment", "2026-12-25T12:00:00-08:00"],
  ])("uses a file that is %s", async (_, readAt) => {
    expect((await read(fileWith(one, { readAt }))).dues.size).toBe(1);
  });

  it.each([
    ["older than 48 hours", "2026-12-21T09:00:00-08:00", "21 Dec"],
    ["one second too old", "2026-12-23T11:59:59-08:00", "23 Dec"],
    ["in the future", "2026-12-25T12:00:01-08:00", "25 Dec"],
  ])("does not use a file that is %s", async (_, readAt, day) => {
    expect(await read(fileWith(one, { readAt }))).toEqual({
      dues: new Map(),
      notice: `Ticket dates not used: the file is from ${day}`,
    });
  });

  const many = Object.fromEntries(Array.from({ length: 501 }, (_, index) => [String(index + 1), one["55"]]));

  it.each([
    ["an unknown version", fileWith(one, { version: 2 })],
    ["an unknown key", fileWith(one, { note: "x" })],
    ["an unknown key in a PR", fileWith({ "55": { ...one["55"], title: "x" } })],
    ["a key that is no PR number", fileWith({ "055": one["55"] })],
    ["a day that is not in the calendar", fileWith({ "55": { label: "W-9", due: "2026-02-29" } })],
    ["a PR with no due and no urgent", fileWith({ "55": { label: "W-9" } })],
    ["a label over 40 characters", fileWith({ "55": { label: "x".repeat(41), urgent: true } })],
    ["more than 500 PRs", fileWith(many)],
  ])("does not use a file with %s", async (_, source) => {
    expect(await read(source)).toEqual({ dues: new Map(), notice: "Ticket dates not used: the file is from 25 Dec" });
  });

  it.each([
    ["is not JSON", "{"],
    ["has no time of reading", JSON.stringify({ version: 1, prs: one })],
    ["is over 256 KiB", fileWith(one) + " ".repeat(256 * 1024)],
  ])("names the day of the last write when the file %s", async (_, source) => {
    expect(await read(source)).toEqual({ dues: new Map(), notice: "Ticket dates not used: the file is from 3 Dec" });
  });

  it("does not fail on a folder in the place of the file", async () => {
    await mkdir(join(dir, "queue-hints.json"));
    const hints = await readQueueHints(dir, NOW);
    expect(hints.dues.size).toBe(0);
    expect(hints.notice).toMatch(/^Ticket dates not used: the file is from /);
  });
});
