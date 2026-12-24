import { describe, expect, it } from "vitest";
import { aboutOf, CONTEXT_LIMITS, foldersOf } from "./context.js";
import type { ChangedFile, PrInfo } from "./types.js";
import { A, B } from "./units.fixtures.js";

function file(path: string, status: ChangedFile["status"] = "modified"): ChangedFile {
  return { path, previousPath: null, status, patch: null, additions: 1, deletions: 0 };
}

describe("foldersOf", () => {
  it("groups by two directory segments and shows the deepest common directory", () => {
    const files = [
      file("packages/a/src/deep/x.ts", "added"),
      file("packages/a/src/deep/y.ts"),
      file("packages/a/src/deep/z.ts", "added"),
      file("apps/b/one.ts"),
      file("apps/b/sub/two.ts"),
      file("apps/readme.md"),
      file("LICENSE"),
    ];

    expect(foldersOf(files)).toEqual({
      more: 0,
      folders: [
        { path: "packages/a/src/deep", files: 3, newFiles: 2 },
        { path: "apps/b", files: 2, newFiles: 0 },
        { path: "", files: 1, newFiles: 0 },
        { path: "apps", files: 1, newFiles: 0 },
      ],
    });
  });

  it("counts a path once, and as new when any layer added it", () => {
    const files = [file("src/x.ts", "added"), file("src/x.ts")];

    expect(foldersOf(files).folders).toEqual([{ path: "src", files: 1, newFiles: 1 }]);
  });

  it("keeps the largest folders and counts the rest", () => {
    const small = Array.from({ length: CONTEXT_LIMITS.folders + 2 }, (_, index) => file(`d${index}/x.ts`));
    const { folders, more } = foldersOf([...small, file("z/1.ts"), file("z/2.ts")]);

    expect(folders).toHaveLength(CONTEXT_LIMITS.folders);
    expect(folders[0]).toEqual({ path: "z", files: 2, newFiles: 0 });
    expect(more).toBe(3);
  });
});

describe("aboutOf", () => {
  const long = `${"a".repeat(150)}\n\n${"b".repeat(150)}`;
  const layer = (pr: PrInfo, path: string): PrInfo => ({ ...pr, author: "mira-example", body: long, files: [file(path)] });

  it("previews one PR up to the single limit", () => {
    const about = aboutOf([layer(A, "src/x.ts")], { state: "none" });

    expect(about.descriptions[0]?.preview?.blocks).toHaveLength(2);
    expect(about.command).toEqual({ state: "none" });
  });

  it("describes a stack bottom first with the short preview and the folders of all layers", () => {
    const about = aboutOf([layer(A, "src/x.ts"), { ...layer(B, "src/y.ts"), body: " " }], { state: "none" });

    expect(about.descriptions).toEqual([
      {
        pr: 1,
        author: "mira-example",
        preview: { blocks: [{ kind: "text", text: "a".repeat(150) }], left: { comments: 0, images: 0, html: 0 }, cut: true },
        full: expect.objectContaining({ cut: false }),
      },
      { pr: 2, author: "mira-example", preview: null, full: null },
    ]);
    expect(about.folders).toEqual([{ path: "src", files: 2, newFiles: 0 }]);
    expect(about.moreFolders).toBe(0);
  });
});
