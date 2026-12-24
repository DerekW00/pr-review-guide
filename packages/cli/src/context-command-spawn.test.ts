import { describe, expect, it, vi } from "vitest";
import { runContextCommand } from "./context-command.js";
import type * as ProcessGroup from "./process-group.js";

vi.mock("./process-group.js", async (original) => {
  const group = await original<typeof ProcessGroup>();
  return {
    ...group,
    spawnGroup: (...given: Parameters<typeof group.spawnGroup>) => {
      const spawned = group.spawnGroup(...given);
      Object.assign(spawned.child, { stdin: undefined, stdout: undefined, stderr: undefined });
      return spawned;
    },
  };
});

describe("runContextCommand when the system cannot open the pipes", () => {
  it("says that the program did not start and leaves no unhandled error", async () => {
    const before = process.listenerCount("exit");
    const answer = await runContextCommand(
      { command: ["/missing/program"], name: "program", timeoutMs: 500 },
      "{}",
      new AbortController().signal,
    );
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(answer).toEqual({ state: "failed", reason: "not_found", detail: "prg cannot start /missing/program (ENOENT)" });
    expect(process.listenerCount("exit")).toBe(before);
  });
});
