import { describe, expect, it } from "vitest";
import { LiveRouteOff, readSettings, type Settings } from "./settings.js";
import { routeOf, writerFor } from "./writer.js";

const ref = { owner: "octo", repo: "widgets", number: 7 };

async function settings(route: Settings["modelRoute"][string]): Promise<Settings> {
  const base = await readSettings("/missing/prg");
  const model = { ...base.model, id: "claude-model-a", askEffort: "high", guideEffort: "max" } as const;
  return { ...base, modelRoute: { "Octo/Widgets": route }, model };
}

describe("writerFor without a choice of the page", () => {
  it.each([
    ["cli", "plan"],
    ["api", "key"],
  ] as const)("takes Claude for the route %s, with access by %s", async (route, access) => {
    const { writer, chosen } = await writerFor("/config", await settings(route), ref);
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
    await expect(writerFor("/config", await settings(route), ref)).rejects.toBeInstanceOf(LiveRouteOff);
  });
});
