import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
});
