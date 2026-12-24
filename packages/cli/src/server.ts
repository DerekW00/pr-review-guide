import { randomBytes, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import {
  AskRequest,
  CardAction,
  HideRequest,
  LiveGuideRequest,
  StopGuideRequest,
  StudyAction,
  UnitAction,
  type AskFrame,
  type ErrorFrame,
  type GuideFrame,
  type ModelError,
  type ModelErrorCode,
  type PrRef,
} from "@prg/core";
import { z } from "zod";
import { parseRef } from "./args.js";
import { describeFailure, UserError } from "./errors.js";
import { GhError } from "./gh.js";
import { ModelFailure, ModelRefusal } from "./model-failure.js";
import type { StaticFiles } from "./static-files.js";
import type { StudyDesk } from "./study-desk.js";
import type { Workbench } from "./workbench.js";

export const TOKEN_HEADER = "x-prg-token";

const BODY_LIMIT = 64 * 1024;
const CONTEXT_ROUTE = "/api/unit/context";
const QUIET_ROUTES = ["/api/model/", CONTEXT_ROUTE];
const STACK_FRAME = /^ +at .*:\d+:\d+\)?$/;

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

export interface ModelDesk {
  ask(ref: PrRef, request: AskRequest, signal: AbortSignal): AsyncIterable<AskFrame>;
  guide(ref: PrRef, request: LiveGuideRequest, signal: AbortSignal): AsyncIterable<GuideFrame>;
  stopGuide(ref: PrRef): void;
  close(): void;
}

interface Answer {
  readonly status: number;
  readonly type: string;
  readonly body: string | Buffer;
}

interface FrameAnswer {
  readonly frames: AsyncIterable<AskFrame | GuideFrame>;
}

interface Refused {
  readonly error: string;
  readonly code?: ModelErrorCode;
}

interface Desks {
  readonly study: StudyDesk | undefined;
  readonly model: ModelDesk | undefined;
}

interface Context {
  readonly workbench: Workbench;
  readonly desks: Desks;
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
    desks: Desks,
    signal: AbortSignal,
  ): Promise<Answer | FrameAnswer>;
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

function deskOf<Desk>(desk: Desk | undefined): Desk {
  if (!desk) throw new Refusal(404, "Not found");
  return desk;
}

