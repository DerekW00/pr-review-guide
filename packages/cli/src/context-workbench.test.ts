import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CommandState, ContextInput } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alive, fakeProgram, killAll, type FakeProgram } from "./context-program.fixtures.js";
import { contextWorkbench, ANSWERS, entry, SLOW } from "./context-workbench.fixtures.js";
import { UserError } from "./errors.js";
import type { Workbench } from "./workbench.js";

const HONO = { owner: "honojs", repo: "hono", number: 5670 };

let root: string;
let program: FakeProgram;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prg-context-desk-"));
});

afterEach(() => {
  killAll(program);
  rmSync(root, { recursive: true, force: true });
});

async function desk(body: string, extra: object = {}): Promise<Workbench> {
  program = fakeProgram(root, body);
  return contextWorkbench(root, entry(program.path, extra));
}

function ask(workbench: Workbench, again = false, signal = new AbortController().signal) {
  return workbench.context(HONO, again, signal);
}

async function commandOf(workbench: Workbench): Promise<CommandState | undefined> {
  return (await workbench.unit(HONO)).about?.command;
}

describe("the context command of a unit", () => {
  it("is named in the view with the key of its answer, and gets the pull request on stdin", async () => {
    const workbench = await desk(ANSWERS);
    const command = await commandOf(workbench);
    const answer = await ask(workbench);
    expect(command).toEqual({ state: "set", name: "program", key: answer.key });
    const input: ContextInput = JSON.parse(program.calls()[0]?.input ?? "");
    expect(input).toMatchObject({
      version: 1,
      repository: "honojs/hono",
      unit: "honojs/hono#5670",
      prs: [{ number: 5670, url: "https://github.com/honojs/hono/pull/5670", body: null, author: null }],
    });
    expect(Object.keys(input.prs[0]?.files[0] ?? {})).toEqual([
      "path",
      "previousPath",
      "status",
      "additions",
      "deletions",
    ]);
  });

  it("is none, and nothing runs, without an entry", async () => {
    program = fakeProgram(root, ANSWERS);
    const workbench = await contextWorkbench(root, {});
    await expect(commandOf(workbench)).resolves.toEqual({ state: "none" });
    await expect(ask(workbench)).rejects.toBeInstanceOf(UserError);
    expect(program.calls()).toEqual([]);
  });

  it("changes its key with the arguments and not with the name or the time", async () => {
    const workbench = await desk(ANSWERS);
    const first = await commandOf(workbench);
    await contextWorkbench(root, entry(program.path, { name: "other", timeoutMs: 600 }));
    await expect(commandOf(workbench)).resolves.toEqual({ ...first, name: "other" });
    await contextWorkbench(root, { "honojs/hono": { command: [program.path, "more"] } });
    const changed = await commandOf(workbench);
    expect(changed).toMatchObject({ state: "set", name: "program" });
    expect(changed).not.toEqual(first);
  });

  it("runs once for a good answer, until asked again", async () => {
    const workbench = await desk(ANSWERS);
    const first = await ask(workbench);
    await expect(ask(workbench)).resolves.toEqual(first);
    expect(program.calls()).toHaveLength(1);
    await ask(workbench, true);
    expect(program.calls()).toHaveLength(2);
  });

  it("does not keep a failure", async () => {
    const workbench = await desk(`given(() => process.exit(1));`);
    await expect(ask(workbench)).resolves.toMatchObject({ state: "failed", reason: "exit" });
    await ask(workbench);
    expect(program.calls()).toHaveLength(2);
  });

  it("has one run for requests that come while it runs, also one that asks again", async () => {
    const workbench = await desk(SLOW);
    await commandOf(workbench);
    const [first, second] = await Promise.all([ask(workbench), ask(workbench, true)]);
    expect(second).toEqual(first);
    expect(program.calls()).toHaveLength(1);
  });

  it("goes on while one request still waits, and ends when the last one leaves", async () => {
    const workbench = await desk(`hang();`);
    await commandOf(workbench);
    const [first, second] = [new AbortController(), new AbortController()];
    const one = expect(ask(workbench, false, first.signal)).rejects.toThrow("aborted");
    const two = expect(ask(workbench, false, second.signal)).rejects.toThrow("aborted");
    await vi.waitFor(() => expect(program.pids()).toHaveLength(1), 10_000);
    first.abort();
    await one;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(program.pids().filter(alive)).toHaveLength(1);
    second.abort();
    await two;
    await vi.waitFor(() => expect(program.pids().filter(alive)).toEqual([]), 5000);
  });

  it("writes nothing of the answer to disk", async () => {
    const workbench = await desk(`given(() => process.stdout.write(JSON.stringify({ version: 1, sections: [], notes: ["OUTPUT" + "-SENTINEL"] })));`);
    await commandOf(workbench);
    await expect(ask(workbench)).resolves.toMatchObject({ notes: ["OUTPUT-SENTINEL"] });
    writeFileSync(join(root, "marker"), "");
    const kept = readdirSync(root, { recursive: true, encoding: "utf8" })
      .map((name) => join(root, name))
      .filter((path) => statSync(path).isFile())
      .map((path) => readFileSync(path, "utf8"));
    expect(kept.filter((text) => text.includes("OUTPUT-SENTINEL"))).toEqual([]);
  });
});
