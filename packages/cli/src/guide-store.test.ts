import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ContentHash, StoredGuide } from "@prg/core";
import { afterEach, describe, expect, it } from "vitest";
import { guidePath, readGuide, writeGuide } from "./guide-store.js";

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "prg-guide-store-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function sampleGuide(summary: string): StoredGuide {
  const contentHash = "0123456789abcdef" as ContentHash;
  return {
    unit: "octo/widgets#7",
    commits: [{ pr: 7, commit: "abc123" }],
    summary,
    stops: [
      {
        title: "One",
        reason: "Changed.",
        cite: { part: { pr: 7, path: "src/a.ts", contentHash, occurrence: 0 }, line: 1 },
        hunks: [{ pr: 7, path: "src/a.ts", contentHash, occurrence: 0 }],
      },
    ],
    context: [],
    question: "What changed?",
    raiseDepth: null,
  };
}

describe("writeGuide", () => {
  it("handles concurrent writes for the same unit and restricts mode to owner", async () => {
    const configDir = tempDir();
    await Promise.all([
      writeGuide(configDir, sampleGuide("first")),
      writeGuide(configDir, sampleGuide("second")),
      writeGuide(configDir, sampleGuide("third")),
    ]);
    const stored = await readGuide(configDir, "octo/widgets#7");
    expect(stored).not.toBeNull();
    expect(stored).not.toBe("unreadable");
    if (process.platform !== "win32") {
      expect(statSync(guidePath(configDir, "octo/widgets#7")).mode & 0o077).toBe(0);
    }
  });
});
