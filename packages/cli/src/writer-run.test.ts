import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gather } from "./fake-api.fixtures.js";
import { createRun, linesOf, sweepRuns, type ChildOptions, type WriterRun } from "./writer-run.js";

const KEY = "sentinel-key";
const NODE = process.execPath;
const WAITS = "setInterval(() => undefined, 1000);";

let temp: string;
let runs: WriterRun[];

beforeEach(() => {
  temp = realpathSync(mkdtempSync(join(tmpdir(), "prg-run-test-")));
  vi.stubEnv("TMPDIR", temp);
  runs = [];
});

afterEach(async () => {
  await Promise.all(runs.map((run) => run.remove()));
  vi.unstubAllEnvs();
  rmSync(temp, { recursive: true, force: true });
});

async function newRun(): Promise<WriterRun> {
  const run = await createRun();
  runs.push(run);
  return run;
}

function options(extra: Partial<ChildOptions> = {}): ChildOptions {
  return { limitMs: 10_000, signal: new AbortController().signal, ...extra };
}

function script(run: WriterRun, source: string, extra: Partial<ChildOptions> = {}) {
  return run.output(NODE, ["-e", source], options(extra));
}

function alive(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

async function firstLine(lines: AsyncIterable<string>): Promise<string> {
  for await (const line of lines) return line;
  throw new Error("no line");
}

describe("the environment of a child", () => {
  it("holds allowed names and the added ones, and no other variable of prg", async () => {
    for (const name of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "CLAUDE_CODE_USE_BEDROCK", "UNKNOWN_NAME"]) {
      vi.stubEnv(name, KEY);
    }
    vi.stubEnv("LANG", "C");
    vi.stubEnv("TZ", "UTC");
    const run = await newRun();
    const env = { HOME: run.dir, CODEX_HOME: "/codex", TZ: undefined };
    const { stdout } = await script(run, "console.log(JSON.stringify(process.env))", { env });
    expect(stdout).not.toContain(KEY);
    expect(JSON.parse(stdout)).toMatchObject({ HOME: run.dir, CODEX_HOME: "/codex", LANG: "C", TMPDIR: temp });
    expect(JSON.parse(stdout)).not.toHaveProperty("TZ");
  });
});

describe("the folder of a call", () => {
  it("is new, closed to others and has an empty working folder, where the child starts", async () => {
    const run = await newRun();
    const other = await newRun();
    expect(other.dir).not.toBe(run.dir);
    expect(statSync(run.dir).mode & 0o777).toBe(0o700);
    expect(readdirSync(run.work)).toEqual([]);
    expect((await script(run, "process.stdout.write(process.cwd())")).stdout).toBe(run.work);
  });

  it("goes without the file that a link in it names", async () => {
    const target = join(temp, "sign-in.json");
    writeFileSync(target, "kept");
    const run = await newRun();
    mkdirSync(join(run.dir, "home"));
    symlinkSync(target, join(run.dir, "home", "auth.json"));
    await run.remove();
    expect(existsSync(run.dir)).toBe(false);
    expect(readFileSync(target, "utf8")).toBe("kept");
  });

  it("goes only after the child in it has ended, also one that ignores the first signal", async () => {
    const run = await newRun();
    const child = run.start(NODE, ["-e", `process.on("SIGTERM", () => undefined); console.log(process.pid); ${WAITS}`], options());
    const pid = Number(await firstLine(child.lines));
    expect(alive(pid)).toBe(true);
    await run.remove();
    expect(alive(pid)).toBe(false);
    expect(existsSync(run.dir)).toBe(false);
    expect(await child.ended).toMatchObject({ how: "stopped" });
  });
});

