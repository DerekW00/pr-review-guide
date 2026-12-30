import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Guide, type ChangedFile, type PrInfo, type PrRef } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { servePrs, type FixturePr } from "./fixtures-runner.js";
import type { Runner } from "./gh.js";
import { exportGuide, importGuide } from "./guide-command.js";
import { readGuide } from "./guide-store.js";
import { createWorkbench, type Workbench } from "./workbench.js";

const fixtures = new URL("../../../fixtures/", import.meta.url);

const prs: readonly FixturePr[] = readdirSync(new URL("prs/", fixtures)).map((name) => {
  const pr = JSON.parse(readFileSync(new URL(`prs/${name}`, fixtures), "utf8")) as PrInfo;
  return { ...pr, state: "open", mergedAt: null, comments: [] };
});

const TOP: PrRef = { owner: "better-auth", repo: "better-auth", number: 13095 };
const UNIT = "better-auth/better-auth#13094";
const STORED = "better-auth__better-auth__13094.json";
const fixtureGuide = fileURLToPath(new URL(`guides/${STORED}`, fixtures));
const guide = Guide.parse(JSON.parse(readFileSync(fixtureGuide, "utf8")));

let configDir: string;
let recordDir: string;
let served: Runner;
let calls: number;

const run: Runner = async (args) => {
  calls++;
  return served(args);
};

function settings(value: object): void {
  writeFileSync(join(configDir, "settings.json"), JSON.stringify(value));
}

function agentRoute(withRecords = true): void {
  settings({
    modelRoute: { "better-auth/better-auth": "agent" },
    ...(withRecords ? { recordDirs: { "better-auth/better-auth": recordDir } } : {}),
  });
}

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-guide-"));
  recordDir = join(configDir, "records");
  served = servePrs(prs);
  calls = 0;
  agentRoute();
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

function workbench(): Workbench {
  return createWorkbench({ run, configDir, now: () => new Date(2026, 11, 22, 10) });
}

function guideFile(content: unknown): string {
  const path = join(configDir, "written.json");
  writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
  return path;
}

function bringIn(file: string): Promise<string> {
  return importGuide(workbench(), configDir, file);
}

function stored(): string[] {
  const dir = join(configDir, "guides");
  return existsSync(dir) ? readdirSync(dir) : [];
}

async function refusal(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => new Error("not refused"),
    (reason: unknown) => reason as Error,
  );
  expect(error.name).toBe("UserError");
  return error.message;
}

describe("model route", () => {
  it("is off by default", async () => {
    settings({ recordDirs: { "better-auth/better-auth": recordDir } });
    for (const attempt of [() => exportGuide(workbench(), TOP), () => bringIn(fixtureGuide)]) {
      const message = await refusal(attempt());
      expect(message).toContain('"modelRoute"');
      expect(message).toContain(join(configDir, "settings.json"));
    }
    expect(calls).toBe(0);
    expect(stored()).toEqual([]);
  });
});

describe("a repository that has another name now", () => {
  const renamed = (fullName: string, numbers: readonly number[]) =>
    servePrs(prs.map((pr) => (numbers.includes(pr.ref.number) ? { ...pr, fullName } : pr)));

  it.each([
    ["the whole stack", [13094, 13095]],
    ["the other pull request of the stack only", [13094]],
  ])("is refused for %s, with the name whose route decides", async (_, numbers) => {
    served = renamed("work/tool", numbers);
    for (const attempt of [() => exportGuide(workbench(), TOP), () => bringIn(fixtureGuide)]) {
      const message = await refusal(attempt());
      expect(message).toContain("better-auth/better-auth is now work/tool on GitHub");
      expect(message).toContain('"modelRoute"');
    }
    expect(stored()).toEqual([]);
  });

  it("is the same repository when only the case differs", async () => {
    served = renamed("Better-Auth/better-auth", [13094, 13095]);
    await expect(exportGuide(workbench(), TOP)).resolves.toContain(UNIT);
  });

  it("is refused when GitHub gives no name", async () => {
    const named = servePrs(prs);
    served = async (args) => {
      const { stdout, ...rest } = await named(args);
      return { ...rest, stdout: stdout.replaceAll('"full_name"', '"other"') };
    };
    expect(await refusal(exportGuide(workbench(), TOP))).toContain("GitHub did not name the repository");
  });
});

