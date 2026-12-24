import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Effort, WriterChoice } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeKit } from "./fake-kit.fixtures.js";
import { LiveRouteOff, readSettings, type Settings } from "./settings.js";
import { keepPressedWriter, routeOf, shownWriter, writerFor } from "./writer.js";
import { changeWriter, readWriter } from "./writers-store.js";

const ref = { owner: "octo", repo: "widgets", number: 7 };
const kits = [fakeKit("claude", "Claude"), fakeKit("codex", "Codex")];
const CODEX: WriterChoice = { provider: "codex", access: "plan", model: "model-large" };

let configDir: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-writer-test-"));
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

async function settings(route: Settings["modelRoute"][string]): Promise<Settings> {
  const base = await readSettings("/missing/prg");
  const model = { ...base.model, id: "claude-model-a", askEffort: "high", guideEffort: "max" } as const;
  return { ...base, modelRoute: { "Octo/Widgets": route }, model };
}

function chooseCodex(efforts: readonly Effort[]) {
  return changeWriter(configDir, ref, "cli", () => ({ choice: CODEX, efforts, confirmed: ["codex:plan"] }));
}

describe("writerFor without a choice of the page", () => {
  it.each([
    ["cli", "plan"],
    ["api", "key"],
  ] as const)("takes Claude for the route %s, with access by %s", async (route, access) => {
    const { writer, chosen } = await writerFor(configDir, await settings(route), ref, kits);
    expect(chosen).toBe(false);
    expect(writer).toMatchObject({
      choice: { provider: "claude", access, model: null },
      model: "claude-model-a",
      askEffort: "high",
      guideEffort: "max",
    });
    expect(routeOf(writer.choice.access)).toBe(route);
  });

  it.each(["off", "agent"] as const)("gives none for the route %s", async (route) => {
    await expect(writerFor(configDir, await settings(route), ref, kits)).rejects.toBeInstanceOf(LiveRouteOff);
  });
});

describe("writerFor with a choice of the page", () => {
  it.each<[readonly Effort[], Effort, Effort]>([
    [["low", "medium", "xhigh"], "medium", "xhigh"],
    [["max"], "max", "max"],
    [[], "high", "max"],
  ])("lowers the efforts to those of the model: %j", async (efforts, askEffort, guideEffort) => {
    await chooseCodex(efforts);
    expect(await writerFor(configDir, await settings("cli"), ref, kits)).toEqual({
      writer: {
        choice: CODEX,
        model: "model-large",
        askEffort,
        guideEffort,
        goesTo: "Codex Company by plan",
        paidBy: "your Codex plan",
      },
      chosen: true,
    });
  });

  it("does not count after the route changed", async () => {
    await chooseCodex([]);
    const { writer, chosen } = await writerFor(configDir, await settings("api"), ref, kits);
    expect([writer.choice.provider, writer.choice.access, chosen]).toEqual(["claude", "key", false]);
  });

  it("is refused when the page showed another one, or this prg has no such writer", async () => {
    await chooseCodex([]);
    const now = await settings("cli");
    await expect(shownWriter(configDir, now, ref, kits, { ...CODEX, model: "model-small" })).rejects.toMatchObject({
      code: "writer_changed",
    });
    await expect(shownWriter(configDir, now, ref, kits.slice(0, 1), CODEX)).rejects.toMatchObject({
      code: "writer_not_ready",
    });
  });
});

describe("a press with the default writer", () => {
  it("does not replace a choice that was saved in between", async () => {
    const now = await settings("cli");
    const { writer } = await writerFor(configDir, now, ref, kits);
    await chooseCodex([]);
    await expect(keepPressedWriter(configDir, now, ref, writer)).rejects.toMatchObject({ code: "writer_changed" });
    expect((await readWriter(configDir, ref, "cli"))?.choice).toEqual(CODEX);
  });
});
