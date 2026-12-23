import { describe, expect, it, vi } from "vitest";
import { ApiError, createApi } from "./api.js";
import { queueView, unitView } from "./views.fixtures.js";

function answering(body: string, status = 200) {
  return vi.fn<typeof fetch>(async () => new Response(body, { status }));
}

describe("createApi", () => {
  it("sends the token in a header on each call and never in the URL", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(queueView)));
    const api = createApi("secret", fetcher);
    await api.queue();
    await api.unit("octo/widgets#7");
    await api.act("octo/widgets#7", { action: "opened" });
    await api.recordPage("octo/widgets#7");
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "/api/queue",
      "/api/unit?ref=octo%2Fwidgets%237",
      "/api/unit/actions",
      "/api/record-page?ref=octo%2Fwidgets%237",
    ]);
    for (const [, init] of fetcher.mock.calls) {
      expect(new Headers(init?.headers).get("x-prg-token")).toBe("secret");
    }
  });

  it("posts an action as JSON and gives the returned view", async () => {
    const fetcher = answering(JSON.stringify(unitView));
    const view = await createApi("t", fetcher).act("octo/widgets#7", { action: "opened" });
    expect(view).toEqual(unitView);
    const [, init] = fetcher.mock.calls[0] ?? [];
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(String(init?.body))).toEqual({ ref: "octo/widgets#7", action: { action: "opened" } });
  });

  it("posts a card step to its own route", async () => {
    const fetcher = answering(JSON.stringify(unitView));
    const action = { action: "open_card", card: "errors-swallowed-failure" } as const;
    await expect(createApi("t", fetcher).cardAct("octo/widgets#7", action)).resolves.toEqual(unitView);
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect([url, init?.method]).toEqual(["/api/unit/cards", "POST"]);
    expect(new Headers(init?.headers).get("x-prg-token")).toBe("t");
    expect(JSON.parse(String(init?.body))).toEqual({ ref: "octo/widgets#7", action });
  });

  it("gives the record page as text", async () => {
    await expect(createApi("t", answering("# Record")).recordPage("octo/widgets#7")).resolves.toBe("# Record");
  });

  it("throws the message of a refusal", async () => {
    const failed = createApi("t", answering('{"error":"x"}', 409)).act("octo/widgets#7", { action: "opened" });
    await expect(failed).rejects.toThrow(ApiError);
    await expect(failed).rejects.toThrow(/^x$/);
  });

  it("names the status when a refusal has no message", async () => {
    await expect(createApi("t", answering("oops", 500)).queue()).rejects.toThrow("Request failed (500)");
  });
});
