import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  Guide,
  RecordEvent,
  type AskFrame,
  type AskScope,
  type GuideFrame,
  type HunkView,
  type ModelError,
  type PartKey,
  type PrInfo,
  type PrRef,
  type UnitAction,
  type UnitView,
  type WriterChoice,
  type WritersView,
} from "@prg/core";
import { startFakeApi, useKey, type FakeApi } from "./fake-api.fixtures.js";
import { servePrs, type FixturePr } from "./fixtures-runner.js";
import type { Runner } from "./gh.js";
import { openServer } from "./open.js";
import { TOKEN_HEADER, type RunningServer } from "./server.js";
import { createWorkbench } from "./workbench.js";
import type { Kits } from "./writer.js";
import { CLAUDE_KEY, CLAUDE_PLAN } from "./writers.fixtures.js";
import { changeWriter, pairOf } from "./writers-store.js";

const fixtures = new URL("../../../fixtures/", import.meta.url);

export const DEEP = "better-auth/better-auth#13095";
export const DEEP_UNIT = "better-auth/better-auth#13094";
export const SKIM = "honojs/hono#5527";
export const STORED = "better-auth__better-auth__13094.json";

export interface Answered<Frame = AskFrame> {
  readonly status: number;
  readonly body: string;
  readonly frames: readonly Frame[];
  readonly error: ModelError | null;
}

export interface Asked {
  readonly ref?: string;
  readonly thread?: string | null;
  readonly scope?: AskScope;
  readonly question?: string;
}

export interface LiveWorld {
  readonly api: FakeApi;
  readonly configDir: string;
  readonly records: string;
  clock: Date;
  prs: readonly FixturePr[];
  beforeRead: (path: string) => void | Promise<void>;
  settings(route?: string, model?: object): void;
  choose(choice?: WriterChoice): Promise<void>;
  show(choice: WriterChoice): void;
  writers(again?: boolean): Promise<WritersView>;
  send(path: string, body?: object): Promise<Response>;
  unit(ref?: string): Promise<UnitView>;
  act(action: UnitAction, ref?: string): Promise<UnitView>;
  cards(action: object, ref?: string): Promise<UnitView>;
  post(path: "ask" | "guide" | "guide/stop", body: object, signal?: AbortSignal): Promise<Response>;
  ask(part: PartKey, asked?: Asked): Promise<Answered>;
  guide(regenerate?: boolean, ref?: string): Promise<Answered<GuideFrame>>;
  opened(ref?: string): Promise<Answered<GuideFrame>>;
  stopGuide(ref?: string): Promise<void>;
  events(): RecordEvent[];
  kept(): string;
  restart(): Promise<void>;
  close(): Promise<void>;
}

export function hunksOf(view: UnitView): HunkView[] {
  return view.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
}

export function partOf(view: UnitView, path: string, index = 0): PartKey {
  const found = hunksOf(view)
    .filter((hunk) => hunk.part.path.endsWith(path))
    .sort((a, b) => a.newRange.start - b.newRange.start)[index];
  if (!found) throw new Error(`no hunk of ${path}`);
  return found.part;
}

export function changed(world: LiveWorld, number: number, change: Partial<FixturePr>): void {
  world.prs = world.prs.map((pr) => (pr.ref.number === number ? { ...pr, ...change } : pr));
}

export function writtenGuide(): Guide {
  return Guide.parse(JSON.parse(readFileSync(new URL(`guides/${STORED}`, fixtures), "utf8")));
}

export function wireOf({ unit: _unit, commits: _commits, why, stops, answer, raiseDepth, ...written }: Guide): string {
  const cited = stops.map((stop) => ({ answer: stop.cite, says: "The cited line says it.", ...stop }));
  const closing = stops[0] && { text: "The cited line says it.", cite: stops[0].cite };
  return JSON.stringify({ ...written, why: why ?? null, stops: cited, answer: answer ?? closing, raiseDepth: raiseDepth ?? null });
}

export function refOf(text: string): PrRef {
  const [, owner = "", repo = "", number] = /^(.+)\/(.+)#(\d+)$/.exec(text) ?? [];
  return { owner, repo, number: Number(number) };
}

function readFixtures(): FixturePr[] {
  return readdirSync(new URL("prs/", fixtures)).map((name) => {
    const pr = JSON.parse(readFileSync(new URL(`prs/${name}`, fixtures), "utf8")) as PrInfo;
    return { ...pr, state: "open", mergedAt: null, comments: [] };
  });
}

async function readAnswer<Frame extends AskFrame | GuideFrame>(response: Response): Promise<Answered<Frame>> {
  const body = await response.text();
  if (response.status !== 200) {
    return { status: response.status, body, frames: [], error: JSON.parse(body) as ModelError };
  }
  const frames = body.trimEnd().split("\n").map((line) => JSON.parse(line) as Frame);
  const last = frames.at(-1);
  return { status: 200, body, frames, error: last?.type === "error" ? last : null };
}

