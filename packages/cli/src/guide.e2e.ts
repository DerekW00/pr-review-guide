import { execFile, spawn, type ChildProcessByStdio } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Guide, GuideView, PrInfo, UnitAction, UnitView } from "@prg/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const MAIN = "packages/cli/dist/main.js";
const UNIT = "better-auth/better-auth#13094";
const OPENED = "better-auth/better-auth#13095";
const STORED = "better-auth__better-auth__13094.json";
const RECORD = "better-auth__better-auth__13094.jsonl";
const FIXTURE_GUIDE = join(repo, "fixtures", "guides", STORED);
const REFUSED_WORDING = /\bapprov\w*|\bLGTM\b|\d\s*%/i;

interface Exported {
  readonly hunks: readonly { readonly id: string; readonly lines: readonly { line: number; text: string }[] }[];
}

interface Failed {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

let root: string;
let records: string;
let guides: string;
let marker: string;
let env: NodeJS.ProcessEnv;
let opened: ChildProcessByStdio<null, Readable, Readable> | undefined;
let url: URL;
let token: string;

function settings(route: "agent" | "off" | null): void {
  const name = "better-auth/better-auth";
  writeFileSync(
    join(root, "settings.json"),
    JSON.stringify({ recordDirs: { [name]: records }, ...(route ? { modelRoute: { [name]: route } } : {}) }),
  );
}

function flags(): string[] {
  return ["--fixtures", "fixtures", "--config-dir", root];
}

async function prg(...args: string[]): Promise<string> {
  const done = await promisify(execFile)(process.execPath, [MAIN, ...args, ...flags()], { cwd: repo, env });
  return done.stdout;
}

async function refused(...args: string[]): Promise<Failed> {
  try {
    await prg(...args);
  } catch (error) {
    return error as Failed;
  }
  throw new Error(`prg ${args.join(" ")} did not fail`);
}

async function open(): Promise<void> {
  const child = spawn(process.execPath, [MAIN, "open", OPENED, ...flags()], {
    cwd: repo,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  opened = child;
  let stdout = "";
  let stderr = "";
  child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
  const line = await new Promise<string>((resolve, reject) => {
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
      const end = stdout.indexOf("\n");
      if (end >= 0) resolve(stdout.slice(0, end));
    });
    child.once("error", reject);
    child.once("exit", (code) => reject(new Error(`open exited with ${code}: ${stderr}`)));
  });
  url = new URL(line);
  token = new URLSearchParams(url.hash.slice(1)).get("token") ?? "";
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "prg-guide-e2e-"));
  records = join(root, "records");
  guides = join(root, "guides");
  marker = join(root, "gh-was-called");
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "gh"), `#!/bin/sh\n: > '${marker}'\nexit 1\n`);
  chmodSync(join(bin, "gh"), 0o755);
  env = { ...process.env, HOME: root, PATH: `${bin}${delimiter}${process.env["PATH"]}` };
});

afterAll(() => {
  opened?.kill();
  rmSync(root, { recursive: true, force: true });
});

async function unitBody(): Promise<string> {
  const response = await fetch(new URL(`/api/unit?ref=${encodeURIComponent(OPENED)}`, url.origin), {
    headers: { "x-prg-token": token },
  });
  expect(response.status).toBe(200);
  return response.text();
}

async function unit(): Promise<UnitView> {
  return JSON.parse(await unitBody()) as UnitView;
}

async function done(action: UnitAction): Promise<UnitView> {
  const response = await fetch(new URL("/api/unit/actions", url.origin), {
    method: "POST",
    headers: { "x-prg-token": token, "content-type": "application/json" },
    body: JSON.stringify({ ref: OPENED, action }),
  });
  expect(response.status).toBe(200);
  return (await response.json()) as UnitView;
}

function openGuide(guide: GuideView | undefined) {
  if (guide?.state !== "open") throw new Error(`guide is ${guide?.state}`);
  return guide;
}

function changedLines(): string[] {
  const folder = join(repo, "fixtures", "prs");
  return readdirSync(folder).flatMap((name) =>
    (JSON.parse(readFileSync(join(folder, name), "utf8")) as PrInfo).files.flatMap((file) =>
      (file.patch ?? "")
        .split("\n")
        .filter((line) => line.startsWith("+") || line.startsWith("-"))
        .map((line) => line.slice(1).trim())
        .filter((line) => line.length >= 12),
    ),
  );
}

function leaked(saved: string, texts: readonly string[]): string[] {
  return texts.filter((text) => saved.includes(text) || saved.includes(JSON.stringify(text).slice(1, -1)));
}

