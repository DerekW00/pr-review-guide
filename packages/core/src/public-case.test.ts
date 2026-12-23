import { describe, expect, it } from "vitest";
import { caseRef, caseUrl, parseCases } from "./public-case.js";

const valid = {
  id: "note-lookup",
  card: "authz-which-rows",
  repo: "octo/notes",
  pr: 31,
  headSha: "31".repeat(20),
  path: "src/notes.ts",
  line: 7,
  side: "new",
  decision: "The lookup finds a note by its id alone.",
  look: "Check which space the caller belongs to.",
  limits: null,
  license: "MIT",
};

function file(cases: unknown[] = [valid]) {
  return { license: "CC-BY-4.0", covers: "Our own notes in this file.", cases };
}

describe("parseCases", () => {
  it("gives the cases of a valid file", () => {
    expect(parseCases(file())).toEqual([valid]);
  });

  it.each([
    ["a repository without an owner", { repo: "octo" }],
    ["a repository of dots", { repo: "../.." }],
    ["a repository of three parts", { repo: "octo/a/b" }],
    ["a sha of 39 digits", { headSha: "3".repeat(39) }],
    ["an absolute path", { path: "/etc/x" }],
    ["a path that climbs out", { path: "src/../../x" }],
    ["line 0", { line: 0 }],
    ["no limits key", { limits: undefined }],
    ["empty limits", { limits: "" }],
    ["a decision of two lines", { decision: "One.\nTwo." }],
    ["HTML in a note", { look: "<img src=x>" }],
    ["an unknown key", { code: "x" }],
  ])("refuses %s", (_, change) => {
    const changed = JSON.parse(JSON.stringify({ ...valid, ...change })) as unknown;
    expect(() => parseCases(file([changed]))).toThrow();
  });

  it("refuses two cases with one id and a file under another license", () => {
    expect(() => parseCases(file([valid, valid]))).toThrow("two cases have one id");
    expect(() => parseCases({ ...file(), license: "MIT" })).toThrow();
  });
});

describe("the PR of a case", () => {
  it("is named by its repository and number", () => {
    expect(caseRef(valid)).toEqual({ owner: "octo", repo: "notes", number: 31 });
    expect(caseUrl(valid)).toBe("https://github.com/octo/notes/pull/31");
  });
});
