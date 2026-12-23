import type { QueueView, UnitAction, UnitView } from "@prg/core";

export interface Api {
  queue(): Promise<QueueView>;
  unit(id: string): Promise<UnitView>;
  act(id: string, action: UnitAction): Promise<UnitView>;
  recordPage(id: string): Promise<string>;
}

export class ApiError extends Error {
  override readonly name = "ApiError";
}

async function refusal(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null);
  const message =
    typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
      ? body.error
      : `Request failed (${response.status})`;
  return new ApiError(message);
}

export function createApi(token: string, fetcher: typeof fetch = fetch): Api {
  async function send(path: string, action?: { ref: string; action: UnitAction }): Promise<Response> {
    const headers = { "x-prg-token": token };
    const response = await fetcher(
      path,
      action
        ? { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(action) }
        : { headers },
    );
    if (!response.ok) throw await refusal(response);
    return response;
  }

  async function view<View>(path: string, action?: { ref: string; action: UnitAction }): Promise<View> {
    return (await (await send(path, action)).json()) as View;
  }

  const about = (path: string, id: string) => `${path}?ref=${encodeURIComponent(id)}`;

  return {
    queue: () => view<QueueView>("/api/queue"),
    unit: (id) => view<UnitView>(about("/api/unit", id)),
    act: (id, action) => view<UnitView>("/api/unit/actions", { ref: id, action }),
    recordPage: async (id) => (await send(about("/api/record-page", id))).text(),
  };
}