describe("the model route of the built tool on fixtures", () => {
  it("is off until set, checks a guide, shows it before any mark and keeps its text out of the record", async () => {
    const written = JSON.parse(readFileSync(FIXTURE_GUIDE, "utf8")) as Guide;
    const guideTexts = [
      written.summary!,
      ...written.stops.flatMap((stop) => [stop.title, stop.reason, stop.look!]),
      ...written.concepts!.flatMap(({ name, explains, here, question, points }) => [
        name,
        explains,
        here.text,
        question,
        ...points,
      ]),
      ...written.context.map((each) => each.text),
      written.question,
      written.raiseDepth!.reason,
    ];
    const lines = changedLines();
    expect(lines.length).toBeGreaterThan(0);

    settings(null);
    for (const args of [
      ["guide", "export", OPENED],
      ["guide", "import", FIXTURE_GUIDE],
    ]) {
      const off = await refused(...args);
      expect(off.code).toBe(2);
      expect(off.stdout).toBe("");
      expect(off.stderr).toContain("modelRoute");
    }
    expect(existsSync(guides)).toBe(false);

    settings("agent");
    const exported = JSON.parse(await prg("guide", "export", OPENED)) as Exported;
    expect(exported.hunks).toHaveLength(21);
    const cites = [
      ...written.stops.map((stop) => stop.cite),
      ...written.concepts!.map(({ here }) => here.cite),
      ...written.context.flatMap((each) => each.cite ?? []),
      written.raiseDepth!.cite,
    ];
    for (const { hunk, line, quote } of cites) {
      expect(exported.hunks.find((each) => each.id === hunk)?.lines[line - 1]).toEqual({ line, text: quote });
    }

    const [first, ...rest] = written.stops;
    const bad: Guide = {
      ...written,
      stops: [{ ...first!, reason: "LGTM", cite: { ...first!.cite, quote: "+not in the diff" } }, ...rest],
    };
    writeFileSync(join(root, "bad-guide.json"), JSON.stringify(bad));
    const rejected = await refused("guide", "import", join(root, "bad-guide.json"));
    expect(rejected.code).toBe(2);
    expect(rejected.stdout).toBe("");
    expect(rejected.stderr).toContain("2 problems");
    expect(rejected.stderr).toContain("stops.0.cite: the quote is not line");
    expect(rejected.stderr).toContain("stops.0.reason:");
    expect(rejected.stderr).not.toMatch(REFUSED_WORDING);
    expect(existsSync(guides)).toBe(false);

    expect(await prg("guide", "import", FIXTURE_GUIDE)).toBe(`Guide stored for ${UNIT}.\n`);
    expect(readdirSync(guides)).toEqual([STORED]);
    expect(leaked(readFileSync(join(guides, STORED), "utf8"), lines)).toEqual([]);

    await open();
    const html = await (await fetch(new URL("/", url.origin))).text();
    const script = /src="([^"]+\.js)"/.exec(html)?.[1] ?? "";
    expect(await (await fetch(new URL(script, url.origin))).text()).toContain("Written by a model");

    settings("off");
    const plainBody = await unitBody();
    settings("agent");
    const unread = await unit();
    const guide = openGuide(unread.guide);
    expect(leaked(plainBody, guideTexts.filter((text) => text.length > 20))).toEqual([]);
    expect({ ...unread, guide: undefined, reading: undefined }).toEqual({
      ...JSON.parse(plainBody),
      guide: undefined,
      reading: undefined,
    });
    expect(guide.summary).toBe(written.summary);
    expect(guide.concepts.map(({ stopId }) => stopId)).toEqual(["g2", "g1"]);

    const part = unread.layers[0]!.stops[0]!.hunks[0]!.part;
    const marked = await done({ action: "mark", part, mark: "skip" });
    expect(marked.guide).toEqual(guide);
    expect(guide.stops).toHaveLength(4);
    expect(guide.question).toBe(written.question);
    expect(guide.raised?.depth).toBe("Critical");
    expect(marked.depth).toBe("Deep");
    const reread = await unit();
    expect(reread.guide).toEqual(marked.guide);

    const shown = await done({ action: "guide_shown", stopId: "g3" });
    const stop = guide.stops[2]!;
    expect(stop.hunks).toHaveLength(3);
    const stopShown = readFileSync(join(records, RECORD), "utf8")
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .filter((event) => event["type"] === "stop_shown");
    expect(stopShown.map(({ pr, path, contentHash, occurrence }) => ({ pr, path, contentHash, occurrence }))).toEqual(
      expect.arrayContaining([...stop.hunks]),
    );
    expect(stopShown).toHaveLength(3);

    for (const name of readdirSync(records)) {
      const record = readFileSync(join(records, name), "utf8");
      expect(leaked(record, guideTexts)).toEqual([]);
      expect(leaked(record, lines)).toEqual([]);
    }
    for (const view of [unread, marked, reread, shown]) {
      expect(JSON.stringify(view.guide)).not.toMatch(REFUSED_WORDING);
    }

    settings("off");
    expect("guide" in (await unit())).toBe(false);
    expect(readdirSync(guides)).toEqual([STORED]);
    expect(existsSync(marker)).toBe(false);
  });
});