describe("a child", () => {
  it("gets the input, and its output, errors and exit code come back", async () => {
    const source = 'process.stdin.on("data", (each) => { console.log(`got ${each}`); console.error("said"); process.exitCode = 3; })';
    expect(await script(await newRun(), source, { input: "the prompt" })).toEqual({
      how: "ended",
      code: 3,
      stdout: "got the prompt\n",
      stderr: "said\n",
    });
  });

  it("is ended with its helpers at the time limit", async () => {
    const run = await newRun();
    const source = `const { spawn } = require("node:child_process");
      const helper = spawn(process.execPath, ["-e", ${JSON.stringify(WAITS)}], { stdio: "inherit" });
      console.log(helper.pid); ${WAITS}`;
    const { how, stdout } = await script(run, source, { limitMs: 700 });
    expect(how).toBe("timed_out");
    expect(Number(stdout)).toBeGreaterThan(0);
    await vi.waitFor(() => expect(alive(Number(stdout))).toBe(false));
  });

  it("is ended by the signal of the caller, and none starts after it", async () => {
    const run = await newRun();
    const caller = new AbortController();
    const child = run.start(NODE, ["-e", `console.log("on"); ${WAITS}`], options({ signal: caller.signal }));
    await firstLine(child.lines);
    caller.abort();
    expect(await child.ended).toMatchObject({ how: "stopped" });
    const late = await script(run, 'require("node:fs").writeFileSync("ran", "")', { signal: caller.signal });
    expect(late).toMatchObject({ how: "stopped", stdout: "" });
    expect(existsSync(join(run.work, "ran"))).toBe(false);
  });

  it("keeps stdout open for SIGTERM when a reader leaves child.lines while the child still writes", async () => {
    const run = await newRun();
    const marker = join(temp, "sigterm-received");
    const source = `
      const { writeFileSync } = require("node:fs");
      process.on("SIGTERM", () => { writeFileSync(${JSON.stringify(marker)}, "ok"); process.exit(143); });
      console.log("first");
      setInterval(() => process.stdout.write("more\\n"), 2);
    `;
    const child = run.start(NODE, ["-e", source], options());
    expect(await firstLine(child.lines)).toBe("first");
    await new Promise((resolve) => setTimeout(resolve, 20));
    await run.remove();
    expect(await child.ended).toMatchObject({ how: "stopped" });
    expect(existsSync(marker)).toBe(true);
  });

  it("does not hold the call when a helper outside its group keeps the output open", async () => {
    const run = await newRun();
    const source = `const { spawn } = require("node:child_process");
      const helper = spawn(process.execPath, ["-e", ${JSON.stringify(WAITS)}], { detached: true, stdio: ["ignore", 1, 2] });
      console.log(helper.pid); process.exit(0);`;
    const { how, stdout } = await script(run, source);
    process.kill(Number(stdout), "SIGKILL");
    expect(how).toBe("ended");
  });

  it("that is not installed is told apart", async () => {
    const run = await newRun();
    const child = run.start("prg-no-such-program", [], options());
    expect(await child.ended).toMatchObject({ how: "not_found", code: null });
    expect(await gather(child.lines)).toEqual([]);
  });
});

describe("a child that writes without an end", () => {
  const FLOOD = `const more = () => process.stdout.write("x".repeat(1 << 20), more); more();`;

  it("is stopped, and its output has a limit", async () => {
    const { how, stdout } = await script(await newRun(), FLOOD);
    expect(how).toBe("too_large");
    expect(stdout.length).toBeLessThanOrEqual(16 * 1024 * 1024);
  });

  it("is stopped also when its lines are read", async () => {
    const child = (await newRun()).start(NODE, ["-e", FLOOD], options());
    const lines = await gather(child.lines);
    expect((await child.ended).how).toBe("too_large");
    expect(lines.join("").length).toBeLessThanOrEqual(16 * 1024 * 1024);
  });

  it("is told apart also when it has already ended", async () => {
    const source = `process.stdout.write("x".repeat(17 << 20))`;
    expect((await script(await newRun(), source)).how).toBe("too_large");
  });
});

describe("linesOf", () => {
  it("joins the pieces of a line and keeps a last line without an end", async () => {
    async function* pieces() {
      yield '{"a":';
      yield '1}\n{"b":2}\n{"c"';
      yield ":3}";
    }
    expect(await gather(linesOf(pieces()))).toEqual(['{"a":1}', '{"b":2}', '{"c":3}']);
  });
});

describe("sweepRuns", () => {
  it("removes the folders of a prg that is gone, and nothing else", async () => {
    const { pid } = spawnSync(NODE, ["-e", ""]);
    const target = join(temp, "sign-in.json");
    writeFileSync(target, "kept");
    const left = join(temp, `prg-writer-${pid}-abc123`);
    mkdirSync(left);
    symlinkSync(target, join(left, "auth.json"));
    const mine = await newRun();
    const others = ["prg-writer-notes", `prg-writer-${process.ppid}-abc123`, `prg-claude-${pid}-abc123`];
    for (const name of others) mkdirSync(join(temp, name));
    await sweepRuns();
    expect(existsSync(left)).toBe(false);
    expect(existsSync(mine.dir)).toBe(true);
    for (const name of others) expect(existsSync(join(temp, name))).toBe(true);
    expect(readFileSync(target, "utf8")).toBe("kept");
  });
});
