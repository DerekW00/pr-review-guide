import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type * as files from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appendJsonLines } from "./json-lines.js";

const FULL_DISK = "disk is full";

vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof files>();
  return {
    ...real,
    open: async (...args: Parameters<typeof real.open>) => {
      const file = await real.open(...args);
      const append = file.appendFile.bind(file);
      file.appendFile = async (data, options) => {
        if (!String(data).includes("full")) return append(data, options);
        await new Promise((resolve) => setTimeout(resolve, 50));
        await append('{"half', options);
        throw new Error(FULL_DISK);
      };
      return file;
    },
  };
});

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "prg-lines-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("appendJsonLines", () => {
  it("keeps a line that is written while another write fails", async () => {
    const path = join(dir, "log.jsonl");
    const results = await Promise.allSettled([
      appendJsonLines(path, [{ id: "first" }]),
      appendJsonLines(path, [{ id: "full" }]),
      appendJsonLines(path, [{ id: "last" }]),
    ]);
    expect(results.map(({ status }) => status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
    expect(readFileSync(path, "utf8")).toBe('{"id":"first"}\n{"id":"last"}\n');
  });
});
