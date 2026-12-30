import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, existsSync } from "node:fs";
import { request, type IncomingHttpHeaders } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { QueueView, UnitAction, UnitView } from "@prg/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fixturesRunner } from "./fixtures-runner.js";
import type { Runner } from "./gh.js";
import { GhError } from "./gh.js";
import { startServer, TOKEN_HEADER, type RunningServer } from "./server.js";
import { readStaticFiles, type StaticFiles } from "./static-files.js";
import { createWorkbench, type Workbench } from "./workbench.js";

const fixtures = new URL("../../../fixtures/", import.meta.url);
const HONO = "honojs/hono#5670";

interface Answer {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

interface Sent {
  readonly method?: string;
  readonly headers?: Record<string, string>;
  readonly body?: string;
}

let run: Runner;
let root: string;
let records: string;
let files: StaticFiles;
let workbench: Workbench;
let server: RunningServer;

beforeAll(async () => {
  run = await fixturesRunner(fileURLToPath(fixtures));
});

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "prg-server-"));
  records = join(root, "records");
  const web = join(root, "web");
  mkdirSync(join(web, "assets"), { recursive: true });
  writeFileSync(join(web, "index.html"), "<!doctype html><title>prg</title>");
  writeFileSync(join(web, "assets", "a.js"), "export {};");
  writeFileSync(join(root, "package.json"), "{}");
  symlinkSync(join(root, "package.json"), join(web, "assets", "link.json"));
  symlinkSync(root, join(web, "outside"));
  const recordDirs = Object.fromEntries(
    ["better-auth/better-auth", "honojs/hono", "cli/cli", "triggerdotdev/trigger.dev"].map((repo) => [
      repo,
      records,
    ]),
  );
  writeFileSync(join(root, "settings.json"), JSON.stringify({ recordDirs }));
  files = await readStaticFiles(web);
  workbench = createWorkbench({ run, configDir: root, now: () => new Date(2026, 11, 22) });
  server = await startServer(workbench, files);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await server.close();
  rmSync(root, { recursive: true, force: true });
});

function port(): string {
  return new URL(server.origin).port;
}

function send(path: string, { method = "GET", headers = {}, body }: Sent = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const sent = request(
      { host: "127.0.0.1", port: port(), path, method, headers, agent: false },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString(),
          }),
        );
      },
    );
    sent.on("error", reject);
    sent.end(body);
  });
}

function authed(path: string, sent: Sent = {}): Promise<Answer> {
  return send(path, { ...sent, headers: { [TOKEN_HEADER]: server.token, ...sent.headers } });
}

function post(body: string, type = "application/json"): Promise<Answer> {
  return authed("/api/unit/actions", { method: "POST", headers: { "content-type": type }, body });
}

function act(action: UnitAction, ref = HONO): Promise<Answer> {
  return post(JSON.stringify({ ref, action }));
}

function unitPath(ref: string, path = "/api/unit"): string {
  return `${path}?ref=${encodeURIComponent(ref)}`;
}

function expectGuarded({ headers }: Answer): void {
  expect(headers).toMatchObject({
    "content-security-policy":
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "cache-control": "no-store",
  });
  expect(headers).not.toHaveProperty("access-control-allow-origin");
}

async function expectStatus(answer: Promise<Answer>, status: number): Promise<Answer> {
  const got = await answer;
  expect(got.status).toBe(status);
  expectGuarded(got);
  return got;
}

const API: readonly (readonly [string, string])[] = [
  ["GET", "/api/queue"],
  ["GET", unitPath(HONO)],
  ["GET", unitPath(HONO, "/api/record-page")],
  ["GET", `${unitPath(HONO, "/api/unit/context")}&again=0`],
  ["POST", "/api/unit/actions"],
  ["POST", "/api/unit/cards"],
  ["POST", "/api/unit/time"],
  ["POST", "/api/reading-time"],
];

