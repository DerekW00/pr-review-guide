import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RecordEvent, StudyEvent } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appendEvents, recordPath } from "./record-store.js";
import { appendStudyEvents } from "./study-log.js";
import { runToday } from "./today.js";

let configDir: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "prg-study-today-"));
});

afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

const now = new Date(2026, 11, 25, 23, 30);
const session = "2026-12-25-1";
const unit = "octo/widgets#1";
const caseItem = { kind: "case", case: "note-lookup", card: "authz-which-rows", reason: "Extra practice." };
const caseFields = { item: 0, case: "note-lookup", card: "authz-which-rows", commit: "aaa111" };

function at(day: number, hour = 10): string {
  return `2026-12-${day}T${hour}:00:00-08:00`;
}

async function log(day: number, ...events: object[]): Promise<void> {
  const started = { type: "study_started", items: [caseItem, caseItem] };
  await appendStudyEvents(
    configDir,
    [started, ...events].map((event) => StudyEvent.parse({ at: at(day), session, ...event })),
  );
}

const marked = { type: "case_self_marked", ...caseFields, cardVersion: 1, points: { a: true } };
const skippedSecond = { type: "study_item_skipped", item: 1, cause: "gone" };
const skippedFirst = { type: "study_item_skipped", item: 0, cause: "owner" };
const endedEarly = { type: "study_ended" };

async function today(): Promise<{ studyCompleted: boolean; promptCompleted: boolean }> {
  return JSON.parse(await runToday({ configDir, now })) as { studyCompleted: boolean; promptCompleted: boolean };
}

describe("runToday studyCompleted", () => {
  it("is true with a done and a skipped item today and no study_ended", async () => {
    await log(25, marked, skippedSecond);
    await expect(today()).resolves.toMatchObject({ studyCompleted: true });
  });

  it.each([
    ["all items skipped", 25, [skippedFirst, skippedSecond]],
    ["a session ended early", 25, [marked, endedEarly]],
    ["a session finished yesterday", 24, [marked, skippedSecond]],
  ])("is false for %s", async (_, day, events) => {
    await log(day, ...events);
    await expect(today()).resolves.toMatchObject({ studyCompleted: false });
  });

  it("is true on the day of the last item of a session that ran over midnight", async () => {
    const dir = join(configDir, "records");
    writeFileSync(join(configDir, "settings.json"), JSON.stringify({ recordDirs: { "octo/widgets": dir } }));
    const part = { pr: 1, path: "src/a.ts", contentHash: "0123456789abcdef", occurrence: 0 };
    const placed = { unit, commit: "aaa111", range: { start: 1, count: 1 }, card: "errors-swallowed-failure" };
    const planned = { kind: "own", meeting: 2, rule: "empty-catch", label: "Confirmed", why: "due", reason: "Due." };
    await appendStudyEvents(
      configDir,
      [
        { type: "study_started", at: at(24, 23), items: [{ ...planned, ...placed, part }, caseItem] },
        { type: "case_skipped", at: "2026-12-25T00:10:00-08:00", ...caseFields, item: 1 },
      ].map((event) => StudyEvent.parse({ session, ...event })),
    );
    const done = { type: "card_self_marked", at: "2026-12-24T23:50:00-08:00", cardVersion: 1, meeting: 2 };
    await appendEvents(recordPath(dir, unit), [
      RecordEvent.parse({ ...done, ...placed, ...part, points: { a: true }, session }),
    ]);
    await expect(today()).resolves.toMatchObject({ studyCompleted: true });
  });

  it("takes an own item from the record of its unit, and its answer is not a prompt of today", async () => {
    const dir = join(configDir, "records");
    writeFileSync(join(configDir, "settings.json"), JSON.stringify({ recordDirs: { "octo/widgets": dir } }));
    const part = { pr: 1, path: "src/a.ts", contentHash: "0123456789abcdef", occurrence: 0 };
    const card = "errors-swallowed-failure";
    const range = { start: 1, count: 1 };
    await log(25);
    const items = [
      {
        ...{ kind: "own", card, meeting: 2, rule: "empty-catch", label: "Confirmed", unit, commit: "aaa111" },
        ...{ part, range, why: "due", reason: "Due." },
      },
    ];
    const own = StudyEvent.parse({ type: "study_started", at: at(25, 11), session: "2026-12-25-2", items });
    await appendStudyEvents(configDir, [own]);
    const base = { at: at(25, 12), unit, commit: "aaa111", ...part, range, card, meeting: 2 };
    const session2 = { session: "2026-12-25-2" };
    await appendEvents(recordPath(dir, unit), [
      RecordEvent.parse({
        type: "prompt_answered",
        prompt: "card",
        ...base,
        words: "lost",
        earlier: null,
        earlierMissing: null,
        ...session2,
      }),
    ]);
    await expect(today()).resolves.toMatchObject({ studyCompleted: false, promptCompleted: false });
    await appendEvents(recordPath(dir, unit), [
      RecordEvent.parse({ type: "card_self_marked", ...base, cardVersion: 1, points: { a: true }, ...session2 }),
    ]);
    await expect(today()).resolves.toMatchObject({ studyCompleted: true, promptCompleted: false });
  });
});
