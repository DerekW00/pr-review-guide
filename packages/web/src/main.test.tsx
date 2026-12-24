import type { UnitView } from "@prg/core";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { aboutView, unitView } from "./views.fixtures.js";

describe("the page", () => {
  it("asks the local server for the context of the unit it shows", async () => {
    const view: UnitView = { ...unitView, about: aboutView };
    const paths: string[] = [];
    vi.stubGlobal("fetch", async (path: string) => {
      paths.push(path);
      return path.startsWith("/api/unit?")
        ? new Response(JSON.stringify(view))
        : new Response(JSON.stringify({ error: "not served" }), { status: 409 });
    });
    const root = document.createElement("div");
    root.id = "root";
    document.body.append(root);
    window.history.replaceState(null, "", "/#token=secret&unit=octo%2Fwidgets%237");

    await import("./main.js");

    expect(await screen.findByText("Your context command notes did not answer: not served")).toBeTruthy();
    expect(paths).toContain("/api/unit/context?ref=octo%2Fwidgets%237&again=0");
    vi.unstubAllGlobals();
  });
});