describe("guide export", () => {
  it("prints the hunks of the whole unit and needs no record location", async () => {
    agentRoute(false);
    const exported = JSON.parse(await exportGuide(workbench(), TOP)) as { unit: string; hunks: unknown[] };
    expect(exported.unit).toBe(UNIT);
    expect(exported.hunks).toHaveLength(21);
  });

  it("names what the tool could not check, with its pull request", async () => {
    const binary: ChangedFile = {
      path: "logo.png",
      previousPath: null,
      status: "added",
      patch: null,
      additions: 0,
      deletions: 0,
    };
    served = servePrs(prs.map((pr) => (pr.ref.number === 13095 ? { ...pr, files: [...pr.files, binary] } : pr)));
    const { notChecked } = JSON.parse(await exportGuide(workbench(), TOP)) as { notChecked: unknown[] };
    expect(notChecked).toContainEqual({ pr: 13095, text: expect.stringContaining("logo.png") });
  });

  it("gives the depth from the rules, not the owner's override", async () => {
    await workbench().act(TOP, { action: "override", depth: "Skim", reason: "read it before" });
    expect(JSON.parse(await exportGuide(workbench(), TOP))).toMatchObject({ depth: "Deep" });
  });

  it("refuses a unit with no hunk", async () => {
    const binary: ChangedFile = {
      path: "logo.png",
      previousPath: null,
      status: "added",
      patch: null,
      additions: 0,
      deletions: 0,
    };
    const [first] = prs;
    served = servePrs([{ ...first!, ref: TOP, files: [binary] }]);
    expect(await refusal(exportGuide(workbench(), TOP))).toBe("better-auth/better-auth#13095 has no hunk to guide");
  });
});

describe("guide import", () => {
  it("stores one guide file, replaces it and makes no record", async () => {
    expect(await bringIn(fixtureGuide)).toBe(`Guide stored for ${UNIT}.`);
    await bringIn(guideFile({ ...guide, question: "Which keys have no stored algorithm?" }));

    expect(stored()).toEqual([STORED]);
    expect(await readGuide(configDir, "Better-Auth/Better-Auth#13094")).toMatchObject({
      unit: UNIT,
      question: "Which keys have no stored algorithm?",
    });
    expect(existsSync(recordDir)).toBe(false);
  });

  it("refuses a guide after a push", async () => {
    served = servePrs(prs.map((pr) => (pr.ref.number === 13095 ? { ...pr, headSha: "f".repeat(40) } : pr)));
    expect(await refusal(bringIn(fixtureGuide))).toBe(
      "Guide refused, 1 problem:\n- commits: the guide was written for other commits. Export again.",
    );
    expect(stored()).toEqual([]);
  });

  it("lists each problem and keeps the earlier guide", async () => {
    await bringIn(fixtureGuide);
    const before = await readGuide(configDir, UNIT);
    const bad = structuredClone(guide);
    bad.stops[0]!.title = "a".repeat(81);
    bad.raiseDepth!.depth = "Deep";

    expect(await refusal(bringIn(guideFile(bad)))).toBe(
      [
        "Guide refused, 2 problems:",
        "- raiseDepth: Deep is not higher than Deep, the depth from the rules",
        "- stops.0.title: longer than 50 characters",
      ].join("\n"),
    );
    expect(await readGuide(configDir, UNIT)).toEqual(before);
  });

  it("refuses a file it cannot read or that is not JSON", async () => {
    const missing = join(configDir, "none.json");
    expect(await refusal(bringIn(missing))).toBe(`cannot read guide file ${missing}`);
    const broken = guideFile("{");
    expect(await refusal(bringIn(broken))).toBe(`guide file ${broken} is not JSON`);
  });

  it.each<[string, object, RegExp]>([
    ["an unknown key", { ...guide, extra: 1 }, /^Guide refused, 1 problem:\n- file: Unrecognized key: "extra"$/],
    ["an empty text", { ...guide, question: "" }, /^Guide refused, 1 problem:\n- question: /],
    ["a unit that is no ref", { ...guide, unit: "widgets" }, /^Guide refused, 1 problem:\n- unit: not owner\/repo#number$/],
  ])("refuses %s before any read from GitHub", async (_, content, message) => {
    expect(await refusal(bringIn(guideFile(content)))).toMatch(message);
    expect(calls).toBe(0);
  });

  it("prints no control character from a key name", async () => {
    const message = await refusal(bringIn(guideFile({ ...guide, ["\u001b[2J"]: 1 })));
    expect(message).toContain("[2J");
    expect(message).not.toContain("\u001b");
  });
});

describe("readGuide", () => {
  it("gives null for no file", async () => {
    expect(await readGuide(configDir, UNIT)).toBeNull();
  });

  it.each(["{", "{}"])("gives unreadable for %s", async (content) => {
    mkdirSync(join(configDir, "guides"));
    writeFileSync(join(configDir, "guides", STORED), content);
    expect(await readGuide(configDir, UNIT)).toBe("unreadable");
  });
});
