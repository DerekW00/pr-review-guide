import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import { vi } from "vitest";

export const CANARY = "sk-ant-CANARY";

export interface ApiCall {
  readonly path: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: Record<string, unknown>;
  readonly closed: Promise<void>;
}

export type Reply = (response: ServerResponse) => void;

export interface FakeApi {
  readonly origin: string;
  readonly calls: readonly ApiCall[];
  answer(...replies: Reply[]): void;
  close(): Promise<void>;
}

export const START_USAGE = {
  input_tokens: 120,
  cache_read_input_tokens: 30,
  cache_creation_input_tokens: 40,
  output_tokens: 1,
};

export function event(value: { readonly type: string } & Record<string, unknown>): string {
  return `event: ${value.type}\ndata: ${JSON.stringify(value)}\n\n`;
}

export function start(model = "claude-opus-5-6"): string {
  return event({
    type: "message_start",
    message: {
      id: "msg_1",
      type: "message",
      role: "assistant",
      model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: START_USAGE,
    },
  });
}

export function block(index: number, content: { readonly type: string } & Record<string, unknown>): string {
  return (
    event({ type: "content_block_start", index, content_block: content }) +
    event({ type: "content_block_stop", index })
  );
}

export function text(index: number, ...parts: readonly string[]): string {
  return [
    event({ type: "content_block_start", index, content_block: { type: "text", text: "", citations: null } }),
    ...parts.map((part) =>
      event({ type: "content_block_delta", index, delta: { type: "text_delta", text: part } }),
    ),
    event({ type: "content_block_stop", index }),
  ].join("");
}

export function end(stop: string, usage: Record<string, unknown> = { output_tokens: 50 }): string {
  return (
    event({ type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage }) +
    event({ type: "message_stop" })
  );
}

export function open(...events: readonly string[]): Reply {
  return (response) => {
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.write(events.join(""));
  };
}

export function stream(...events: readonly string[]): Reply {
  return (response) => {
    open(...events)(response);
    response.end();
  };
}

export function refuse(
  status: number,
  type: string,
  { headers = {}, details }: { headers?: Record<string, string>; details?: Record<string, unknown> } = {},
): Reply {
  return (response) => {
    response.writeHead(status, { "content-type": "application/json", "request-id": CANARY, ...headers });
    response.end(JSON.stringify({ type: "error", error: { type, message: `the key ${CANARY} is bad`, details } }));
  };
}

export function useKey(origin: string, configDir: string, key: string | undefined = CANARY): void {
  for (const name of Object.keys(process.env)) {
    if (name.startsWith("ANTHROPIC_")) vi.stubEnv(name, undefined);
  }
  vi.stubEnv("ANTHROPIC_BASE_URL", origin);
  vi.stubEnv("ANTHROPIC_CONFIG_DIR", configDir);
  vi.stubEnv("ANTHROPIC_LOG", "debug");
  vi.stubEnv("ANTHROPIC_API_KEY", key);
}

export async function startFakeApi(): Promise<FakeApi> {
  const calls: ApiCall[] = [];
  let queue: Reply[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    const closed = new Promise<void>((resolve) => response.once("close", resolve));
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const body: unknown = JSON.parse(Buffer.concat(chunks).toString());
      calls.push({
        path: request.url ?? "",
        headers: request.headers,
        body: body as Record<string, unknown>,
        closed,
      });
      const reply = queue.shift() ?? refuse(500, "api_error");
      reply(response);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("the fake API has no port");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    calls,
    answer: (...replies) => void (queue = replies),
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

export async function gather<T>(items: AsyncIterable<T>): Promise<T[]> {
  const all: T[] = [];
  for await (const item of items) all.push(item);
  return all;
}