const ROUTES: Readonly<Record<string, Route>> = {
  "/api/queue": {
    method: "GET",
    answer: async (workbench) => json(await workbench.queue()),
  },
  "/api/queue/hidden": {
    method: "POST",
    answer: async (workbench, _query, request) => {
      const { prs, hidden } = await readJson(request, HideRequest);
      await workbench.hide(prs.map(refFrom), hidden);
      return json({});
    },
  },
  "/api/unit": {
    method: "GET",
    answer: async (workbench, query) => json(await workbench.unit(refFrom(query.get("ref")))),
  },
  [CONTEXT_ROUTE]: {
    method: "GET",
    answer: async (workbench, query, _request, _desks, signal) => {
      const again = query.get("again");
      if (again !== "0" && again !== "1") throw new Refusal(400, "Bad request");
      return json(await workbench.context(refFrom(query.get("ref")), again === "1", signal));
    },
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
    answer: async (_workbench, _query, _request, { study }) => json(await deskOf(study).view()),
  },
  "/api/study/actions": {
    method: "POST",
    answer: async (_workbench, _query, request, { study }) => {
      const desk = deskOf(study);
      const { action } = await readJson(request, studyRequest);
      return json(await desk.act(action));
    },
  },
  "/api/model/ask": {
    method: "POST",
    answer: async (_workbench, _query, request, { model }, signal) => {
      const desk = deskOf(model);
      const asked = await readJson(request, AskRequest);
      return { frames: desk.ask(refFrom(asked.ref), asked, signal) };
    },
  },
  "/api/model/guide": {
    method: "POST",
    answer: async (_workbench, _query, request, { model }, signal) => {
      const desk = deskOf(model);
      const asked = await readJson(request, LiveGuideRequest);
      return { frames: desk.guide(refFrom(asked.ref), asked, signal) };
    },
  },
  "/api/model/guide/stop": {
    method: "POST",
    answer: async (_workbench, _query, request, { model }) => {
      const desk = deskOf(model);
      const { ref } = await readJson(request, StopGuideRequest);
      desk.stopGuide(refFrom(ref));
      return json({});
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
  { workbench, desks, files, origin, token }: Context,
  request: IncomingMessage,
  signal: AbortSignal,
): Promise<Answer | FrameAnswer> {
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
  const query = new URLSearchParams(mark < 0 ? "" : target.slice(mark));
  return route.answer(workbench, query, request, desks, signal);
}

function framesOnly(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const { stack = "", message } = error;
  const said = stack.indexOf(message);
  const frames = (said < 0 ? stack : stack.slice(said + message.length)).split("\n");
  return [error.constructor.name, ...frames.filter((line) => STACK_FRAME.test(line))].join("\n");
}

function refused(error: unknown, shown: (error: unknown) => unknown = (each) => each): readonly [status: number, body: Refused] {
  if (error instanceof Refusal) return [error.status, { error: error.message }];
  if (error instanceof ModelFailure) return [error.status, error.view()];
  if (error instanceof ModelRefusal) return [409, error.view()];
  if (error instanceof UserError) return [409, { error: error.message }];
  if (error instanceof GhError) return [502, { error: describeFailure(error) ?? "gh request failed" }];
  console.error(shown(error));
  return [500, { error: "Unexpected error" }];
}

function modelRefused(error: unknown): readonly [status: number, body: ModelError] {
  const [status, body] = refused(error, framesOnly);
  return [status, { code: "api_error", ...body }];
}

function errorFrame(error: unknown): ErrorFrame {
  const [, body] = modelRefused(error);
  return { type: "error", usage: null, ...body };
}

function write(response: ServerResponse, { status, type, body }: Answer): void {
  response.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": type }).end(body);
}

async function writeFrames(response: ServerResponse, { frames }: FrameAnswer, signal: AbortSignal) {
  const send = (frame: AskFrame | GuideFrame) => response.write(`${JSON.stringify(frame)}\n`);
  try {
    for await (const frame of frames) {
      if (signal.aborted) break;
      if (!response.headersSent) {
        response.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/x-ndjson; charset=utf-8" });
      }
      if (!send(frame)) await once(response, "drain", { signal });
    }
    if (!response.headersSent && !signal.aborted) throw new Error("an answer without a frame");
  } catch (error) {
    if (signal.aborted) return;
    if (!response.headersSent) {
      const [status, body] = modelRefused(error);
      return write(response, json(body, status));
    }
    send(errorFrame(error));
  }
  response.end();
}

async function respond(context: Context, request: IncomingMessage, response: ServerResponse) {
  const closed = new AbortController();
  response.once("close", () => closed.abort());
  try {
    const answered = await answer(context, request, closed.signal);
    if ("frames" in answered) await writeFrames(response, answered, closed.signal);
    else write(response, answered);
  } catch (error) {
    if (closed.signal.aborted && error === closed.signal.reason) return;
    const quiet = QUIET_ROUTES.some((route) => request.url?.startsWith(route));
    const [status, body] = quiet ? refused(error, framesOnly) : refused(error);
    write(response, json(body, status));
  }
}

function portInUse(port: number): string {
  return `port ${port} is in use. Another prg page may be open: stop it first, or change "port" in the settings file.`;
}

export async function startServer(
  workbench: Workbench,
  files: StaticFiles,
  study?: StudyDesk,
  port = 0,
  model?: ModelDesk,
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
  const context = { workbench, desks: { study, model }, files, origin, token: Buffer.from(token) };
  server.on("request", (request, response) => void respond(context, request, response));
  return {
    origin,
    token,
    close: () =>
      new Promise((resolve, reject) => {
        model?.close();
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}