describe("startServer", () => {
  it("listens on the loopback address with a new token each time", async () => {
    const other = await startServer(workbench, files);
    try {
      expect(server.origin).toMatch(/^http:\/\/127\.0\.0\.1:[1-9]\d*$/);
      expect(other.token).not.toBe(server.token);
      for (const { token } of [server, other]) {
        expect(Buffer.from(token, "base64url").length).toBeGreaterThanOrEqual(32);
      }
    } finally {
      await other.close();
    }
  });

  it("serves the page files without a token", async () => {
    const page = await expectStatus(send("/"), 200);
    expect(page.body).toContain("<title>prg</title>");
    expect(page.headers["content-type"]).toBe("text/html; charset=utf-8");
    const script = await expectStatus(send("/assets/a.js"), 200);
    expect(script.headers["content-type"]).toBe("text/javascript; charset=utf-8");
  });

  it.each(API)("refuses %s %s without the right token", async (method, path) => {
    const calls = (["queue", "unit", "act", "recordPage", "context", "time", "readingTime"] as const).map((name) =>
      vi.spyOn(workbench, name),
    );
    const headers = { "content-type": "application/json" };
    const tokens = [undefined, "x".repeat(server.token.length), "short", `${server.token}x`];
    for (const token of tokens) {
      const sent = token === undefined ? headers : { ...headers, [TOKEN_HEADER]: token };
      await expectStatus(send(path, { method, headers: sent }), 401);
    }
    for (const call of calls) expect(call).not.toHaveBeenCalled();
  });

  it("refuses a host that is not its own address", async () => {
    const other = Number(port()) === 65535 ? 1 : Number(port()) + 1;
    for (const host of [`localhost:${port()}`, "evil.test", `127.0.0.1:${other}`]) {
      await expectStatus(send("/", { headers: { host } }), 403);
      await expectStatus(authed("/api/queue", { headers: { host } }), 403);
    }
  });

  it("refuses another origin and allows its own", async () => {
    for (const origin of ["http://evil.test", "null"]) {
      await expectStatus(authed("/api/queue", { headers: { origin } }), 403);
      await expectStatus(send("/", { headers: { origin } }), 403);
    }
    await expectStatus(authed("/api/queue", { headers: { origin: server.origin } }), 200);
  });

  it("refuses requests it cannot take, and writes nothing", async () => {
    const calls = vi.spyOn(workbench, "act");
    await expectStatus(authed("/api/unit/actions"), 405);
    await expectStatus(authed("/api/queue", { method: "POST" }), 405);
    await expectStatus(send("/", { method: "POST" }), 405);
    await expectStatus(authed("/api/nothing"), 404);
    await expectStatus(post(JSON.stringify({ ref: HONO, action: { action: "opened" } }), "text/plain"), 415);
    await expectStatus(post("x".repeat(64 * 1024 + 1)), 413);
    const bad = [
      "",
      "{}",
      JSON.stringify({ ref: HONO, action: { action: "erase" } }),
      JSON.stringify({ ref: "nothing", action: { action: "opened" } }),
      JSON.stringify({ ref: HONO, action: { action: "override", depth: "Skim", reason: "a\nb" } }),
    ];
    for (const body of bad) await expectStatus(post(body), 400);
    await expectStatus(authed("/api/unit?ref=nothing"), 400);
    await expectStatus(authed("/api/record-page"), 400);
    expect(calls).not.toHaveBeenCalled();
    expect(existsSync(records)).toBe(false);
  });

  it("refuses a reading time that it cannot take, and writes nothing", async () => {
    const calls = [vi.spyOn(workbench, "time"), vi.spyOn(workbench, "readingTime")];
    const to = (path: string, body: string, type = "application/json") =>
      authed(path, { method: "POST", headers: { "content-type": type }, body });
    const item = { first: null, seconds: 30, endSeen: true };
    const time = { ref: HONO, sections: [item], concepts: [] };
    const bad: readonly (readonly [path: string, body: object])[] = [
      ["/api/unit/time", { ...time, ref: "nothing" }],
      ["/api/unit/time", { ...time, sections: [{ ...item, seconds: 601 }] }],
      ["/api/unit/time", { ...time, sections: [{ ...item, lines: 10 }] }],
      ["/api/unit/time", { ...time, words: "why" }],
      ["/api/reading-time", {}],
      ["/api/reading-time", { on: "no" }],
      ["/api/reading-time", { delete: "one" }],
      ["/api/reading-time", { on: false, delete: "all" }],
    ];
    for (const [path, body] of bad) await expectStatus(to(path, JSON.stringify(body)), 400);
    for (const path of ["/api/unit/time", "/api/reading-time"]) {
      await expectStatus(authed(path), 405);
      await expectStatus(to(path, "{}", "text/plain"), 415);
      const tooBig = await expectStatus(to(path, "x".repeat(64 * 1024 + 1)), 413);
      expect(tooBig.headers.connection).toBe("close");
      await expectStatus(
        authed(path, { method: "POST", headers: { "content-type": "application/json", origin: "http://evil.test" }, body: "{}" }),
        403,
      );
    }
    for (const call of calls) expect(call).not.toHaveBeenCalled();
    expect(existsSync(records)).toBe(false);
    expect(existsSync(join(root, "reading-time.json"))).toBe(false);
  });

  it("answers 413 with Connection: close for a multi-chunk oversized request without Content-Length", async () => {
    const got = await new Promise<Answer>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const sent = request(
        {
          host: "127.0.0.1",
          port: port(),
          path: "/api/unit/time",
          method: "POST",
          headers: {
            [TOKEN_HEADER]: server.token,
            "content-type": "application/json",
            "transfer-encoding": "chunked",
          },
          agent: false,
        },
        (response) => {
          if (timer) clearTimeout(timer);
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () =>
            resolve({
              status: response.statusCode ?? 0,
              headers: response.headers,
              body: Buffer.concat(chunks).toString(),
            }),
          );
        },
      );
      sent.on("error", (error) => {
        if (timer) clearTimeout(timer);
        reject(error);
      });
      sent.write(Buffer.alloc(128 * 1024, "x"));
      timer = setTimeout(() => {
        sent.write(Buffer.alloc(128 * 1024, "x"));
      }, 10);
    });
    expect(got.status).toBe(413);
    expect(got.headers.connection).toBe("close");
    expect(JSON.parse(got.body)).toEqual({ error: "Request too large" });
  });

  it("waits for model.close() to settle before server.close() resolves", async () => {
    let finishClose!: () => void;
    let settled = false;
    const withModel = await startServer(workbench, files, undefined, 0, {
      ask: async function* () {},
      guide: async function* () {},
      stopGuide: () => {},
      close: () =>
        new Promise<void>((resolve) => {
          finishClose = () => {
            settled = true;
            resolve();
          };
        }),
    });
    let closeDone = false;
    const closing = withModel.close().then(() => {
      closeDone = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(closeDone).toBe(false);
    finishClose();
    await closing;
    expect(settled).toBe(true);
    expect(closeDone).toBe(true);
  });

  it.each([
    "/../package.json",
    "/%2e%2e/package.json",
    "/assets/..%2f..%2fpackage.json",
    "//etc/passwd",
    "/assets/link.json",
    "/outside/package.json",
  ])("does not serve %s", async (path) => {
    await expectStatus(send(path), 404);
  });

  it("answers the queue, a unit, a mark, a record page and a refused close", async () => {
    const queued = await expectStatus(authed("/api/queue"), 200);
    expect((JSON.parse(queued.body) as QueueView).items[0]?.id).toBe(HONO);

    const read = await expectStatus(authed(unitPath(HONO)), 200);
    const view = JSON.parse(read.body) as UnitView;
    const part = view.layers[0]?.stops[0]?.hunks[0]?.part;
    if (!part) throw new Error("the fixture has no hunk");

    const marked = await expectStatus(act({ action: "mark", part, mark: "explained" }), 200);
    expect((JSON.parse(marked.body) as UnitView).openHunks).toBe(view.openHunks - 1);

    const refused = await expectStatus(act({ action: "close", endState: "can_explain" }), 409);
    const open = view.layers[0]?.stops.flatMap((stop) => stop.hunks)[1];
    expect((JSON.parse(refused.body) as { error: string }).error).toContain(
      `${open?.part.path}:${open?.newRange.start}`,
    );

    const page = await expectStatus(authed(unitPath(HONO, "/api/record-page")), 200);
    expect(page.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(page.body).toContain("explained on 2026-12-22");
  });

  it("answers 502 when gh fails", async () => {
    vi.spyOn(workbench, "queue").mockRejectedValue(new GhError("other", "HTTP 500: secret detail"));
    const got = await expectStatus(authed("/api/queue"), 502);
    expect(JSON.parse(got.body)).toEqual({ error: "gh request failed (HTTP 500)" });
  });

  it("hides the detail of an unexpected error", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(workbench, "queue").mockRejectedValue(new Error("secret detail"));
    const got = await expectStatus(authed("/api/queue"), 500);
    expect(JSON.parse(got.body)).toEqual({ error: "Unexpected error" });
    expect(logged).toHaveBeenCalled();
  });

  it("holds no verdict", async () => {
    const queued = await expectStatus(authed("/api/queue"), 200);
    const bodies = [queued.body];
    for (const { id } of (JSON.parse(queued.body) as QueueView).items) {
      bodies.push((await expectStatus(authed(unitPath(id)), 200)).body);
    }
    await expectStatus(act({ action: "opened" }), 200);
    bodies.push((await expectStatus(authed(unitPath(HONO, "/api/record-page")), 200)).body);
    bodies.push((await expectStatus(act({ action: "close", endState: "can_explain" }), 409)).body);
    expect(bodies.length).toBeGreaterThan(5);
    for (const body of bodies) {
      expect(body).not.toMatch(/\bapprov\w*|\bLGTM\b/i);
      expect(body).not.toMatch(/\d\s*%/);
    }
  });
});
