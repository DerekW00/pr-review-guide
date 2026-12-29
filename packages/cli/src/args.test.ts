import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCommand, parseRef, USAGE } from "./args.js";

const configDir = join("/home/mira", ".config", "prg");

function parse(line: string) {
  return parseCommand(line.split(" ").filter(Boolean), "/home/mira");
}

describe("parseCommand", () => {
  it.each([
    ["demo", { name: "demo" }],
    ["queue", { name: "queue", configDir }],
    ["queue --fixtures dir --config-dir /tmp/c", { name: "queue", fixtures: "dir", configDir: "/tmp/c" }],
    ["open", { name: "open", ref: null, configDir }],
    ["open octo/widgets#7", { name: "open", ref: { owner: "octo", repo: "widgets", number: 7 }, configDir }],
    ["today", { name: "today", configDir }],
    ["serve", { name: "serve", configDir }],
    ["url", { name: "url", ref: null, configDir }],
    ["url study", { name: "url", ref: null, screen: "study", configDir }],
    ["url octo/widgets#7", { name: "url", ref: { owner: "octo", repo: "widgets", number: 7 }, configDir }],
    ["tune", { name: "tune", limit: 100, configDir }],
    ["tune --limit 5 --rules r.json", { name: "tune", limit: 5, rules: "r.json", configDir }],
    [
      "guide export octo/widgets#7",
      { name: "guide", action: "export", ref: { owner: "octo", repo: "widgets", number: 7 }, configDir },
    ],
    ["guide import g.json", { name: "guide", action: "import", file: "g.json", configDir }],
    [
      "guide import g.json --fixtures dir --config-dir /tmp/c",
      { name: "guide", action: "import", file: "g.json", fixtures: "dir", configDir: "/tmp/c" },
    ],
    ["--help", { name: "help" }],
    ["-h", { name: "help" }],
    ["help", { name: "help" }],
    ["--version", { name: "version" }],
    ["-v", { name: "version" }],
    ["version", { name: "version" }],
  ])("reads %s", (line, command) => {
    expect(parse(line)).toEqual(command);
  });

  it.each([
    "",
    "help extra",
    "version extra",
    "--help --limit 5",
    "--version extra",
    "demo octo/widgets#7",
    "demo --config-dir /tmp/c",
    "open octo/widgets",
    "open a/b#0",
    "open a/b#1 a/b#2",
    "queue extra",
    "serve octo/widgets#7",
    "serve --now 2026-12-22T10:00:00",
    "url widgets",
    "url study extra",
    "queue --limit 5",
    "today --fixtures x",
    "tune --fixtures x",
    "tune --limit 0",
    "tune --limit 1.5",
    "queue --unknown",
    "toString",
    "guide",
    "guide export",
    "guide export octo/widgets",
    "guide import",
    "guide import a b",
    "guide show g.json",
    "guide export octo/widgets#7 --limit 5",
    "queue a b",
  ])("rejects %j", (line) => {
    expect(parse(line)).toBeNull();
  });
});

describe("parseRef", () => {
  it("reads owner, repo and number", () => {
    expect(parseRef("cli/cli.dev#14")).toEqual({ owner: "cli", repo: "cli.dev", number: 14 });
    expect(parseRef("cli/cli#14x")).toBeNull();
  });

  it("reads GitHub PR URLs and rejects other URLs", () => {
    expect(parseRef("https://github.com/octo/widgets/pull/7")).toEqual({ owner: "octo", repo: "widgets", number: 7 });
    expect(parseRef("https://github.com/octo/widgets/pull/7/")).toEqual({ owner: "octo", repo: "widgets", number: 7 });
    expect(parseRef("https://github.com/octo/widgets/issues/7")).toBeNull();
    expect(parseRef("https://github.com/octo/widgets/pull/0")).toBeNull();
    expect(parseRef("https://github.com/octo/widgets/pull/7/files")).toBeNull();
  });
});

describe("USAGE", () => {
  it("names every command and no hidden flag", () => {
    for (const name of ["queue", "open", "today", "tune", "guide export", "guide import"]) {
      expect(USAGE).toContain(`prg ${name}`);
    }
    expect(USAGE).not.toMatch(/--fixtures|--config-dir/);
  });
});

describe("the hidden options of a test run", () => {
  const now = "2026-12-21T10:00:00Z";

  it.each([
    [`today --now ${now}`, { name: "today", now, configDir }],
    ["today --now 2026-12-21T10:00:00", { name: "today", now: "2026-12-21T10:00:00", configDir }],
    ["today --now 2026-12-21T10:00:00-08:00", { name: "today", now: "2026-12-21T10:00:00-08:00", configDir }],
    [`open --now ${now} --cards dir`, { name: "open", ref: null, now, cards: "dir", configDir }],
  ])("reads %s", (line, command) => {
    expect(parse(line)).toEqual(command);
  });

  it.each([
    "today --now yesterday",
    "today --now 2026-12-21",
    "open --now 2026-02-30T10:00:00Z",
    `queue --now ${now}`,
    `tune --now ${now}`,
    "today --cards dir",
    "queue --cards dir",
  ])("rejects %j", (line) => {
    expect(parse(line)).toBeNull();
  });

  it("are not named in the usage text", () => {
    expect(USAGE).not.toMatch(/--now|--cards/);
  });
});