export async function startWorld(kits?: Kits): Promise<LiveWorld> {
  const root = mkdtempSync(join(tmpdir(), "prg-desk-"));
  const configDir = join(root, "config");
  const records = join(root, "records");
  const webDir = join(root, "web");
  for (const dir of [configDir, webDir]) mkdirSync(dir);
  writeFileSync(join(webDir, "index.html"), "<!doctype html>");
  const api = await startFakeApi();
  useKey(api.origin, configDir);

  const run: Runner = async (args) => {
    await world.beforeRead(args[3] ?? "");
    return servePrs(world.prs)(args);
  };
  const now = () => world.clock;
  let server: RunningServer;

  async function send(path: string, body?: object, signal?: AbortSignal): Promise<Response> {
    return fetch(new URL(path, server.origin), {
      method: body ? "POST" : "GET",
      headers: { [TOKEN_HEADER]: server.token, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });
  }

  async function view(sent: Promise<Response>): Promise<UnitView> {
    const response = await sent;
    if (response.status !== 200) throw new Error(await response.text());
    return (await response.json()) as UnitView;
  }

  let writer = CLAUDE_KEY.choice;
  let routed: "api" | "cli" = "api";

  const world: LiveWorld = {
    api,
    configDir,
    records,
    clock: new Date(2026, 11, 23, 10),
    prs: readFixtures(),
    beforeRead: () => undefined,
    settings(route = "api", model = {}) {
      routed = route === "cli" ? "cli" : "api";
      writer = route === "cli" ? CLAUDE_PLAN.choice : CLAUDE_KEY.choice;
      const repos = ["better-auth/better-auth", "honojs/hono"];
      const each = (value: string) => Object.fromEntries(repos.map((repo) => [repo, value]));
      writeFileSync(
        join(configDir, "settings.json"),
        JSON.stringify({ recordDirs: each(records), modelRoute: each(route), model }),
      );
    },
    async choose(choice = writer) {
      const entry = { choice, efforts: [], confirmed: [pairOf(choice)] };
      for (const ref of [DEEP, SKIM]) await changeWriter(configDir, refOf(ref), routed, () => entry);
      writer = choice;
    },
    show(choice) {
      writer = choice;
    },
    async writers(again = false) {
      const response = await send(`/api/writers?ref=${encodeURIComponent(DEEP)}&again=${again ? 1 : 0}`);
      if (response.status !== 200) throw new Error(await response.text());
      const shown: WritersView = JSON.parse(await response.text());
      return shown;
    },
    send: (path, body) => send(path, body),
    unit: (ref = DEEP) => view(send(`/api/unit?ref=${encodeURIComponent(ref)}`)),
    act: (action, ref = DEEP) => view(send("/api/unit/actions", { ref, action })),
    cards: (action, ref = DEEP) => view(send("/api/unit/cards", { ref, action })),
    post: (path, body, signal) => send(`/api/model/${path}`, { writer, ...body }, signal),
    ask: async (part, { ref = DEEP, thread = null, scope = "hunk", question = "What does it do?" } = {}) =>
      readAnswer(await send("/api/model/ask", { ref, thread, part, scope, question, writer })),
    guide: async (regenerate = false, ref = DEEP) => readAnswer(await send("/api/model/guide", { ref, regenerate, writer })),
    opened: async (ref = DEEP) =>
      readAnswer(await send("/api/model/guide", { ref, regenerate: false, automatic: true, writer })),
    async stopGuide(ref = DEEP) {
      const { status } = await send("/api/model/guide/stop", { ref });
      if (status !== 200) throw new Error(`the stop was answered with ${status}`);
    },
    events() {
      if (!existsSync(records)) return [];
      return readdirSync(records)
        .filter((name) => name.endsWith(".jsonl"))
        .flatMap((name) => readFileSync(join(records, name), "utf8").trimEnd().split("\n"))
        .map((line) => RecordEvent.parse(JSON.parse(line)));
    },
    kept: () =>
      readdirSync(root, { recursive: true, encoding: "utf8" })
        .map((name) => join(root, name))
        .filter((path) => statSync(path).isFile())
        .map((path) => readFileSync(path, "utf8"))
        .join("\n"),
    async restart() {
      await server.close();
      await serve();
    },
    async close() {
      await server.close();
      await api.close();
      rmSync(root, { recursive: true, force: true });
    },
  };
  world.settings();
  async function serve(): Promise<void> {
    const own = kits ? { kits } : {};
    const workbench = createWorkbench({ run, configDir, now, ...own });
    ({ server } = await openServer({ workbench, webDir, configDir, ref: null, now, ...own }));
  }
  await serve();
  return world;
}
