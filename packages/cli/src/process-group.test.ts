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

  it("shares process listeners across many concurrent groups and cleans up on release", () => {
    const beforeExit = process.listenerCount("exit");
    const beforeSigterm = process.listenerCount("SIGTERM");
    const cwd = mkdtempSync(join(tmpdir(), "prg-group-many-"));
    const started = Array.from({ length: 16 }, () =>
      spawnGroup(process.execPath, ["-e", ""], { cwd, env: {}, stderr: "ignore" }),
    );
    try {
      expect(process.listenerCount("exit") - beforeExit).toBeLessThanOrEqual(1);
      expect(process.listenerCount("SIGTERM") - beforeSigterm).toBeLessThanOrEqual(1);
    } finally {
      for (const { child, release } of started) {
        release();
        child.kill("SIGKILL");
      }
      rmSync(cwd, { recursive: true, force: true });
    }
    expect(process.listenerCount("exit")).toBe(beforeExit);
    expect(process.listenerCount("SIGTERM")).toBe(beforeSigterm);
  });
});
