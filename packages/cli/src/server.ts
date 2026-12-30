import { timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import {
  AskRequest,
  CardAction,
  HideRequest,
  LiveGuideRequest,
  ReadingTimeRequest,
  StopGuideRequest,
  StudyAction,
  TimeRequest,
  UnitAction,
  WriterRequest,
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
import { newToken } from "./page-token.js";
import type { StaticFiles } from "./static-files.js";
import type { StudyDesk } from "./study-desk.js";
import type { Workbench } from "./workbench.js";
import { WriterRefused, type WritersDesk } from "./writers-desk.js";

export const TOKEN_HEADER = "x-prg-token";

const BODY_LIMIT = 64 * 1024;
const CONTEXT_ROUTE = "/api/unit/context";
const WRITERS_ROUTE = "/api/writers";
const QUIET_ROUTES = ["/api/model/", CONTEXT_ROUTE, WRITERS_ROUTE];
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
  close(): Promise<void> | void;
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
  readonly writers: WritersDesk | undefined;
}

interface Context {
  readonly workbench: Workbench;
  readonly desks: Desks;
  readonly files: StaticFiles;
  readonly origin: string;
  readonly token: Buffer;
}

type Answerer = (
  workbench: Workbench,
  query: URLSearchParams,
  request: IncomingMessage,
  desks: Desks,
  signal: AbortSignal,
) => Promise<Answer | FrameAnswer>;

type Route = Readonly<Partial<Record<"GET" | "POST", Answerer>>>;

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

function againFrom(query: URLSearchParams): boolean {
  const again = query.get("again");
  if (again !== "0" && again !== "1") throw new Refusal(400, "Bad request");
  return again === "1";
}

async function readBody(request: IncomingMessage): Promise<string> {
  const declared = Number(request.headers["content-length"]);
  if (Number.isFinite(declared) && declared > BODY_LIMIT) {
    request.resume();
    throw new Refusal(413, "Request too large");
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > BODY_LIMIT) {
      request.resume();
      throw new Refusal(413, "Request too large");
    }
    chunks.push(chunk);
  }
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
    GET: async (workbench) => json(await workbench.queue()),
  },
  "/api/queue/hidden": {
    POST: async (workbench, _query, request) => {
      const { prs, hidden } = await readJson(request, HideRequest);
      await workbench.hide(prs.map(refFrom), hidden);
      return json({});
    },
  },
  "/api/unit": {
    GET: async (workbench, query) => json(await workbench.unit(refFrom(query.get("ref")))),
  },
  [CONTEXT_ROUTE]: {
    GET: async (workbench, query, _request, _desks, signal) => {
      const again = againFrom(query);
      return json(await workbench.context(refFrom(query.get("ref")), again, signal));
    },
  },
  "/api/record-page": {
    GET: async (workbench, query) => ({
      status: 200,
      type: "text/plain; charset=utf-8",
      body: await workbench.recordPage(refFrom(query.get("ref"))),
    }),
  },
  "/api/unit/actions": {
    POST: async (workbench, _query, request) => {
      const { ref, action } = await readActionRequest(request, actionRequest);
      return json(await workbench.act(ref, action));
    },
  },
  "/api/unit/cards": {
    POST: async (workbench, _query, request) => {
      const { ref, action } = await readActionRequest(request, cardRequest);
      return json(await workbench.cardAct(ref, action));
    },
  },
  "/api/unit/time": {
    POST: async (workbench, _query, request) => {
      const { ref, ...spent } = await readJson(request, TimeRequest);
      return json({ reading: await workbench.time(refFrom(ref), spent) });
    },
  },
  "/api/reading-time": {
    POST: async (workbench, _query, request) => {
      await workbench.readingTime(await readJson(request, ReadingTimeRequest));
      return json({});
    },
  },
  "/api/study": {
    GET: async (_workbench, _query, _request, { study }) => json(await deskOf(study).view()),
  },
  "/api/study/actions": {
    POST: async (_workbench, _query, request, { study }) => {
      const desk = deskOf(study);
      const { action } = await readJson(request, studyRequest);
      return json(await desk.act(action));
    },
  },
  [WRITERS_ROUTE]: {
    GET: async (_workbench, query, _request, { writers }) => {
      const desk = deskOf(writers);
      return json(await desk.view(refFrom(query.get("ref")), againFrom(query)));
    },
    POST: async (_workbench, _query, request, { writers }) => {
      const desk = deskOf(writers);
      const { ref, choice, confirmed } = await readJson(request, WriterRequest);
      return json(await desk.save(refFrom(ref), choice, confirmed));
    },
  },
  "/api/model/ask": {
    POST: async (_workbench, _query, request, { model }, signal) => {
      const desk = deskOf(model);
      const asked = await readJson(request, AskRequest);
      return { frames: desk.ask(refFrom(asked.ref), asked, signal) };
    },
  },
  "/api/model/guide": {
    POST: async (_workbench, _query, request, { model }, signal) => {
      const desk = deskOf(model);
      const asked = await readJson(request, LiveGuideRequest);
      return { frames: desk.guide(refFrom(asked.ref), asked, signal) };
    },
  },
  "/api/model/guide/stop": {
    POST: async (_workbench, _query, request, { model }) => {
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
  const { method } = request;
  const answerer = method === "GET" || method === "POST" ? route[method] : undefined;
  if (!answerer) throw new Refusal(405, "Method not allowed");
  const query = new URLSearchParams(mark < 0 ? "" : target.slice(mark));
  return answerer(workbench, query, request, desks, signal);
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

function write(response: ServerResponse, { status, type, body }: Answer, request?: IncomingMessage): void {
  const headers = { ...SECURITY_HEADERS, "Content-Type": type, ...(status === 413 ? { Connection: "close" } : {}) };
  if (status === 413 && request) response.once("finish", () => request.destroy());
  response.writeHead(status, headers).end(body);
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
    else write(response, answered, request);
  } catch (error) {
    if (closed.signal.aborted && error === closed.signal.reason) return;
    if (error instanceof WriterRefused) return write(response, json(error.view(), 409), request);
    const quiet = QUIET_ROUTES.some((route) => request.url?.startsWith(route));
    const [status, body] = quiet ? refused(error, framesOnly) : refused(error);
    write(response, json(body, status), request);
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
  writers?: WritersDesk,
  token = newToken(),
): Promise<RunningServer> {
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
  const context = { workbench, desks: { study, model, writers }, files, origin, token: Buffer.from(token) };
  const inFlight = new Set<Promise<void>>();
  server.on("request", (request, response) => {
    const task = respond(context, request, response).finally(() => inFlight.delete(task));
    inFlight.add(task);
  });
  return {
    origin,
    token,
    close: async () => {
      const stoppingModel = Promise.resolve(model?.close());
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      });
      await Promise.allSettled([...inFlight, stoppingModel]);
    },
  };
}
