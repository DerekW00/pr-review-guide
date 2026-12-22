import { describe, expect, it } from "vitest";
import { parseFile } from "./diff.js";
import { triage } from "./triage.js";
import { DEPTHS, type AreaHit, type ChangedFile, type MatchLabel } from "./types.js";

function file(path: string, added: number): ChangedFile {
  const body = Array.from({ length: added }, (_, i) => `+line ${i}`).join("\n");
  return {
    path,
    previousPath: null,
    status: "modified",
    patch: `@@ -1,0 +1,${added} @@\n${body}`,
    additions: added,
    deletions: 0,
  };
}

function unshown(path: string, additions: number): ChangedFile {
  return { path, previousPath: null, status: "modified", patch: null, additions, deletions: 0 };
}

function hit(area: string, label: MatchLabel, path = "src/a.ts"): AreaHit {
  return { area, label, path, line: 1, side: "new", ruleId: `${area}-rule`, reason: "test" };
}

function run(files: ChangedFile[], hits: AreaHit[]) {
  return triage(files, files.flatMap(parseFile), hits);
}

describe("triage", () => {
  it("rates a small change with no hits as Skim", () => {
    expect(run([file("src/a.ts", 3)], []).depth).toBe("Skim");
  });

  it("rates one Confirmed CI hit as Critical", () => {
    expect(run([file(".github/workflows/ci.yml", 1)], [hit("ci", "Confirmed")]).depth).toBe("Critical");
  });

  it("gives Possible hits no effect on depth", () => {
    const files = [file("src/a.ts", 3)];
    expect(run(files, [hit("auth", "Possible"), hit("money", "Possible")]).depth).toBe(run(files, []).depth);
  });

  it("rates a Likely hit on a Critical or Deep area one level below it", () => {
    expect(run([file("src/a.ts", 3)], [hit("auth", "Likely")]).depth).toBe("Deep");
    expect(run([file("src/a.ts", 3)], [hit("stored-data", "Likely")]).depth).toBe("Standard");
  });

  it("keeps a Likely hit at Skim when its area depth is Skim", () => {
    const files = [file("src/a.ts", 3)];
    expect(triage(files, files.flatMap(parseFile), [hit("auth", "Likely")], { auth: "Skim" }).depth).toBe("Skim");
  });

  it("rates an unknown area as Standard", () => {
    expect(run([file("src/a.ts", 3)], [hit("something-new", "Confirmed")]).depth).toBe("Standard");
  });

  it("takes area depths from the map and keeps the built-in depth of the other areas", () => {
    const files = [file("src/a.ts", 3)];
    const rate = (area: string) =>
      triage(files, files.flatMap(parseFile), [hit(area, "Confirmed")], { money: "Deep", infra: "Critical" }).depth;
    expect(rate("money")).toBe("Deep");
    expect(rate("infra")).toBe("Critical");
    expect(rate("ci")).toBe("Critical");
  });

  it("raises depth by size outside tests only", () => {
    expect(run([file("src/a.ts", 60)], []).depth).toBe("Standard");
    expect(run([file("src/a.ts", 900)], []).depth).toBe("Deep");
    expect(run([file("src/a.test.ts", 900)], []).depth).toBe("Skim");
  });

  it.each([
    "pnpm-lock.yaml",
    "web/package-lock.json",
    "yarn.lock",
    "Cargo.lock",
    "go.sum",
    "src/view.snap",
    "public/app.min.js",
    "dist/index.js",
    "vendor/lib/a.go",
    "src/api.generated.ts",
  ])("does not count the lock or generated file %s as size", (path) => {
    expect(run([file(path, 900)], []).depth).toBe("Skim");
  });

  it.each(["pkg/a_test.go", "app/test_a.py", "app/a_test.py"])("does not count the test file %s as size", (path) => {
    expect(run([file(path, 900)], []).depth).toBe("Skim");
  });

  it.each(["src/block.ts", "src/distance/a.ts", "app/latest_a.py", "src/generated.ts"])(
    "counts the source file %s as size",
    (path) => {
      expect(run([file(path, 900)], []).depth).toBe("Deep");
    },
  );

  it("lists a file with no patch text as not checked", () => {
    const binary = unshown("logo.png", 0);
    const result = run([binary], []);
    expect(result.notChecked).toHaveLength(1);
    expect(result.notChecked[0]).toContain("logo.png");
  });

  it("lists a removed file with no patch text as not checked", () => {
    const removed: ChangedFile = { ...unshown("old.png", 0), status: "removed" };
    expect(run([removed], []).notChecked).toEqual([expect.stringContaining("old.png")]);
  });

  it("rates a source file with no patch text by the line counts of the file", () => {
    const result = run([unshown("src/a.ts", 5000)], []);
    expect(result.depth).toBe("Deep");
    expect(result.timeBand).toEqual({ lowMinutes: 750, highMinutes: 1500 });
  });

  it.each([
    ["a binary file", "logo.png", 0],
    ["a lock file", "pnpm-lock.yaml", 5000],
  ])("keeps %s with no patch text at Skim", (_, path, additions) => {
    expect(run([unshown(path, additions)], []).depth).toBe("Skim");
  });

  it("never lowers the depth when a hit is added", () => {
    const files = [file("src/a.ts", 60)];
    const areas = ["ci", "auth", "money", "stored-data", "public-api", "tests-weakened", "other"];
    const labels: MatchLabel[] = ["Confirmed", "Likely", "Possible"];
    for (const first of areas) {
      for (const label of labels) {
        const before = run(files, [hit(first, label)]).depth;
        for (const second of areas) {
          for (const secondLabel of labels) {
            const after = run(files, [hit(first, label), hit(second, secondLabel)]).depth;
            expect(DEPTHS.indexOf(after)).toBeGreaterThanOrEqual(DEPTHS.indexOf(before));
          }
        }
      }
    }
  });

  it("gives a time band that grows with size and has low at or below high", () => {
    const small = run([file("src/a.ts", 60)], []).timeBand;
    const large = run([file("src/a.ts", 900)], []).timeBand;
    expect(small.lowMinutes).toBeLessThanOrEqual(small.highMinutes);
    expect(large.lowMinutes).toBe(135);
    expect(large.highMinutes).toBe(270);
    expect(large.lowMinutes).toBeGreaterThan(small.lowMinutes);
  });
});
