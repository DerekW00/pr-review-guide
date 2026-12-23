import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CARDS_DIR, readCards } from "./card-store.js";
import { UserError } from "./errors.js";
import { cardPackLoader, packLoader, readBasePack, readCardPack } from "./rule-packs.js";

const FIXTURES = fileURLToPath(new URL("../../../fixtures/cards", import.meta.url));
const CARD = readFileSync(join(FIXTURES, "authz-which-rows.md"), "utf8");

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "prg-cards-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function write(name: string, source: string): void {
  writeFileSync(join(dir, name), source);
}

async function refusal(run: Promise<unknown>): Promise<string> {
  const error: unknown = await run.catch((thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(UserError);
  const { message } = error as UserError;
  expect(message).not.toContain("\n");
  return message;
}

describe("readCards", () => {
  it("reads every card of a folder, in name order", async () => {
    const cards = await readCards(FIXTURES);
    expect([...cards.keys()]).toEqual([
      "authz-which-rows",
      "errors-swallowed-failure",
      "race-check-then-write",
      "timeout-on-outbound-call",
    ]);
    expect(cards.get("authz-which-rows")?.status).toBe("approved");
  });

  it("gives no cards for a missing or empty folder", async () => {
    await expect(readCards(join(dir, "none"))).resolves.toEqual(new Map());
    await expect(readCards(dir)).resolves.toEqual(new Map());
  });

  it("ignores a file that is not Markdown", async () => {
    write("README.txt", "not a card");
    write("authz-which-rows.md", CARD);
    await expect(readCards(dir)).resolves.toHaveProperty("size", 1);
  });

  it("names a bad card file and its problem", async () => {
    write("authz-which-rows.md", CARD.replace("wave: 1", "wave: 3"));
    const message = await refusal(readCards(dir));
    expect(message).toContain("authz-which-rows.md");
    expect(message).toContain("wave");
  });

  it("names a card whose id is not the file name", async () => {
    write("other-name.md", CARD);
    const message = await refusal(readCards(dir));
    expect(message).toContain("other-name.md");
    expect(message).toContain("authz-which-rows");
  });

  it("names a card folder that cannot be read", async () => {
    write("file", "");
    expect(await refusal(readCards(join(dir, "file")))).toContain("cards folder");
  });

  it("finds that every shipped card is valid", async () => {
    const areas = new Set((await readCardPack()).rules.map((rule) => rule.area));
    for (const id of (await readCards(CARDS_DIR)).keys()) expect(areas).toContain(id);
    expect(CARDS_DIR).toBe(fileURLToPath(new URL("../../../cards", import.meta.url)));
  });
});

describe("cardPackLoader", () => {
  const widgets = { owner: "octo", repo: "widgets", number: 1 };
  const gears = { owner: "octo", repo: "gears", number: 1 };
  const own = {
    id: "errors-empty-catch",
    area: "errors-swallowed-failure",
    label: "Likely",
    reason: "Our own wording",
    addedLine: "catch",
  };

  function writePrivate(source: string): void {
    mkdirSync(join(dir, "card-rules"), { recursive: true });
    write(join("card-rules", "octo__widgets.json"), source);
  }

  it("replaces a card rule by id for its own repository only", async () => {
    writePrivate(JSON.stringify({ rules: [own] }));
    const base = await readCardPack();
    const load = cardPackLoader(base, dir);
    const changed = await load(widgets);
    expect(changed.rules).toHaveLength(base.rules.length);
    expect(changed.rules.find((rule) => rule.id === own.id)?.reason).toBe("Our own wording");
    await expect(load(gears)).resolves.toEqual(base);
  });

  it("leaves the triage pack of that repository as it was", async () => {
    writePrivate(JSON.stringify({ rules: [own] }));
    const base = await readBasePack();
    await expect(packLoader(base, dir)(widgets)).resolves.toBe(base);
  });

  it("names no repository for a bad private file", async () => {
    writePrivate("{");
    const message = await refusal(cardPackLoader(await readCardPack(), dir)(widgets));
    expect(message).toBe("a private card rules file is not JSON");
  });
});
