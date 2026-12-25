import type {
  CardAction,
  HideRequest,
  QueueView,
  ReadingTimeRequest,
  ReadingView,
  TimeRequest,
  UnitAction,
  UnitView,
} from "@prg/core";

export interface Api {
  queue(): Promise<QueueView>;
  hide(request: HideRequest): Promise<void>;
  unit(id: string): Promise<UnitView>;
  act(id: string, action: UnitAction): Promise<UnitView>;
  cardAct(id: string, action: CardAction): Promise<UnitView>;
  recordPage(id: string): Promise<string>;
  time(id: string, sections: TimeRequest["sections"], keepalive: boolean): Promise<ReadingView | null>;
  readingTime(request: ReadingTimeRequest): Promise<void>;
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

interface Step {
  readonly ref: string;
  readonly action: UnitAction | CardAction;
}

export function createSender(token: string, fetcher: typeof fetch = fetch) {
  return async function send(
    path: string,
    body?: unknown,
    signal?: AbortSignal,
    keepalive = false,
  ): Promise<Response> {
    const headers = { "x-prg-token": token };
    const request =
      body === undefined
        ? { headers }
        : { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body) };
    const response = await fetcher(path, {
      ...request,
      ...(signal === undefined ? {} : { signal }),
      ...(keepalive ? { keepalive } : {}),
    });
    if (!response.ok) throw await refusal(response);
    return response;
  };
}

export function createApi(token: string, fetcher: typeof fetch = fetch): Api {
  const send = createSender(token, fetcher);

  async function view<View>(path: string, action?: Step): Promise<View> {
    return (await (await send(path, action)).json()) as View;
  }

  const about = (path: string, id: string) => `${path}?ref=${encodeURIComponent(id)}`;

  return {
    queue: () => view<QueueView>("/api/queue"),
    hide: async (request) => {
      await send("/api/queue/hidden", request);
    },
    unit: (id) => view<UnitView>(about("/api/unit", id)),
    act: (id, action) => view<UnitView>("/api/unit/actions", { ref: id, action }),
    cardAct: (id, action) => view<UnitView>("/api/unit/cards", { ref: id, action }),
    recordPage: async (id) => (await send(about("/api/record-page", id))).text(),
    time: async (id, sections, keepalive) => {
      const request: TimeRequest = { ref: id, sections, concepts: [] };
      const response = await send("/api/unit/time", request, undefined, keepalive);
      const { reading }: { reading: ReadingView | null } = await response.json();
      return reading;
    },
    readingTime: async (request) => {
      await send("/api/reading-time", request);
    },
  };
}
