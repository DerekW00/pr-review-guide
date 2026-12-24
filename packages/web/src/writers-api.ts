import { WRITER_REFUSALS, type WriterRefusal, type WriterRequest, type WritersSaved, type WritersView } from "@prg/core";

export interface WritersApi {
  writers(ref: string, again: boolean, signal?: AbortSignal): Promise<WritersView>;
  choose(request: WriterRequest): Promise<WritersSaved>;
}

export class WriterRefused extends Error {
  override readonly name = "WriterRefused";

  constructor(
    message: string,
    readonly code: WriterRefusal | null,
  ) {
    super(message);
  }
}

async function refusal(response: Response): Promise<WriterRefused> {
  const body: unknown = await response.json().catch(() => null);
  const message =
    typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
      ? body.error
      : `Request failed (${response.status})`;
  const code =
    typeof body === "object" && body !== null && "code" in body
      ? (WRITER_REFUSALS.find((each) => each === body.code) ?? null)
      : null;
  return new WriterRefused(message, code);
}

export function createWritersApi(token: string, fetcher: typeof fetch = fetch): WritersApi {
  const headers = { "x-prg-token": token };

  async function send(path: string, request: RequestInit): Promise<Response> {
    const response = await fetcher(path, request);
    if (!response.ok) throw await refusal(response);
    return response;
  }

  return {
    writers: async (ref, again, signal) => {
      const path = `/api/writers?ref=${encodeURIComponent(ref)}&again=${again ? 1 : 0}`;
      const answer: WritersView = await (await send(path, signal ? { headers, signal } : { headers })).json();
      return answer;
    },
    choose: async (request) => {
      const answer: WritersSaved = await (
        await send("/api/writers", {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify(request),
        })
      ).json();
      return answer;
    },
  };
}
