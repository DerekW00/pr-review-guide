import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alive, fakeProgram, killAll, type FakeProgram } from "./context-program.fixtures.js";
import { contextWorkbench, ANSWERS, entry } from "./context-workbench.fixtures.js";
import { startServer, TOKEN_HEADER, type RunningServer } from "./server.js";
import type { Workbench } from "./workbench.js";

const UNIT = encodeURIComponent("honojs/hono#5670");

let root: string;
let program: FakeProgram;
let workbench: Workbench;
let server: RunningServer;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prg-context-route-"));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await server.close();
  killAll(program);
  rmSync(root, { recursive: true, force: true });
});

async function serve(body: string, contextCommand?: object): Promise<void> {
  program = fakeProgram(root, body);
  workbench = await contextWorkbench(root, contextCommand ?? entry(program.path));
  server = await startServer(workbench, new Map());
}

function get(query: string, signal: AbortSignal | null = null): Promise<Response> {
  return fetch(`${server.origin}/api/unit/context?${query}`, { headers: { [TOKEN_HEADER]: server.token }, signal });
}

describe("GET /api/unit/context", () => {
  it("answers with the output of the command, and runs it again on again=1", async () => {
    await serve(ANSWERS);
    const first = await get(`ref=${UNIT}&again=0`);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ state: "ok", sections: [] });
    await get(`ref=${UNIT}&again=0`);
    expect(program.calls()).toHaveLength(1);
    await get(`ref=${UNIT}&again=1`);
    expect(program.calls()).toHaveLength(2);
  });

  it.each([`ref=${UNIT}`, `ref=${UNIT}&again=yes`, "again=0", "ref=nothing&again=0"])("refuses %s", async (query) => {
    await serve(ANSWERS);
    expect((await get(query)).status).toBe(400);
    expect(program.calls()).toEqual([]);
  });

  it("answers 409 when no command is set", async () => {
    await serve(ANSWERS, {});
    const answer = await get(`ref=${UNIT}&again=0`);
    expect(answer.status).toBe(409);
    expect(await answer.json()).toEqual({ error: expect.any(String) });
  });

  it("logs the frames of an unexpected error and not its message", async () => {
    await serve(ANSWERS);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(workbench, "context").mockRejectedValue(new TypeError("PRIVATE-TEXT"));
    expect((await get(`ref=${UNIT}&again=0`)).status).toBe(500);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(String(logged.mock.calls[0]?.[0])).toMatch(/^TypeError\n\s+at /);
    expect(String(logged.mock.calls[0]?.[0])).not.toContain("PRIVATE-TEXT");
  });

  it("ends the command when the request is dropped, and logs nothing", async () => {
    await serve(`hang();`);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const dropped = new AbortController();
    const answer = expect(get(`ref=${UNIT}&again=0`, dropped.signal)).rejects.toThrow();
    await vi.waitFor(() => expect(program.pids()).toHaveLength(1), 10_000);
    dropped.abort();
    await answer;
    await vi.waitFor(() => expect(program.pids().filter(alive)).toEqual([]), 5000);
    expect(logged).not.toHaveBeenCalled();
  });
});
