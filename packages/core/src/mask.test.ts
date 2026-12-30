import { describe, expect, it } from "vitest";
import { isMaskable, maskLine } from "./mask.js";

function words(line: string, ext: string): string {
  return maskLine(line, ext).replace(/\s+/g, " ").trim();
}

describe("maskLine", () => {
  it("blanks strings and line comments and keeps the code and the length", () => {
    const line = 'const a = "retry" // retry';
    const masked = maskLine(line, "ts");

    expect(masked).not.toContain("retry");
    expect(masked).toHaveLength(line.length);
    expect(masked.startsWith('const a = "     "')).toBe(true);
  });

  it.each([
    ["ts", "run() /* retry */ + 1", "run() + 1"],
    ["ts", "/* retry", ""],
    ["ts", "   * retry the call", ""],
    ["ts", " * retry */ go()", "go()"],
    ["ts", "a('x\\'retry') + b", "a(' ') + b"],
    ["ts", "go(`retry ${attempt(\"retry\")} retry`)", "go(` ${attempt(\" \")} `)"],
    ["ts", "const q = `retry", "const q = `"],
    ["ts", "const u = `a ${x ? `retry` : ''} b`;", "const u = ` ${x ? ` ` : ''} `;"],
    ["tsx", "<p>Don't</p>{retry()}", "<p>Don't</p>{retry()}"],
    ["js", "s.replace(/\\/\\//g, retry)", "s.replace(/\\/\\//g, retry)"],
    ["js", "s.split(/['\"]/).map(retry) // x", "s.split(/['\"]/).map(retry)"],
    ["go", "x := `retry` // retry", "x := ` `"],
    ["rs", "fn f<'a>(x: &'a str) { retry('\"') }", "fn f<'a>(x: &'a str) { retry(' ') }"],
    ["java", 'log("""retry""");', 'log(""" """);'],
    ["py", "x = a // retry  # retry", "x = a // retry"],
    ["py", '"""retry', '"""'],
    ["sql", "SELECT 'it''s retry' -- retry", "SELECT ' '"],
    ["sql", "SELECT '\\\\', retry FROM users WHERE role = 'admin'", "SELECT ' ', retry FROM users WHERE role = ' '"],
    ["sql", "INSERT INTO t VALUES (E'can\\'t retry')", "INSERT INTO t VALUES (E' ')"],
    ["sql", "SELECT e'it''s \\'retry\\'', '\\\\', retry FROM t", "SELECT e' ', ' ', retry FROM t"],
    ["sql", 'DROP TABLE "users" /* retry */', 'DROP TABLE "users"'],
    ["mts", 'const a = "retry"; retry()', 'const a = " "; retry()'],
    ["cts", "const a = 'retry'; retry()", "const a = ' '; retry()"],
  ])("masks %s: %s", (ext, line, expected) => {
    expect(words(line, ext)).toBe(expected);
  });

  it("preserves exact line length for PostgreSQL escape strings", () => {
    const line = "INSERT INTO t VALUES (E'can\\'t DROP TABLE users')";
    const masked = maskLine(line, "sql");
    expect(masked).toHaveLength(line.length);
    expect(masked).not.toContain("DROP TABLE");
  });

  it("blanks the rest of a line nested too deeply and keeps its length", () => {
    const line = "`${".repeat(5000);
    const masked = maskLine(line, "ts");

    expect(masked).toHaveLength(line.length);
    expect(masked.endsWith("   ")).toBe(true);
  });

  it("leaves a line of an unknown file type as it is", () => {
    expect(isMaskable("yml")).toBe(false);
    expect(maskLine('run: "retry" # retry', "yml")).toBe('run: "retry" # retry');
  });
});
