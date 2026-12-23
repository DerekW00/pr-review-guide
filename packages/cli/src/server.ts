import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { CardAction, StudyAction, UnitAction, type PrRef } from "@prg/core";
import { z } from "zod";
import { parseRef } from "./args.js";
import { describeFailure, UserError } from "./errors.js";
import { GhError } from "./gh.js";
import type { StaticFiles } from "./static-files.js";
import type { StudyDesk } from "./study-desk.js";
import type { Workbench } from "./workbench.js";

export const TOKEN_HEADER = "x-prg-token";

const BODY_LIMIT = 64 * 1024;

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

const actionRequest = z.strictObject({ ref: z.string(), action: UnitAction });
const cardRequest = z.strictObject({ ref: z.string(), action: CardAction });
const studyRequest = z.strictObject({ action: StudyAction });

export interface RunningServer {
  readonly origin: string;
  readonly token: string;
  close(): Promise<void>;
}

interface Answer {
  readonly status: number;
  readonly type: string;
  readonly body: string | Buffer;
}

interface Context {
  readonly workbench: Workbench;
  readonly study: StudyDesk | undefined;
  readonly files: StaticFiles;
  readonly origin: string;
  readonly token: Buffer;
}

interface Route {
  readonly method: "GET" | "POST";
  answer(
    workbench: Workbench,
    query: URLSearchParams,
    request: IncomingMessage,
    study: StudyDesk | undefined,
  ): Promise<Answer>;
}

class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function json(value: unknown, status = 200): Answer {
  return { status, type: "application/json; charset=utf-8", body: JSON.stringify(value) };
}

function refFrom(text: string | null): PrRef {
  const ref = parseRef(text ?? "");
  if (!ref) throw new Refusal(400, "Bad request");
  return ref;
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= BODY_LIMIT) chunks.push(chunk);
  }
  if (size > BODY_LIMIT) throw new Refusal(413, "Request too large");
  return Buffer.concat(chunks).toString();
}

async function readJson<T>(request: IncomingMessage, shape: z.ZodType<T>): Promise<T> {
  const [mediaType = ""] = (request.headers["content-type"] ?? "").split(";");
  if (mediaType.trim().toLowerCase() !== "application/json") throw new Refusal(415, "Send application/json");
  const source = await readBody(request);
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    throw new Refusal(400, "Bad request");
  }
  const parsed = shape.safeParse(value);
  if (!parsed.success) throw new Refusal(400, "Bad request");
  return parsed.data;
}

async function readActionRequest<Action>(
  request: IncomingMessage,
  shape: z.ZodType<{ ref: string; action: Action }>,
) {
  const { ref, action } = await readJson(request, shape);
  return { ref: refFrom(ref), action };
}

function deskOf(study: StudyDesk | undefined): StudyDesk {
  if (!study) throw new Refusal(404, "Not found");
  return study;
}

const ROUTES: Readonly<Record<string, Route>> = {
  "/api/queue": {
    method: "GET",
    answer: async (workbench) => json(await workbench.queue()),
  },
  "/api/unit": {
    method: "GET",
    answer: async (workbench, query) => json(await workbench.unit(refFrom(query.get("ref")))),
  },
  "/api/record-page": {
    method: "GET",
    answer: async (workbench, query) => ({
      status: 200,
      type: "text/plain; charset=utf-8",
      body: await workbench.recordPage(refFrom(query.get("ref"))),
    }),
  },
  "/api/unit/actions": {
    method: "POST",
    answer: async (workbench, _query, request) => {
      const { ref, action } = await readActionRequest(request, actionRequest);
      return json(await workbench.act(ref, action));
    },
  },
  "/api/unit/cards": {
    method: "POST",
    answer: async (workbench, _query, request) => {
      const { ref, action } = await readActionRequest(request, cardRequest);
      return json(await workbench.cardAct(ref, action));
    },
  },
  "/api/study": {
    method: "GET",
    answer: async (_workbench, _query, _request, study) => json(await deskOf(study).view()),
  },
  "/api/study/actions": {
    method: "POST",
    answer: async (_workbench, _query, request, study) => {
      const desk = deskOf(study);
      const { action } = await readJson(request, studyRequest);
      return json(await desk.act(action));
    },
  },
};

function holdsToken(request: IncomingMessage, token: Buffer): boolean {
  const sent = request.headers[TOKEN_HEADER];
  if (typeof sent !== "string") return false;
  const given = Buffer.from(sent);
  return given.length === token.length && timingSafeEqual(given, token);
}

async function answer(
  { workbench, study, files, origin, token }: Context,
  request: IncomingMessage,
): Promise<Answer> {
  const { host, origin: from } = request.headers;
  if (host !== new URL(origin).host || (from !== undefined && from !== origin)) {
    throw new Refusal(403, "Forbidden");
  }
  const target = request.url ?? "";
  const mark = target.indexOf("?");
  const path = mark < 0 ? target : target.slice(0, mark);
  if (!path.startsWith("/api/")) {
    const file = files.get(path);
    if (!file) throw new Refusal(404, "Not found");
    if (request.method !== "GET") throw new Refusal(405, "Method not allowed");
    return { status: 200, ...file };
  }
  if (!holdsToken(request, token)) throw new Refusal(401, "Missing or wrong token");
  const route = Object.hasOwn(ROUTES, path) ? ROUTES[path] : undefined;
  if (!route) throw new Refusal(404, "Not found");
  if (request.method !== route.method) throw new Refusal(405, "Method not allowed");
  return route.answer(workbench, new URLSearchParams(mark < 0 ? "" : target.slice(mark)), request, study);
}

function failure(error: unknown): Answer {
  if (error instanceof Refusal) return json({ error: error.message }, error.status);
  if (error instanceof UserError) return json({ error: error.message }, 409);
  if (error instanceof GhError) return json({ error: describeFailure(error) }, 502);
  console.error(error);
  return json({ error: "Unexpected error" }, 500);
}

async function respond(context: Context, request: IncomingMessage, response: ServerResponse) {
  const { status, type, body } = await answer(context, request).catch(failure);
  response.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": type }).end(body);
}

function portInUse(port: number): string {
  return `port ${port} is in use. Another prg page may be open: stop it first, or change "port" in the settings file.`;
}

export async function startServer(
  workbench: Workbench,
  files: StaticFiles,
  study?: StudyDesk,
  port = 0,
): Promise<RunningServer> {
  const token = randomBytes(32).toString("base64url");
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) =>
      reject(error.code === "EADDRINUSE" ? new UserError(portInUse(port)) : error),
    );
    server.listen(port, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("the server has no port");
  const origin = `http://${address.address}:${address.port}`;
  const context = { workbench, study, files, origin, token: Buffer.from(token) };
  server.on("request", (request, response) => void respond(context, request, response));
  return {
    origin,
    token,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}
