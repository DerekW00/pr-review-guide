import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { StudyReply, StudyView } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { servePrs } from "./fixtures-runner.js";
import { startServer, TOKEN_HEADER, type RunningServer } from "./server.js";
import { createStudyDesk } from "./study-desk.js";
import { createWorkbench } from "./workbench.js";

const fixtures = new URL("../../../fixtures/", import.meta.url);
const CARDS = fileURLToPath(new URL("cards", fixtures));
const CASES = fileURLToPath(new URL("meetings/cases.json", fixtures));

let configDir: string;
let server: RunningServer;

const now = () => new Date(2026, 11, 25, 10);
const workbench = () => createWorkbench({ run: servePrs([]), configDir, cardsDir: CARDS, now });

beforeEach(async () => {
  configDir = mkdtempSync(join(tmpdir(), "prg-study-server-"));
  writeFileSync(join(configDir, "settings.json"), "{}");
  const study = createStudyDesk({ run: servePrs([]), configDir, cardsDir: CARDS, casesFile: CASES, now });
  server = await startServer(workbench(), new Map(), study);
});

afterEach(async () => {
  await server.close();
  rmSync(configDir, { recursive: true, force: true });
});

async function send(path: string, body?: string, headers: Record<string, string> = {}, to = server) {
  const response = await fetch(`${to.origin}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { [TOKEN_HEADER]: to.token, "content-type": "application/json", ...headers },
    ...(body === undefined ? {} : { body }),
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

function post(action: object, extra: object = {}) {
  return send("/api/study/actions", JSON.stringify({ action, ...extra }));
}

describe("the study routes", () => {
  it("answer the view and take an action", async () => {
    const view = await send("/api/study");
    expect(view.status).toBe(200);
    expect((view.body as StudyView).next.map((line) => line.kind)).toEqual(["case"]);

    const started = await post({ action: "start" });
    expect(started.status).toBe(200);
    expect((started.body as StudyReply).view.session?.id).toBe("2026-12-25-1");
  });

  it("refuse a request without the token", async () => {
    const wrong = { [TOKEN_HEADER]: "x".repeat(server.token.length) };
    expect((await send("/api/study", undefined, wrong)).status).toBe(401);
    expect((await send("/api/study/actions", JSON.stringify({ action: { action: "start" } }), wrong)).status).toBe(401);
  });

  it("refuse what they cannot read", async () => {
    const bad = [
      await post({ action: "erase" }),
      await post({ action: "answer_case", session: "2026-12-25-1", item: 0, words: "  " }),
      await post({ action: "start" }, { extra: 1 }),
      await post({ action: "start", extra: 1 }),
      await send("/api/study/actions", "{"),
    ];
    expect(bad.map((each) => each.status)).toEqual([400, 400, 400, 400, 400]);
    const plain = await send("/api/study/actions", "{}", { "content-type": "text/plain" });
    expect(plain.status).toBe(415);
  });

  it("answer 409 with the reason for a refused step", async () => {
    await post({ action: "start" });
    const refused = await post({ action: "mark_case", session: "2026-12-25-1", item: 0, ticked: [] });
    expect(refused).toEqual({
      status: 409,
      body: { error: "This item cannot take that step now. Reload the page." },
    });
  });

  it("answer 404 on a server without a study desk", async () => {
    const bare = await startServer(workbench(), new Map());
    try {
      expect((await send("/api/study", undefined, {}, bare)).status).toBe(404);
      const body = JSON.stringify({ action: { action: "start" } });
      expect((await send("/api/study/actions", body, {}, bare)).status).toBe(404);
    } finally {
      await bare.close();
    }
  });
});
