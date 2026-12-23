import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCommand, USAGE } from "./args.js";
import { pageUrl } from "./open.js";

const configDir = join("/home/mira", ".config", "prg");
const now = "2026-12-25T10:00:00Z";

function parse(line: string) {
  return parseCommand(line.split(" "), "/home/mira");
}

describe("prg study", () => {
  it.each([
    ["study", { name: "study", configDir }],
    [
      `study --fixtures dir --now ${now} --cards c --cases f.json --config-dir /tmp/c`,
      { name: "study", fixtures: "dir", now, cards: "c", cases: "f.json", configDir: "/tmp/c" },
    ],
    ["open --cases f.json", { name: "open", ref: null, cases: "f.json", configDir }],
  ])("reads %s", (line, command) => {
    expect(parse(line)).toEqual(command);
  });

  it.each(["study extra", "study octo/widgets#1", "study --rules x", "study --limit 1", "queue --cases x", "today --cases x"])(
    "rejects %j",
    (line) => {
      expect(parse(line)).toBeNull();
    },
  );

  it("is named in the usage text, without its hidden option", () => {
    expect(USAGE).toContain("prg study");
    expect(USAGE).not.toContain("--cases");
  });

  it("opens the study screen", () => {
    const server = { origin: "http://127.0.0.1:4321", token: "abc", close: async () => {} };
    expect(pageUrl(server, null, "study")).toBe("http://127.0.0.1:4321/#token=abc&study");
  });
});
