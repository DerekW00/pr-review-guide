import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { QueueView, UnitAction, UnitView } from "@prg/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { changedLines, fakeGh, leakedLines, prg, repo, startOpen, type Served } from "./served.fixtures.js";

const UNIT = "better-auth/better-auth#13094";
const OPENED = "better-auth/better-auth#13095";
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

let root: string;
let records: string;
let marker: string;
let env: NodeJS.ProcessEnv;
let opened: Served;

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "prg-e2e-"));
  records = join(root, "records");
  writeFileSync(
    join(root, "settings.json"),
    JSON.stringify({ recordDirs: { "better-auth/better-auth": records } }),
  );
  ({ env, marker } = fakeGh(root));
  opened = await startOpen([OPENED, "--fixtures", "fixtures", "--config-dir", root], env);
});

afterAll(async () => {
  await opened?.stop();
  rmSync(root, { recursive: true, force: true });
});

async function json<T>(path: string): Promise<T> {
  const response = await opened.get(path);
  expect(response.status).toBe(200);
  return (await response.json()) as T;
}

function act(action: UnitAction): Promise<Response> {
  return opened.post("/api/unit/actions", { ref: OPENED, action });
}

async function done(action: UnitAction): Promise<UnitView> {
  const response = await act(action);
  expect(response.status).toBe(200);
  return (await response.json()) as UnitView;
}

describe("the built tool on fixtures", () => {
  it("finds a changed line that a JSON record holds with escapes", () => {
    const line = String.raw`const path = "a\b";`;
    expect(leakedLines(`${JSON.stringify({ note: line })}\n`, [line])).toEqual([line]);
    expect(leakedLines(`- ${line}\n`, [line])).toEqual([line]);
  });

  it("serves the page, records a read and close of a stack, and leaves gh alone", async () => {
    const { url } = opened;
    expect(url.href).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#token=/);

    const page = await fetch(new URL("/", url.origin));
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toBe(readFileSync(join(repo, "packages/web/dist/index.html"), "utf8"));
    const named = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(([, path = ""]) => path);
    expect(named.map((path) => path.split(".").at(-1)).sort()).toEqual(["css", "js"]);
    for (const path of named) {
      const file = await fetch(new URL(path, url.origin));
      expect(file.status).toBe(200);
      expect(file.headers.get("content-type")).toBe(
        path.endsWith(".js") ? "text/javascript; charset=utf-8" : "text/css; charset=utf-8",
      );
      expect(file.headers.get("content-security-policy")).toBe(CSP);
    }

    expect((await fetch(new URL("/api/queue", url.origin))).status).toBe(401);
    expect((await json<QueueView>("/api/queue")).items).toHaveLength(5);

    const stack = ["better-auth/better-auth#13094", "better-auth/better-auth#13095"];
    const hide = (body: object) => opened.post("/api/queue/hidden", body);
    expect((await hide({ prs: ["not a pull request"], hidden: true })).status).toBe(400);
    expect((await hide({ prs: stack, hidden: true })).status).toBe(200);
    const without = await json<QueueView>("/api/queue");
    expect(without.items).toHaveLength(4);
    expect(without.hidden.map(({ id }) => id)).toEqual([UNIT]);
    expect(await prg(["queue", "--fixtures", "fixtures", "--config-dir", root], env)).toContain("Hidden by you: 1");
    expect((await hide({ prs: stack, hidden: false })).status).toBe(200);
    expect((await json<QueueView>("/api/queue")).items).toHaveLength(5);

    const view = await json<UnitView>(`/api/unit?ref=${encodeURIComponent(OPENED)}`);
    expect(view.id).toBe(UNIT);
    expect(view.layers).toHaveLength(2);
    const stops = view.layers.flatMap((layer) => layer.stops.map((stop) => ({ pr: layer.ref.number, stop })));
    const hunks = stops.flatMap(({ stop }) => stop.hunks);
    expect(hunks).toHaveLength(21);
    expect(hunks.flatMap((hunk) => hunk.threads).map((thread) => thread.line)).toContain(451);

    await done({ action: "opened" });
    for (const { pr, stop } of stops) await done({ action: "shown", pr, stopId: stop.id });
    expect((await act({ action: "close", endState: "can_explain" })).status).toBe(409);
    const [first, ...rest] = hunks.map((hunk) => hunk.part);
    await done({ action: "mark", part: first!, mark: "explained" });
    expect((await act({ action: "mark_parts", parts: [first!, ...rest], mark: "explained" })).status).toBe(409);
    expect((await done({ action: "mark_parts", parts: rest, mark: "explained" })).openHunks).toBe(0);
    expect((await done({ action: "close", endState: "can_explain" })).endState).toBe("can_explain");

    const names = ["better-auth__better-auth__13094.jsonl", "better-auth__better-auth__13094.md"];
    expect(readdirSync(records).sort()).toEqual(names);
    const lines = changedLines("fixtures");
    expect(lines.length).toBeGreaterThan(0);
    for (const name of names) {
      const record = readFileSync(join(records, name), "utf8");
      expect(leakedLines(record, lines)).toEqual([]);
      expect(record).not.toMatch(/\bapprov\w*|\bLGTM\b|\bsafe\b/i);
      expect(record).not.toMatch(/\d\s*%/);
    }

    const after = await json<QueueView>("/api/queue");
    expect(after.items).toHaveLength(4);
    expect(after.closedUnits).toBe(1);

    const today = (await prg(["today", "--config-dir", root], env)).trimEnd().split("\n");
    expect(today).toHaveLength(1);
    expect(JSON.parse(today[0] ?? "")).toMatchObject({
      unitsClosed: { can_explain: 1 },
      promptCompleted: false,
      studyCompleted: false,
    });

    const queued = await prg(["queue", "--fixtures", "fixtures", "--config-dir", root], env);
    expect(queued.split("\n").filter((line) => /^(Skim|Standard|Deep|Critical) /.test(line))).toHaveLength(4);

    expect(opened.stdout()).toBe(`${url.href}\n`);
    expect(existsSync(marker)).toBe(false);
  });
});
