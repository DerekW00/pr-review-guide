import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { spawnGroup } from "./process-group.js";

describe("spawnGroup", () => {
  it("does not throw when prg ends and the working folder cannot be removed", () => {
    const cwd = mkdtempSync(join(tmpdir(), "prg-group-test-"));
    const locked = join(cwd, "locked");
    mkdirSync(locked);
    writeFileSync(join(locked, "file"), "");
    chmodSync(locked, 0o500);
    const before = process.listeners("exit");
    const { child, release } = spawnGroup(process.execPath, ["-e", ""], { cwd, env: {}, stderr: "ignore" });
    const [onExit] = process.listeners("exit").filter((each) => !before.includes(each));
    try {
      expect(() => onExit?.(0)).not.toThrow();
      expect(onExit).toBeDefined();
    } finally {
      release();
      child.kill("SIGKILL");
      chmodSync(locked, 0o700);
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("removes the named folder, not only the working folder, when prg ends", () => {
    const folder = mkdtempSync(join(tmpdir(), "prg-group-test-"));
    const cwd = join(folder, "work");
    mkdirSync(cwd);
    writeFileSync(join(folder, "system.md"), "");
    const before = process.listeners("exit");
    const options = { cwd, folder, env: {}, stderr: "ignore" } as const;
    const { child, release } = spawnGroup(process.execPath, ["-e", ""], options);
    const [onExit] = process.listeners("exit").filter((each) => !before.includes(each));
    try {
      onExit?.(0);
      expect(existsSync(folder)).toBe(false);
    } finally {
      release();
      child.kill("SIGKILL");
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
