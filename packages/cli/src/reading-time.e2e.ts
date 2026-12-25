import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TimeFile, type AskFrame, type GuideSource, type UnitView } from "@prg/core";
import { afterAll, beforeAll, expect, it } from "vitest";
import { CANARY, end, start, startFakeApi, stream, text, type FakeApi } from "./fake-api.fixtures.js";
import { fakeGh, prg, startOpen, type Served } from "./served.fixtures.js";
import { CLAUDE_KEY } from "./writers.fixtures.js";

const UNIT = "octo/widgets#7";
const MARKER = /[A-Z]+-MARKER/;

let root: string;
let config: string;
let records: string;
let fixtures: string;
let marker: string;
let env: NodeJS.ProcessEnv;
let api: FakeApi;
let served: Served | undefined;

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "prg-time-e2e-"));
  config = join(root, "config");
  records = join(root, "records");
  fixtures = join(root, "fixtures");
  mkdirSync(config);
  mkdirSync(join(fixtures, "prs"), { recursive: true });
  const file = (path: string, name: string) => ({
    path,
    previousPath: null,
    status: "modified",
    patch: `@@ -1,2 +1,2 @@\n export const kept = 1;\n-export const ${name} = "OLD-MARKER";\n+export const ${name} = "CODE-MARKER";`,
    additions: 1,
    deletions: 1,
  });
  writeFileSync(
    join(fixtures, "prs", "one.json"),
    JSON.stringify({
      ref: { owner: "octo", repo: "widgets", number: 7 },
      title: "TITLE-MARKER",
      author: "mona",
      body: "BODY-MARKER",
      headOwner: "octo",
      headBranch: "rotate",
      baseBranch: "main",
      headSha: "7".repeat(40),
      state: "open",
      createdAt: "2026-12-20T09:00:00Z",
      mergedAt: null,
      files: [file("src/auth/login.ts", "first"), file("src/table.ts", "second")],
    }),
  );
  writeFileSync(
    join(config, "settings.json"),
    JSON.stringify({ recordDirs: { "octo/widgets": records }, modelRoute: { "octo/widgets": "api" } }),
  );
  api = await startFakeApi();
  const gh = fakeGh(root);
  marker = gh.marker;
  const others = Object.entries(gh.env).filter(([name]) => !name.startsWith("ANTHROPIC_"));
  env = {
    ...Object.fromEntries(others),
    ANTHROPIC_BASE_URL: api.origin,
    ANTHROPIC_CONFIG_DIR: config,
    ANTHROPIC_API_KEY: CANARY,
  };
});

afterAll(async () => {
  await served?.stop();
  await api?.close();
  rmSync(root, { recursive: true, force: true });
});

async function storeGuide(): Promise<void> {
  const flags = ["--fixtures", fixtures, "--config-dir", config];
  const source: GuideSource = JSON.parse(await prg(["guide", "export", UNIT, ...flags], env));
  const cite = ({ id, lines }: GuideSource["hunks"][number]) => {
    const line = lines.find((each) => each.text.startsWith("+"));
    if (!line) throw new Error("no added line");
    return { hunk: id, line: line.line, quote: line.text };
  };
  const [first] = source.hunks;
  if (!first) throw new Error("no hunk");
  const guide = {
    unit: source.unit,
    commits: source.commits,
    summary: "SUMMARY-MARKER is changed.",
    stops: source.hunks.map((hunk, index) => ({
      title: `Section ${index + 1} SECTION-MARKER`,
      kind: "core",
      reason: "REASON-MARKER is what this changes.",
      look: "LOOK-MARKER is what to check.",
      cite: cite(hunk),
      hunks: [hunk.id],
    })),
    concepts: [
      {
        name: "Key rotation",
        explains: "EXPLAINS-MARKER is how a key is replaced.",
        here: { text: "HERE-MARKER is the place.", cite: cite(first) },
        question: "What is ASKED-MARKER for?",
        points: ["POINT-MARKER one", "POINT-MARKER two"],
      },
    ],
    context: [],
    question: "What does UNIT-MARKER do?",
  };
  const path = join(root, "guide.json");
  writeFileSync(path, JSON.stringify(guide));
  await prg(["guide", "import", path, ...flags], env);
}

it("keeps seconds, places and concept names, and no code and nothing typed", async () => {
  await storeGuide();
  const running = await startOpen([UNIT, "--fixtures", fixtures, "--config-dir", config], env);
  served = running;
  const post = async (path: string, body: object): Promise<string> => {
    const response = await running.post(path, body);
    const answer = await response.text();
    expect(response.status, answer).toBe(200);
    return answer;
  };
  const unit = async (): Promise<UnitView> =>
    JSON.parse(await (await running.get(`/api/unit?ref=${encodeURIComponent(UNIT)}`)).text());

  const view = await unit();
  if (view.guide?.state !== "open") throw new Error(`guide is ${view.guide?.state}`);
  const [first, second] = view.guide.stops.map(({ hunks }) => hunks[0]);
  if (!first || !second) throw new Error("the guide has no two sections");

  await post("/api/unit/actions", { ref: UNIT, action: { action: "opened" } });
  await post("/api/unit/actions", { ref: UNIT, action: { action: "override", depth: "Critical", reason: "WHY-MARKER" } });
  await post("/api/unit/actions", { ref: UNIT, action: { action: "guide_shown", stopId: "g1" } });
  await post("/api/unit/cards", { ref: UNIT, action: { action: "answer_area", area: "auth", words: "WORDS-MARKER" } });
  api.answer(stream(start(), text(0, "ANSWER-MARKER is why."), end("end_turn")));
  const question = { ref: UNIT, thread: null, part: first, scope: "hunk", question: "Why QUESTION-MARKER?" };
  const asked = await post("/api/model/ask", { ...question, writer: CLAUDE_KEY.choice });
  const types = asked.trimEnd().split("\n").map((line) => {
    const frame: AskFrame = JSON.parse(line);
    return frame.type;
  });
  expect(types).toEqual(["sent", "text", "done"]);

  const sections = [null, first, second].map((each) => ({ first: each, seconds: 30, endSeen: true }));
  await post("/api/unit/time", { ref: UNIT, sections, concepts: ["c1", "TYPED-MARKER"] });

  const name = "octo__widgets__7.time.json";
  expect(readdirSync(records).sort()).toEqual(["octo__widgets__7.jsonl", name]);
  const record = readFileSync(join(records, "octo__widgets__7.jsonl"), "utf8");
  for (const typed of ["WHY-MARKER", "WORDS-MARKER"]) expect(record).toContain(typed);
  const saved = readFileSync(join(records, name), "utf8");
  expect(saved).not.toMatch(MARKER);
  expect(saved).not.toContain("export const");
  const file = TimeFile.parse(JSON.parse(saved));
  expect(file).toMatchObject({ unit: UNIT, depth: "Critical", lines: 4, prs: 1 });
  expect(file.sections.map(({ first: part, lines }) => [part?.path ?? null, lines])).toEqual([
    [null, 0],
    [first.path, 2],
    [second.path, 2],
  ]);
  expect(file.concepts.map((concept) => concept.name)).toEqual(["Key rotation"]);
  expect((await unit()).reading).toMatchObject({ readStops: ["g1", "g2"], flagged: [], resume: { leftAt: 2 } });

  await post("/api/reading-time", { on: false });
  expect(await unit()).not.toHaveProperty("reading");
  await post("/api/reading-time", { delete: "all" });
  expect(readdirSync(records)).toEqual(["octo__widgets__7.jsonl"]);
  expect(existsSync(marker)).toBe(false);
});
