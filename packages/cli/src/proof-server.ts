import { createServer, type IncomingHttpHeaders } from "node:http";
import { jsonOf } from "./writer-run.js";

export interface ProofRequest {
  readonly method: string;
  readonly path: string;
  readonly headers: IncomingHttpHeaders;
  readonly text: string;
  readonly json: unknown;
}

export interface ProofReply {
  readonly status: number;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body: string;
}

export interface ProofServer {
  readonly origin: string;
  readonly requests: readonly ProofRequest[];
  close(): Promise<void>;
}

const BROKEN: ProofReply = { status: 500, body: "" };
const NO_UPGRADE = "HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n";

export type ProofAnswer = (request: ProofRequest, earlier: readonly ProofRequest[]) => ProofReply;

function replyOf(answer: ProofAnswer, request: ProofRequest, earlier: readonly ProofRequest[]): ProofReply {
  try {
    return answer(request, earlier);
  } catch {
    return BROKEN;
  }
}

export async function startProofServer(answer: ProofAnswer): Promise<ProofServer> {
  const requests: ProofRequest[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("error", () => undefined);
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const text = Buffer.concat(chunks).toString();
      const { method = "", url: path = "", headers } = request;
      const received: ProofRequest = { method, path, headers, text, json: jsonOf(text) };
      const earlier = [...requests];
      requests.push(received);
      const { status, headers: sent, body } = replyOf(answer, received, earlier);
      response.writeHead(status, sent);
      response.end(body);
    });
  });
  server.on("upgrade", (_request, socket) => {
    socket.on("error", () => undefined);
    socket.end(NO_UPGRADE);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("the proof server has no port");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    requests,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
