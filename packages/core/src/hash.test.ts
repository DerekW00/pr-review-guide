import { describe, expect, it } from "vitest";
import { parseFile } from "./diff.js";
import { contentHash } from "./hash.js";

function hashOf(path: string, patch: string): string | undefined {
  return parseFile({ path, previousPath: null, status: "modified", patch, additions: 0, deletions: 0 })[0]
    ?.contentHash;
}

describe("contentHash", () => {
  it("is the first 16 hex characters of the SHA-256 of path, removed then added lines", () => {
    expect(contentHash("src/a.ts", ["new"], ["old"])).toBe("058d4e564fb67e7d");
  });

  it("ignores line numbers and context lines", () => {
    const first = hashOf("src/a.ts", "@@ -1,2 +1,2 @@\n above\n-old\n+new");
    const moved = hashOf("src/a.ts", "@@ -40,2 +44,2 @@\n-old\n+new\n below");

    expect(first).toBeDefined();
    expect(moved).toBe(first);
  });

  it("changes with the path or with an added line", () => {
    const base = contentHash("src/a.ts", ["one", "two"], []);

    expect(contentHash("src/b.ts", ["one", "two"], [])).not.toBe(base);
    expect(contentHash("src/a.ts", ["one", "three"], [])).not.toBe(base);
  });
});
