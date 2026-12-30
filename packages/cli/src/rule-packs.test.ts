import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { packLoader } from "./rule-packs.js";

const dirs: string[] = [];

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe("packLoader", () => {
  it("matches private rule pack files regardless of owner/repo casing", async () => {
    const configDir = mkdtempSync(join(tmpdir(), "prg-packs-"));
    dirs.push(configDir);
    mkdirSync(join(configDir, "rules"));
    writeFileSync(
      join(configDir, "rules", "Octo__Widgets.json"),
      JSON.stringify({
        rules: [
          {
            id: "private-rule",
            area: "auth",
            label: "Confirmed",
            reason: "Private auth rule.",
            paths: ["src/secret.ts"],
          },
        ],
      }),
    );

    const load = packLoader({ rules: [] }, configDir);
    const lower = await load({ owner: "octo", repo: "widgets", number: 1 });
    const mixed = await load({ owner: "Octo", repo: "Widgets", number: 1 });

    expect(lower.rules.map((r) => r.id)).toEqual(["private-rule"]);
    expect(mixed).toBe(lower);
  });
});
