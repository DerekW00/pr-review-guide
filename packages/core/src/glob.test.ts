import { describe, expect, it } from "vitest";
import { globToRegExp } from "./glob.js";

describe("globToRegExp", () => {
  it.each([
    ["src/{*.ts,*.tsx}", "src/app.ts", true],
    ["src/{*.ts,*.tsx}", "src/app.tsx", true],
    ["src/{*.ts,*.tsx}", "src/app.js", false],
    ["src/{*.ts,*.tsx}", "src/sub/app.ts", false],
    ["**/*.{c++,h++}", "lib/math.c++", true],
    ["**/*.{c++,h++}", "lib/math.h++", true],
    ["**/*.{c++,h++}", "lib/math.c", false],
    ["app/{(auth),[id]}/**", "app/(auth)/login.ts", true],
    ["app/{(auth),[id]}/**", "app/[id]/page.ts", true],
    ["app/{(auth),[id]}/**", "app/auth/login.ts", false],
    ["packages/{core/**,cli/**}", "packages/core/src/a.ts", true],
    ["packages/{core/**,cli/**}", "packages/web/src/a.ts", false],
    ["src/{a?,b}", "src/ax", true],
    ["src/{a?,b}", "src/a", false],
    ["src/{a?,b}", "src/b", true],
  ])("%s matches %s -> %s", (glob, path, expected) => {
    expect(globToRegExp(glob).test(path)).toBe(expected);
  });

  it.each(["src/{a", "src/a}", "src/{a,{b,c}}"])("rejects invalid brace glob %s", (glob) => {
    expect(() => globToRegExp(glob)).toThrow();
  });
});
