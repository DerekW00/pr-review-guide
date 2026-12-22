# Page and Record Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `prg queue`, `prg open` and `prg today`: a queue that fits the day, a local page to read one unit stop by stop, and a private append-only record of what the owner read, explained and skipped.

**Architecture:** `packages/core` gets the pure parts: part status, close check, stop placement, day plan, thread placement, record page text, and the types of the API. `packages/cli` gets a `Workbench` (loads units, applies actions, writes events) that both `prg queue` and a loopback `node:http` server use. `packages/web` is a static React page that talks only to that server and shows what the server computed.

**Tech Stack:** TypeScript (strict), Node 22, pnpm workspace, Vitest, zod at the edges, `gh` CLI, React 19, Vite 8, @testing-library/react, jsdom.

**Spec:** `docs/superpowers/specs/2026-12-22-guided-pr-review-design.md`, "Build order" item 2.

## Global Constraints

- Read only toward GitHub, only through `packages/cli/src/gh.ts`, only `gh api --method GET`. PR code is never run or checked out. Do not loosen `READ_PATH`.
- No verdict word ("approved", "approve", "LGTM", "safe") and no risk percentage in any output, response, page or record.
- Depths are exactly `Skim`, `Standard`, `Deep`, `Critical`. End states are exactly `can_explain`, `open_gaps`, `need_person`, `not_read_closely`, shown as "I can explain this", "I have open gaps", "I need another person", "shipped, not read closely".
- A record holds paths, SHAs, content hashes, line ranges and the owner's words. It holds no code, no PR title and no thread text. Diff text is never written to disk.
- `core` imports nothing from Node and does no I/O. `cli` owns all I/O. `web` talks only to the local server. zod only at the edges.
- All text from a reviewed repository is rendered as text, never as HTML. Nothing in a reviewed repository changes the tool.
- Not in this step: cards, written prompts, the "what is this part for?" question, study mode, any model.
- Tests use fakes and `fixtures/` only. Never run the tool or `gh` against a real repository.
- No code comments. Existing tests change only where a type or a decision in this plan changes them; say so in the commit body.
- `pnpm test` and `pnpm typecheck` pass before each commit. Local commits only: no remote, no push, no AI credit line.
- Do not touch `reports/` or `research_notes/`.

## Review Focus

1. A PR gets a new push while its page is open: marking a hunk that is gone must be refused with "reload", and nothing is written. Test in Task 8.
2. A PR is added on top of a stack that was closed as "I have open gaps": the unit must come back to the queue, not stay hidden behind the old close. Tests in Tasks 1 and 7.
3. A record file with a broken line (a crash, a hand edit): the tool must name the file and the line, and never drop, repair or overwrite it. Test in Task 6.
4. A PR title with terminal control characters: `prg queue` must print it as plain characters on one line. Test in Task 7.
5. A unit with no hunk at all (binary files, a pure rename): the page must open, list every file under "not checked", and the unit can be closed. Test in Task 8.

---

## File map

```
packages/core/src/record.ts          change: result on self_marked, prs, partStatus, openParts, checkClose, eventsForPrs
packages/core/src/types.ts           change: AreaHit.side, PrInfo.title, PrInfo.headOwner
packages/core/src/rules.ts           change: sets side
packages/core/src/triage.ts          change: exports hitDepth
packages/core/src/plan-check.ts      change: defaultStops by hunk
packages/core/src/units.ts           change: fork heads, layersOf, refKey, unitTimeBand
packages/core/src/diff.ts            change: hunkTexts
packages/core/src/threads.ts         ReviewThread, placeThreads
packages/core/src/day.ts             planDay
packages/core/src/labels.ts          words shown to the owner
packages/core/src/text.ts            plainLine
packages/core/src/record-page.ts     events -> Markdown
packages/core/src/actions.ts         UnitAction (zod)
packages/core/src/views.ts           QueueView, UnitView and their parts
packages/cli/src/errors.ts           UserError, describeFailure
packages/cli/src/rule-packs.ts       moved from tune.ts: pack files
packages/cli/src/load-units.ts       loadPrs, triagePr, triageUnits
packages/cli/src/gh.ts               change: timeout, scope, incomplete, comments, head SHA
packages/cli/src/fixtures-runner.ts  Runner that answers from fixtures/
packages/cli/src/clock.ts            localIso
packages/cli/src/settings.ts         settings file
packages/cli/src/record-store.ts     record files
packages/cli/src/today.ts            today command
packages/cli/src/workbench.ts        queue, unit, act, recordPage
packages/cli/src/queue.ts            queue command text
packages/cli/src/static-files.ts     built page -> fixed map of files
packages/cli/src/server.ts           loopback server
packages/cli/src/open.ts             open command
packages/cli/src/args.ts             argv -> Command
packages/cli/src/main.ts             change: runs a Command
packages/web/                        React page
fixtures/prs/*.json                  change: title, headOwner
fixtures/threads/*.json              review comments in GitHub's shape
```

### Task 1: Record: gaps, open parts and the close check

**Files:** Modify `packages/core/src/record.ts`, `record.fixtures.ts`, `record.test.ts`.

**Interfaces:**
- Consumes: `RecordEvent`, `PartKey`, `deriveState(events, current)`, `EndState`.
- Produces:
  - `self_marked` has the required field `result: "explained" | "gap"`; `unit_opened` and `unit_closed` have the required field `prs: number[]` (at least one positive integer: the PRs of the unit at that time)
  - `type PartStatus = "open" | "explained" | "gap" | "skipped" | "not_applicable"`
  - `partStatus(events: readonly RecordEvent[], part: PartKey): PartStatus`
  - `openParts(events: readonly RecordEvent[], current: readonly PartKey[]): PartKey[]`
  - `checkClose(events: readonly RecordEvent[], current: readonly PartKey[], endState: EndState): { ok: true } | { ok: false; open: readonly PartKey[] }`
  - `eventsForPrs(events: readonly RecordEvent[], prs: readonly number[]): RecordEvent[]`

- [ ] **Step 1:** Give the fixtures `selfMarked` `result: "explained"`, `closed` and the `unit_opened` event `prs: [7]`, and add `gap = { ...selfMarked, result: "gap" }`. Write failing tests:
  - `RecordEvent` rejects `self_marked` with no `result`, with `result: "approved"`, and a `unit_closed` or `unit_opened` with no `prs` or `prs: []`;
  - "leaves a part open on a gap": `derive([shown, gap], part)` has `explained: []` and `open: [part]`;
  - "takes the last mark": `[selfMarked, gap]` is open, `[gap, selfMarked]` is explained;
  - "drops a gap on a part that is gone": `derive([gap], changed).layers[0].open` is `[]`;
  - "withdraws can_explain when a gap is marked after the close": `[answered, closed, gap]` with `part` gives `endState` `null`; with a later `selfMarked` it is `"can_explain"` again;
  - `partStatus` over no event, `shown`, `skipped`, `gap`, `selfMarked`, `answered`, `notApplicable` gives `open`, `open`, `skipped`, `gap`, `explained`, `explained`, `not_applicable`; `[selfMarked, skipped]` stays `explained`;
  - `openParts([selfMarked], [part, changed])` is `[keyOf(changed)]`: a current part with no event is open;
  - `checkClose` for `can_explain`: refused with the open keys for a part with no event, a shown, a skipped and a gap part; `{ ok: true }` when every part is explained or not applicable, and when `current` is empty;
  - `checkClose` with each of the other three end states is `{ ok: true }` with open parts;
  - `eventsForPrs`: part events of other PRs are dropped, also from the `parts` of a close; a close is kept only when its `prs` hold every asked PR.
- [ ] **Step 2:** Add the two cases that `eventsForPrs` exists for, both through `deriveState(eventsForPrs(events, prs), current)`:
  - "keeps can_explain when the bottom PR of a stack merges": parts in PRs 7 and 8 answered, closed with `prs: [7, 8]`; asked for `[8]` gives `"can_explain"` and no open part;
  - "asks again when a PR joins the stack" (Review Focus 2): closed `open_gaps` with `prs: [7, 8]`; asked for `[7, 8, 9]` gives `null`.
- [ ] **Step 3:** Run `pnpm test record`. Expected: FAIL.
- [ ] **Step 4:** Implement. In `deriveState` a gap decides like the other marks but does not explain: current means open, gone means dropped. Keep the existing meaning of every other test.
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(core): gaps, open parts and the close check`.

### Task 2: Hits with a side, stops by hunk

**Files:** Modify `packages/core/src/types.ts`, `rules.ts`, `triage.ts`, `plan-check.ts`, and `rules.test.ts`, `triage.test.ts`, `plan-check.test.ts`, `packages/cli/src/tune.test.ts` (its one `AreaHit` literal).

**Interfaces:**
- Produces:
  - `type HitSide = "old" | "new" | "file"`; `AreaHit.side: HitSide`
  - `hitDepth(hit: AreaHit, areaDepths?: Readonly<Record<string, Depth>>): Depth` exported from `triage.ts` (today's private `depthOfHit`, with the built-in depths merged in)
  - `defaultStops(hunks: readonly Hunk[], hits: readonly AreaHit[], areaDepths?: Readonly<Record<string, Depth>>): Stop[]`

- [ ] **Step 1:** Write failing tests:
  - `matchRules`: an added-line hit has side `new`, a removed-line hit `old`, a path hit `file` with line 0;
  - "places only the hunk that holds the hit line": a file with new ranges 1 to 5 and 20 to 25 and a `new` hit at line 22 gives stop `auth` with the second hunk and `not-placed` with the first;
  - "reads an old-side hit against the old range": ranges `-10,3 +40,3`, an `old` hit at 11 places the hunk, a `new` hit at 11 does not;
  - "places every hunk of a file on a file hit";
  - "puts a hunk in the area with the highest depth": hits `stored-data` Confirmed and `ci` Confirmed on one hunk place it in `ci`, in either input order; `ci` Likely and `stored-data` Confirmed tie at Deep and the first area name wins (`ci`);
  - "orders stops by depth, then by first path, with not-placed last": areas `public-api` on `a.ts`, `ci` on `z.yml`, `stored-data` on `b.sql` give `["ci", "public-api", "stored-data", "not-placed"]`;
  - "uses the area depths of the pack": `areaDepths: { "public-api": "Critical", ci: "Standard" }` puts `public-api` first;
  - a `Possible` hit places nothing; `planCheck(h, defaultStops(h, hits))` is ok for every case above and, in `packages/cli/src/fixtures.test.ts`, for every fixture with the default pack;
  - in `fixtures.test.ts`: `stack-bottom-auth` gives stop `auth` with 1 hunk (`multi-alg.test.ts`, new range start 430) and `not-placed` with 16.
- [ ] **Step 2:** Run `pnpm test plan-check rules fixtures`. Expected: FAIL.
- [ ] **Step 3:** Implement. Inside a stop, hunks keep the order of the input.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): stops hold the hunks a rule hit`.

### Task 3: PR title and head owner

**Files:** Modify `packages/core/src/types.ts`, `units.ts`, `units.fixtures.ts`, `units.test.ts`, `packages/cli/src/gh.ts`, `gh.test.ts`, `tune.test.ts`, `fixtures.test.ts`, `fixtures/prs/*.json`, `fixtures/README.md`.

**Interfaces:**
- Produces:
  - `PrInfo.title: string`, `PrInfo.headOwner: string | null` (`null` when the head repository is deleted)
  - `layersOf(unit: Unit): readonly PrInfo[]` in `units.ts` (moved from `tune.ts`)
  - `refKey(ref: PrRef): string`: `owner/repo#number` in lower case, for comparing only
  - `unitTimeBand(layers: readonly Triage[]): TimeBand`: the sum of the lows and the sum of the highs
- `loadPr` keeps its signature. `pullSchema` reads `title` and `head.repo` (`{ owner: { login } }` or `null`).

- [ ] **Step 1:** Write failing tests:
  - `groupUnits`: "does not stack on a branch of a fork": `A` with `headOwner: "them"` and `B` (base `a`) give `[[1], [2]]`; the same with `headOwner: null`; `headOwner: "ME"` for owner `me` still stacks;
  - `unitTimeBand` of `{1,3}` and `{20,45}` is `{21,48}`;
  - `loadPr` returns `title` and `headOwner`, and `headOwner: null` for `head.repo: null`.
- [ ] **Step 2:** Run `pnpm test units gh`. Expected: FAIL.
- [ ] **Step 3:** Implement. Update the fakes in `gh.test.ts` and `tune.test.ts` and the strict shape in `fixtures.test.ts`. In each fixture set `headOwner` to `ref.owner` and `title` to a short neutral title written from the branch name. Do not fetch anything. Say in `fixtures/README.md` that these two fields were written by hand and are not GitHub data.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: PR title and head owner, a fork branch is no stack parent`.

### Task 4: Reads that survive a bad PR, shared by all commands

**Files:** Create `packages/cli/src/errors.ts`, `rule-packs.ts`, `load-units.ts`, `load-units.test.ts`. Modify `gh.ts`, `gh.test.ts`, `tune.ts`, `tune.test.ts`.

**Interfaces:**
- Consumes: `layersOf`, `unitId`, `unitDepth`, `loadPr`.
- Produces:
  - `errors.ts`: `class UserError extends Error` (one line for the owner; replaces `RuleFileError`); `describeFailure(error: unknown): string | null` (`GhError` texts moved from `tune.ts`, `UserError` message, `null` for any other error)
  - `gh.ts`: `type SearchScope = "all" | "open"`; `listMyPrs(run: Runner, limit: number, scope: SearchScope): Promise<{ refs: PrRef[]; incomplete: boolean }>`
  - `rule-packs.ts`: `type PackLoader = (ref: PrRef) => Promise<RulePack>`; `readBasePack(path?: string): Promise<RulePack>`; `packLoader(base: RulePack, configDir: string): PackLoader`
  - `load-units.ts`: `PARTLY_READ = "partly read"`; `interface LoadedPr { pr: PrInfo; partial: boolean }`; `loadPrs(run: Runner, refs: readonly PrRef[]): Promise<{ loaded: LoadedPr[]; unread: number }>`; `triagePr(pr: PrInfo, partial: boolean, pack: RulePack): Triage`; `interface TriagedLayer { pr: PrInfo; triage: Triage; pack: RulePack }`; `interface TriagedUnit { id: string; unit: Unit; layers: readonly TriagedLayer[]; depth: Depth }`; `triageUnits(loaded: readonly LoadedPr[], packFor: PackLoader): Promise<TriagedUnit[]>`

- [ ] **Step 1:** Write failing tests:
  - `ghRunner` passes `timeout: 60_000` to `execFile`; an answer `{ killed: true, code: null, signal: "SIGTERM" }` rejects with `GhError` kind `other`;
  - `listMyPrs(run, 100, "open")` sends exactly the queries `is:pr is:open author:@me`, `is:pr is:open assignee:@me`, `is:pr is:open review-requested:@me`; scope `"all"` sends today's four;
  - `incomplete` is `true` when any one search page has `incomplete_results: true`, else `false`;
  - `loadPrs` with three refs, the second answering HTTP 404, gives the first and third in input order and `unread: 1`; a `GhError` of kind `auth` or `missing` rejects;
  - `triageUnits` on the two stack fixtures gives one unit with id `better-auth/better-auth#13094`, two layers bottom first and depth `Critical`;
  - `runTune` prints `Could not read: 1` when one PR answers 404 and rates the rest, `Could not read: 0` otherwise, and prints `Search incomplete: GitHub returned only part of the list` only when `incomplete`.
- [ ] **Step 2:** Run `pnpm test gh load-units tune`. Expected: FAIL.
- [ ] **Step 3:** Move the code out of `tune.ts` and implement. `incomplete_results` is a required field of `searchSchema`; add it to the fakes. `loadPrs` reads at most 6 PRs at a time. `tune` still loads every rule pack before it reads a PR.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS, and no function in `tune.ts` that another command needs.
- [ ] **Step 5:** Commit: `feat(cli): skip unreadable PRs, time out gh, share unit loading`.

### Task 5: Review threads, hunk text and the fixtures runner

**Files:** Create `packages/core/src/threads.ts`, `threads.test.ts`, `packages/cli/src/fixtures-runner.ts`, `fixtures-runner.test.ts`, `fixtures/threads/stack-bottom-auth.json`. Modify `packages/core/src/diff.ts`, `diff.test.ts`, `index.ts`, `packages/cli/src/gh.ts`, `gh.test.ts`, `tune.test.ts`, `fixtures/README.md`.

**Interfaces:**
- Produces:
  - `diff.ts`: `hunkTexts(file: ChangedFile): string[]`: the raw text of each hunk with its `@@` header and context lines, same length and order as `parseFile(file)`
  - `threads.ts`: `interface ThreadComment { author: string; body: string; createdAt: string }`; `interface ReviewThread { path: string; line: number | null; side: HitSide; outdated: boolean; comments: readonly ThreadComment[] }`; `placeThreads(hunks: readonly Hunk[], threads: readonly ReviewThread[]): { byHunk: readonly (readonly ReviewThread[])[]; other: readonly ReviewThread[] }` with `byHunk[i]` for `hunks[i]`
  - `gh.ts`: `loadThreads(run: Runner, ref: PrRef): Promise<ReviewThread[]>`, from `repos/{o}/{r}/pulls/{n}/comments?per_page=100&page=N`, all pages
  - `fixtures-runner.ts`: `interface FixturePr extends PrInfo { comments: readonly object[]; reportedFiles?: number }`; `servePrs(prs: readonly FixturePr[]): Runner`; `fixturesRunner(dir: string): Promise<Runner>`

`loadThreads` groups comments by path, side and line (`original_line` and `outdated: true` when `line` is `null`), oldest first. `side` is `LEFT` to `old`, `RIGHT` to `new`; `subject_type: "file"` gives side `file` and line `null`. A deleted account (`user: null`) is `ghost`. An outdated thread, a file thread and a line outside every hunk go to `other`, so no thread vanishes.

`fixturesRunner(dir)` reads `dir/prs/*.json` and, for the same file name, `dir/threads/*.json`. It answers the four GET paths that `gh.ts` uses, in GitHub's shape, honors `is:open`, `per_page` and `page`, and presents every PR as open, because the queue shows open PRs only. Any other path gives exit code 1 and `gh: Not Found (HTTP 404)`. It starts no process.

- [ ] **Step 1:** Write `fixtures/threads/stack-bottom-auth.json` by hand, in GitHub's shape, with invented logins: two comments on `packages/better-auth/src/plugins/jwt/sign.ts` `RIGHT` 127 (the second with `in_reply_to_id`), one on the same file `LEFT` 126, one on `multi-alg.test.ts` `RIGHT` 451 with body `<script>alert(1)</script> Is this row covered?`, one outdated on `adapter.ts` (`line: null`, `original_line: 40`), one with `subject_type: "file"` on `schema.ts` and `user: null`. Say in `fixtures/README.md` that they are invented.
- [ ] **Step 2:** Write failing tests:
  - `hunkTexts(file).join("\n")` equals the patch for every fixture file with a patch, and the length equals `parseFile(file).length`; `patch: null` gives `[]`;
  - `placeThreads`: a `new` thread at a line in the new range, an `old` thread in the old range, and each of the three `other` cases;
  - `loadThreads` through `fixturesRunner` gives 5 threads; the first `sign.ts` thread has 2 comments; one author is `ghost`; 101 comments are read with 2 calls; every call passes the guard of `ghRunner` (extend the "call shapes" test);
  - `fixturesRunner`: `listMyPrs(run, 100, "open")` gives 6 refs; `loadPr` gives each fixture back with `state: "open"`, `mergedAt: null`; an unknown PR is `GhError` kind `other`.
- [ ] **Step 3:** Run `pnpm test diff threads gh fixtures-runner`. Expected: FAIL.
- [ ] **Step 4:** Implement. Replace `fakeGh` in `tune.test.ts` with `servePrs`; its assertions stay the same.
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat: review threads by hunk and a runner that serves the fixtures`.

### Task 6: Settings, record files, the record page and `today`

**Files:** Create `packages/core/src/labels.ts`, `text.ts`, `record-page.ts`, `record-page.test.ts`, `packages/cli/src/clock.ts`, `settings.ts`, `record-store.ts`, `today.ts` and a test file for each cli module. Modify `packages/core/src/index.ts`.

**Interfaces:**
- Consumes: `RecordEvent`, `partStatus`, `refKey`, `UserError`.
- Produces:
  - `labels.ts`: `END_STATE_LABELS: Readonly<Record<EndState, string>>` (the words in Global Constraints); `WAYS_OUT = ["later", "ask another person", "end it as \"shipped, not read closely\""] as const`
  - `text.ts`: `plainLine(text: string): string`: each control character (C0, DEL, C1) and bidirectional control character becomes U+FFFD
  - `record-page.ts`: `renderRecordPage(events: readonly RecordEvent[]): string`
  - `clock.ts`: `localIso(at: Date): string`: local time with offset, for example `2026-12-22T23:30:00-08:00`
  - `settings.ts`: `interface Settings { dailyMinutes: number; recordDirs: Readonly<Record<string, string>> }`; `readSettings(configDir: string): Promise<Settings>`; `recordDirFor(settings: Settings, ref: PrRef): string | null`; `noRecordLocation(configDir: string, ref: PrRef): UserError`
  - `record-store.ts`: `interface RecordFile { path: string; unit: string; events: readonly RecordEvent[] }`; `readRecords(dir: string): Promise<RecordFile[]>`; `findRecords(records: readonly RecordFile[], refs: readonly PrRef[]): RecordFile[]`; `recordPath(dir: string, unit: string): string`; `appendEvents(path: string, events: readonly RecordEvent[]): Promise<void>`; `writeRecordPage(path: string, page: string): Promise<void>`
  - `today.ts`: `runToday(opts: { configDir: string; now: Date }): Promise<string>`

Values: `<config>/settings.json` is a strict object; both fields are optional; `dailyMinutes` is an integer from 1 to 1440, default 60; keys of `recordDirs` are `owner/repo` and compare without case; a value is an absolute path or starts with `~/`. A record file is `<owner>__<repo>__<number>.jsonl` from the unit id at its first event, and keeps that name and `unit` value for good. The Markdown page has the same name with `.md`.

- [ ] **Step 1:** Write failing tests for core:
  - `renderRecordPage` on opened, shown, explained, gap, skipped and closed events contains the unit id, `explained on 2026-12-22 at commit aaa111`, the end state words, the override reason, and one line per part with path and line range; a part that was skipped and then explained shows both;
  - the page says "gap" for a gap and "shown, no mark" for a part that was only shown, and never "explained" for either;
  - a path with backticks, `<b>` and a newline stays inside one code span on one line; an override reason `<img src=x> [a](b)` appears with its Markdown and HTML characters escaped by a backslash.
- [ ] **Step 2:** Write failing tests for cli, each with a temporary folder:
  - `localIso(d)` starts with the local date and `Date.parse(localIso(d)) === d.getTime()` for `new Date(2026, 11, 22, 23, 30)`; `RecordEvent` accepts it as `at`;
  - `readSettings`: no file gives `{ dailyMinutes: 60, recordDirs: {} }`; `dailyMinutes: 0`, an unknown key, a relative folder and text that is not JSON each throw a one-line `UserError` that names the field or "not JSON";
  - `recordDirFor` finds `Octo/Widgets` for `octo/widgets`, expands `~/`, and gives `null` for any other repository; `noRecordLocation` names the repository, the settings file path and the key `recordDirs`;
  - `appendEvents` creates the folder, writes one JSON line per event, keeps the earlier bytes of the file unchanged, and starts a new line when the file does not end with one;
  - "names the broken line" (Review Focus 3): a file with line 2 cut in half makes `readRecords` throw a `UserError` with the file path and `line 2`, and the file is byte-equal afterwards;
  - `readRecords` on a folder that does not exist gives `[]`, and ignores files that do not end in `.jsonl`;
  - `findRecords`: a record of `octo/widgets#7` whose `prs` are `[7, 8]` is found for `[8]` alone; the record named by the unit's bottom PR comes first when two match; a record of `octo/other#8` in the same folder is not found;
  - `runToday` prints exactly `{"date":"2026-12-22","unitsClosed":{"can_explain":1,"open_gaps":0,"need_person":0,"not_read_closely":1},"promptCompleted":false,"studyCompleted":false}` for two units closed that day and one closed the day before; a unit closed twice that day counts once, by its last close; two repositories with one folder are read once; no settings file gives zeros.
- [ ] **Step 3:** Run `pnpm test record-page clock settings record-store today`. Expected: FAIL.
- [ ] **Step 4:** Implement. `today` reads only the record files. The date of an event is the first 10 characters of `at`.
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat: settings, record files, record page and today`.

### Task 7: The queue

**Files:** Create `packages/core/src/day.ts`, `day.test.ts`, `views.ts`, `packages/cli/src/workbench.ts`, `workbench.test.ts`, `queue.ts`, `queue.test.ts`, `args.ts`, `args.test.ts`. Modify `packages/core/src/index.ts`, `packages/cli/src/main.ts`.

**Interfaces:**
- Consumes: `listMyPrs`, `loadPrs`, `triageUnits`, `readSettings`, `recordDirFor`, `readRecords`, `findRecords`, `eventsForPrs`, `deriveState`, `unitTimeBand`, `fixturesRunner`, `runToday`.
- Produces:
  - `day.ts`: `interface DayCandidate { id: string; depth: Depth; timeBand: TimeBand; createdAt: string }`; `planDay<T extends DayCandidate>(candidates: readonly T[], dailyMinutes: number): (T & { fits: boolean })[]`
  - `views.ts`: `interface PrSummary { ref: PrRef; title: string }`; `interface QueueItem extends DayCandidate { prs: readonly PrSummary[]; fits: boolean }`; `interface QueueView { dailyMinutes: number; items: readonly QueueItem[]; closedUnits: number; unread: number; searchIncomplete: boolean }`
  - `workbench.ts`: `interface WorkbenchOptions { run: Runner; configDir: string; now: () => Date }`; `createWorkbench(opts: WorkbenchOptions): Workbench`; `interface Workbench { queue(): Promise<QueueView> }`
  - `queue.ts`: `renderQueue(view: QueueView): string`
  - `args.ts`: `type Command = { name: "tune"; limit: number; rules?: string; configDir: string } | { name: "queue"; fixtures?: string; configDir: string } | { name: "open"; ref: PrRef | null; fixtures?: string; configDir: string } | { name: "today"; configDir: string }`; `parseCommand(argv: readonly string[], home: string): Command | null`; `parseRef(text: string): PrRef | null`; `USAGE: string`

Rules: order is depth from Critical down, then oldest `createdAt`, then id. A unit fits when the high end of its band is at most the minutes left; it then uses that many. A unit that does not fit uses none, and the next one is still tried. Depth is the last override, else the triage depth. A unit with an end state (from `deriveState` on `eventsForPrs`) is not listed and counts in `closedUnits`. When several records match a unit, their events are read together in time order.

- [ ] **Step 1:** Write failing tests:
  - `planDay` with 60 minutes: Critical 20 to 45, Critical 20 to 45, Standard 5 to 10, Skim 1 to 3 gives `fits` `[true, false, true, true]`; Critical comes first whatever the input order; the older of two equal depths comes first;
  - `queue()` on `fixturesRunner("fixtures")` with no settings: 5 items, ids in the order `honojs/hono#5670`, `better-auth/better-auth#13094`, `triggerdotdev/trigger.dev#4588`, `cli/cli#14116`, `honojs/hono#5527`; bands 29 to 58, 40 to 90, 5 to 10, 1 to 3, 1 to 3; only the first fits; with `dailyMinutes: 180` all fit;
  - a record with `depth_overridden` to `Skim` moves the unit; a record closed as each of the four end states, with all current parts and PRs, takes the unit out and `closedUnits` is 1; a record found through the top PR of the stack does the same;
  - "lists a unit again when a PR joined after the close" (Review Focus 2): a close of `open_gaps` with `prs: [13094]` leaves the stack in the list;
  - `unread` and `searchIncomplete` pass through; a PR that answers 404 leaves the other units listed;
  - `renderQueue`: one line per unit with depth, `29 to 58 min`, `fits` or `does not fit`, id and, for a stack, `stack of 2`; a unit that does not fit is followed by the three `WAYS_OUT`; `Could not read: 1` when `unread` is 1 and not when 0; `Search incomplete: GitHub returned only part of the list` (the text of `tune`) when `searchIncomplete` is true, also when the list is empty, and not when false; an empty queue prints `No open units.`;
  - "prints a title as plain characters" (Review Focus 4): title `a\u001b[2Jb\nc` prints with neither `\u001b` nor an extra line;
  - `parseCommand`: `queue`, `open`, `open octo/widgets#7`, `today` and `tune --limit 5` parse; `open octo/widgets`, `open a/b#0`, `today --fixtures x`, `tune --fixtures x` and no arguments give `null`; `configDir` is `<home>/.config/prg` unless `--config-dir` is given; `USAGE` names the four commands and neither `--fixtures` nor `--config-dir`.
- [ ] **Step 2:** Run `pnpm test day workbench queue args`. Expected: FAIL.
- [ ] **Step 3:** Implement. `main.ts` runs `queue`, `today` and `tune`; `open` prints `prg open is not built yet` with exit code 2 until Task 9. Every command turns an error into `describeFailure` text on stderr and exit code 2, and rethrows when that is `null`. `--fixtures <dir>` picks `fixturesRunner(dir)` in place of `ghRunner`.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck && pnpm prg queue --fixtures fixtures --config-dir "$(mktemp -d)"`. Expected: PASS, then 5 units.
- [ ] **Step 5:** Commit: `feat(cli): queue with a daily budget`.

### Task 8: One unit: view and actions

**Files:** Create `packages/core/src/actions.ts`, `packages/cli/src/unit.test.ts`. Modify `packages/core/src/views.ts`, `index.ts`, `packages/cli/src/gh.ts`, `gh.test.ts`, `workbench.ts`. Split `workbench.ts` into `workbench.ts` and `unit-view.ts` (builds `UnitView` from a `TriagedUnit`, threads and events, no I/O).

**Interfaces:**
- Consumes: `hitDepth`, `defaultStops`, `planCheck`, `hunkTexts`, `placeThreads`, `loadThreads`, `partStatus`, `checkClose`, `renderRecordPage`, `appendEvents`, `writeRecordPage`, `localIso`, `changedLogicLines`.
- Produces:
  - `actions.ts`: `UnitAction`, a zod union on `action` with its type: `{ action: "opened" }`, `{ action: "shown", pr: number, stopId: string }`, `{ action: "mark", part: PartKey, mark: "explained" | "gap" | "skip" | "not_applicable" }`, `{ action: "override", depth: Depth, reason: string }` (same reason rule as `depth_overridden`), `{ action: "close", endState: EndState }`
  - `views.ts`:
    - `interface HunkView { part: PartKey; oldRange: LineRange; newRange: LineRange; text: string; status: PartStatus; threads: readonly ReviewThread[] }`
    - `interface StopView { id: string; title: string; hunks: readonly HunkView[] }`
    - `interface LayerView { ref: PrRef; title: string; commit: string; depth: Depth; timeBand: TimeBand; hits: readonly AreaHit[]; logicLines: number; sizeDecides: boolean; notChecked: readonly string[]; stops: readonly StopView[]; otherThreads: readonly ReviewThread[] }`
    - `interface UnitView { id: string; depth: Depth; ruleDepth: Depth; override: { depth: Depth; reason: string } | null; timeBand: TimeBand; layers: readonly LayerView[]; openHunks: number; endState: EndState | null }`
  - `gh.ts`: `loadHeadSha(run: Runner, ref: PrRef): Promise<string>`, one read of `repos/{o}/{r}/pulls/{n}`
  - `Workbench` also has `unit(ref: PrRef): Promise<UnitView>`, `act(ref: PrRef, action: UnitAction): Promise<UnitView>`, `recordPage(ref: PrRef): Promise<string>`

Behavior:
- `unit(ref)` looks in all grouped open units, before closed units are removed from the queue list, for the one that holds `ref` (any member). It reads that unit's PRs and threads again, and keeps the result in memory for `act`. Only a `ref` that is in none of the owner's open PRs is read alone. It writes nothing.
- `sizeDecides` is computed in `unit-view.ts` as `!triage.hits.some((hit) => hitDepth(hit, pack.areaDepths) === triage.depth)`, with the `pack` of the `TriagedLayer`. The page does not work it out.
- With no record location, `unit`, `act` and `recordPage` throw `noRecordLocation` before they read the PR.
- The client sends keys only. `act` takes commit, range and path from the unit in memory. `commit` is the head SHA of the part's PR, and of the top layer for `opened`, `override` and `close`. `range` is the new range of the hunk.
- Before `mark` and `close`, `act` reads the head SHA of the PRs concerned with `loadHeadSha` (the part's PR for `mark`, every layer for `close`). If one differs from memory, it loads the unit again and checks against the new parts. So an unchanged hunk after a rebase is accepted, at the new commit.
- `opened` writes nothing when the record already has `unit_opened` for this commit and these PRs. `shown` writes `stop_shown` for each hunk of the stop that has none at this commit.
- `mark`: `explained` and `gap` write `self_marked`, `skip` writes `skipped`, `not_applicable` writes `not_applicable`. A part that is not in the unit after that check throws `UserError` `This part changed on GitHub. Reload the page.`
- `close` runs `checkClose` first. A refusal is a `UserError` that names each open part as `path:line`. A close writes `parts` (all current parts) and `prs`, then the Markdown page.
- Events go to the first record of `findRecords`, else to `recordPath`. Calls to `act` run one after another.
- When threads cannot be read (`GhError` kind `other`), the unit still opens and the layer's `notChecked` gets `review threads: could not be read from GitHub`.

- [ ] **Step 1:** Write failing tests on `fixturesRunner("fixtures")`, a temporary config folder and a record folder for `better-auth/better-auth` and `honojs/hono`:
  - `unit(#13095)` and `unit(#13094)` both give id `better-auth/better-auth#13094`, layers 13094 then 13095, depth `Critical`, `openHunks` 21; layer 1 has stops `auth` (1 hunk) and `not-placed` (16);
  - the hunk parts of each layer pass `planCheck` against `parseFile` for every fixture;
  - the thread on line 451 is on the hunk that starts at 430; `otherThreads` of layer 1 has the outdated and the file thread;
  - `unit` alone creates no file; `opened` twice writes one line; `shown` twice on one stop writes that stop's hunks once;
  - each mark gives the matching `status` and the matching event in the file;
  - `close can_explain` with one hunk left rejects, names that hunk's `path:line`, and writes nothing; each other end state closes; after every hunk is marked explained or not applicable, `can_explain` closes and `endState` is `can_explain`;
  - `override` changes `depth`, keeps `ruleDepth`, and `queue()` shows the new depth;
  - "refuses a part that is gone" (Review Focus 1): the runner starts to answer with a new head SHA and a changed patch, the old key rejects with `Reload the page` and the file is unchanged;
  - "accepts an unchanged hunk after a rebase": the runner starts to answer with a new head SHA and the same patches, the mark is accepted and its event has the new SHA as `commit`;
  - "checks a close against the new push": every hunk is explained, then the runner answers with a new head SHA and a changed patch in the top layer; `close can_explain` rejects, names the changed hunk's `path:line`, and writes nothing;
  - `sizeDecides` of `honojs/hono#5670` is `false` with the default pack; with a private rule file that sets `ci` to `Standard` the depth is `Standard` and `sizeDecides` is still `false`; with `ci` set to `Skim` the depth is `Standard` and `sizeDecides` is `true`; it is `true` for `honojs/hono#5527`, which has no hit;
  - "reads a closed stack as a stack": after `close`, `unit(#13095)` still gives id `better-auth/better-auth#13094`, two layers and the chosen `endState`;
  - "opens a unit with no hunk" (Review Focus 5): a PR with one binary file and one pure rename (served by `servePrs`) gives no stop, 2 `notChecked` lines, and closes as `not_read_closely`;
  - a repository with no record location rejects with a message that has `recordDirs`, and no `pulls` path was read for it;
  - `loadHeadSha` gives the head SHA with one read, and its call passes the guard of `ghRunner` (extend the "call shapes" test);
  - with the bottom PR no longer served, `unit(#13095)` continues the same record file and its earlier marks;
  - two `act` calls started together both end up in the file as whole lines;
  - "holds no diff text": after a full unit is marked and closed, neither the `.jsonl` nor the `.md` contains any added or removed line of the unit (trimmed, 12 characters or more), a PR title or a thread body;
  - the files match neither `/\bapprov\w*|\bLGTM\b/i` nor `/\d\s*%/`.
- [ ] **Step 2:** Run `pnpm test unit workbench gh`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(cli): unit view, marks, override and close`.

### Task 9: The local server and `prg open`

**Files:** Create `packages/cli/src/static-files.ts`, `server.ts`, `server.test.ts`, `open.ts`, `open.test.ts`. Modify `main.ts`.

**Interfaces:**
- Consumes: `Workbench`, `UnitAction`, `parseRef`, `describeFailure`.
- Produces:
  - `static-files.ts`: `type StaticFiles = ReadonlyMap<string, { body: Buffer; type: string }>`; `readStaticFiles(dir: string): Promise<StaticFiles>` (regular files only, keys such as `/assets/a.js`, and `/` for `index.html`)
  - `server.ts`: `TOKEN_HEADER = "x-prg-token"`; `interface RunningServer { origin: string; token: string; close(): Promise<void> }`; `startServer(workbench: Workbench, files: StaticFiles): Promise<RunningServer>`
  - `open.ts`: `pageUrl(server: RunningServer, ref: PrRef | null): string`; `openServer(opts: { workbench: Workbench; webDir: string; configDir: string; ref: PrRef | null }): Promise<{ url: string; server: RunningServer }>`

| Request | Answer |
|---|---|
| `GET /`, `GET /assets/...` | a file from the map, no token |
| `GET /api/queue` | `QueueView` |
| `GET /api/unit?ref=owner/repo%23n` | `UnitView` |
| `GET /api/record-page?ref=...` | the Markdown as `text/plain; charset=utf-8` |
| `POST /api/unit/actions`, body `{ ref: string, action: UnitAction }` | `UnitView` |

Checks, in this order: `Host` is exactly `127.0.0.1:<port>`, else 403. `Origin`, when sent, is exactly the server's origin, else 403. For `/api/`: token (compared with `timingSafeEqual`), else 401; route, else 404; method, else 405; `content-type: application/json`, else 415; body up to 64 KiB, else 413; JSON and zod, else 400. A `UserError` is 409, a `GhError` 502, any other error 500 with the text `Unexpected error` and the detail on stderr only. An error body is `{ "error": string }`.

Every answer has `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. No CORS header is ever sent.

- [ ] **Step 1:** Write failing tests that send real HTTP with `node:http` to a server on the fixtures runner, with a temporary web folder that has `index.html`, `assets/a.js` and a symlink to a file outside:
  - the server address is `127.0.0.1` and the port is not 0; two starts give two tokens of at least 32 random bytes;
  - no token, a wrong token and a token of another length give 401 on each API route, and the workbench is not called;
  - `Host: localhost:<port>`, `Host: evil.test` and `Host: 127.0.0.1:<other port>` give 403 on a page file and on an API route, also with the right token;
  - `Origin: http://evil.test` and `Origin: null` with the right token give 403;
  - `GET /api/unit/actions` gives 405 and writes nothing; a POST as `text/plain` gives 415; a body over 64 KiB gives 413; `{}`, an unknown action and a reason with a newline give 400;
  - the raw paths `/../package.json`, `/%2e%2e/package.json`, `/assets/..%2f..%2fpackage.json`, `//etc/passwd` and the symlink give 404;
  - every answer above has the security headers and no `Access-Control-Allow-Origin`;
  - queue, unit, a mark and a refused close (409 with the open part) work with the token;
  - a workbench that throws `new Error("secret detail")` gives 500 with no `secret detail` in the body;
  - "holds no verdict": every response body for the queue, each fixture unit, a record page and a refused close matches neither `/\bapprov\w*|\bLGTM\b/i` nor `/\d\s*%/`;
  - `pageUrl` is `http://127.0.0.1:<port>/#token=<token>`, plus `&unit=octo%2Fwidgets%237` with a ref: the token is only in the fragment;
  - `openServer` throws a `UserError` with `pnpm build` when the web folder has no `index.html`, and `noRecordLocation` for a ref whose repository has none, before a port is opened.
- [ ] **Step 2:** Run `pnpm test server open`. Expected: FAIL.
- [ ] **Step 3:** Implement. Files are read once at the start and served by exact key, so a path cannot leave the folder. `main.ts` prints the URL alone on stdout and `Press Ctrl-C to stop.` on stderr. The web folder is `new URL("../../web/dist/", import.meta.url)`.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(cli): local server and open`.

### Task 10: Web package and queue screen

**Files:** Create `packages/web/package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/app.tsx`, `src/location.ts`, `src/api.ts`, `src/queue-screen.tsx`, `src/style.css`, `src/test-setup.ts`, `src/views.fixtures.ts`, `src/location.test.ts`, `src/api.test.ts`, `src/queue-screen.test.tsx`. Modify root `package.json`, `tsconfig.json`, `vitest.config.ts`, `packages/core/package.json`, `pnpm-lock.yaml`.

**Interfaces:**
- Consumes: `QueueView`, `UnitView`, `UnitAction` (types) and `END_STATE_LABELS`, `WAYS_OUT`, `DEPTHS`, `END_STATES` (values) from `@prg/core`.
- Produces:
  - `location.ts`: `readHash(hash: string): { token: string | null; unit: string | null }`; `unitHash(id: string): string`; `takeToken(win: Window): string | null` (reads the token from the fragment, keeps it in `sessionStorage`, removes it from the address bar)
  - `api.ts`: `interface Api { queue(): Promise<QueueView>; unit(id: string): Promise<UnitView>; act(id: string, action: UnitAction): Promise<UnitView>; recordPage(id: string): Promise<string> }`; `createApi(token: string, fetcher?: typeof fetch): Api`; `class ApiError extends Error`
  - `<App api={Api} />`, `<QueueScreen view={QueueView} />`, `views.fixtures.ts` with `queueView` and `unitView`

Setup values:
- `@prg/web`: `react`, `react-dom`, `@prg/core` as dependencies; `vite`, `jsdom`, `@testing-library/react`, `@testing-library/dom`, `@testing-library/user-event`, `@types/react`, `@types/react-dom` as dev dependencies. No other package.
- `tsconfig.json` extends the base with `composite: false`, `incremental: true`, `noEmit: true`, `module: "esnext"`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`, `lib: ["es2023", "dom", "dom.iterable"]`, `types: ["vite/client"]`, and a reference to `../core`. Vite reads the JSX setting from it, so no React plugin is needed.
- `vite.config.ts`: alias `@prg/core` to `../core/src/index.ts` (the page is built before `tsc -b`), `build.modulePreload.polyfill: false`, `build.assetsInlineLimit: 0`. `packages/core/package.json` gets `"sideEffects": false`.
- Root scripts: `"build": "pnpm -s --filter @prg/web build && tsc -b"`, `"prg": "pnpm -s build && node packages/cli/dist/main.js"`, `"test": "vitest run --project node --project web"`. The web build runs with `--logLevel warn`.
- `vitest.config.ts`: projects `node` (`packages/{core,cli}/src/**/*.test.ts`) and `web` (`packages/web/src/**/*.test.{ts,tsx}`, environment `jsdom`, setup file `test-setup.ts` that calls `cleanup` after each test).

- [ ] **Step 1:** Create the package and the config. Run `pnpm install && pnpm test && pnpm typecheck`. Expected: all earlier tests pass in project `node`.
- [ ] **Step 2:** Write failing tests:
  - `readHash("#token=abc&unit=octo%2Fwidgets%237")` gives both values; `takeToken` leaves no token in `location.hash` and gives it again after a reload with the same `sessionStorage`;
  - `createApi` sends the token in `x-prg-token` on each call and never in the URL; `act` is a POST with JSON; an answer 409 `{ error: "x" }` throws `ApiError` with message `x`;
  - `QueueScreen` shows a heading `Queue`, `60 minutes`, one link per unit with its id, title, depth and band; a unit that does not fit shows the three `WAYS_OUT`; `Could not read: 1` when `unread` is 1; a note when `searchIncomplete`; "No open units." when empty;
  - a title `<img src=x onerror=alert(1)>` is found as text and the document has no `img`;
  - `App` with no token shows "Start the page with prg open"; with an `Api` that rejects it shows the message in an element with role `alert`.
- [ ] **Step 3:** Run `pnpm exec vitest run --project web`. Expected: FAIL.
- [ ] **Step 4:** Implement. `App` follows `hashchange`. The only cast from JSON to a view type is in `api.ts`. Layout: one column, system font, `color-scheme: light dark` with colors under `prefers-color-scheme`, visible focus outline, no inline style and no inline script.
- [ ] **Step 5:** Run `pnpm test && pnpm build`. Expected: PASS, and `packages/web/dist/index.html` has no inline script.
- [ ] **Step 6:** Commit: `feat(web): page package and queue screen`.

### Task 11: Unit screen

**Files:** Create `packages/web/src/unit-screen.tsx`, `layer-section.tsx`, `stop-section.tsx`, `diff-text.tsx`, `thread-list.tsx`, `override-form.tsx`, `close-form.tsx`, `unit-screen.test.tsx`. Modify `app.tsx`, `style.css`, `views.fixtures.ts`.

**Interfaces:**
- Consumes: `Api`, `UnitView` and its parts, `UnitAction`.
- Produces: `<UnitScreen id={string} api={Api} />`.

Content, top to bottom: link back to the queue; unit id; depth and band; when overridden, "Rules say <ruleDepth>" and the reason; for each layer, bottom first: title, PR number, short commit, the reasons, the "Not checked" list, the stops, "Threads outside the shown hunks"; then the override form, the close form, and a button "Show the record page".

A reason line is `<area>, <match label>: <reason> (<path>, new line 12)`, or `old line`, or `whole file`. The line `Size: <logicLines> changed lines outside tests and generated files` is shown too when `layer.sizeDecides` is true.

Each stop is a section with a button that opens it (`aria-expanded`). The first stop of the unit is open at load, the others are closed. A stop sends `shown` when it opens. Each hunk has its path, the diff text, its status, its threads, and the four buttons "I read and can explain this", "I have a gap here", "skip", "not applicable"; the button of the current status has `aria-pressed="true"`. Added and removed lines keep their `+` and `-`, so color is not the only sign.

- [ ] **Step 1:** Write failing tests with a fake `Api` that records calls:
  - at load it calls `unit`, then `act` with `opened`, then `shown` for the first stop only; opening the second stop sends its `shown`;
  - a two-layer view shows the bottom PR first; `not-placed` is the last stop of a layer;
  - each reason shows area, match label, reason, path and side with line; the size line shows when `sizeDecides` is true, also on a layer with hits, and not when it is false; the "Not checked" list shows each entry;
  - each of the four buttons sends `mark` with the hunk's `part` and its value, and the screen shows the returned view; buttons are disabled while a call runs;
  - a rejected action keeps the screen and shows the message in role `alert`;
  - the close form has exactly four radio buttons with the words of `END_STATE_LABELS`, none chosen at first; the submit sends `close`; the open hunk count and the number of files not checked are shown beside it;
  - the override form needs a depth and a reason of one line that is not blank, and sends `override`;
  - threads show author and body and there is no text field or button in them;
  - a diff line, a path, a title and a thread body with `<img src=x onerror=alert(1)>` are all found as text and the document has no `img`;
  - with `user-event`, Tab reaches the stop button, the four hunk buttons and both forms, and Enter or Space works on them;
  - no source file in `packages/web/src` contains `dangerouslySetInnerHTML` or `innerHTML` (read the files with `import.meta.glob`, tests excluded).
- [ ] **Step 2:** Run `pnpm exec vitest run --project web`. Expected: FAIL.
- [ ] **Step 3:** Implement. The diff is one `<pre>` with one element per line and scrolls inside its own box.
- [ ] **Step 4:** Run `pnpm test && pnpm build`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(web): unit screen`.

### Task 12: End-to-end check of the built tool

**Files:** Create `packages/cli/src/served.e2e.ts`. Modify root `package.json`, `vitest.config.ts`.

**Interfaces:**
- Consumes: the built `packages/cli/dist/main.js` and `packages/web/dist`, only through the process, stdout, HTTP and the record folder.
- Produces: script `"e2e": "pnpm -s build && vitest run --project e2e"`; Vitest project `e2e` with `packages/cli/src/**/*.e2e.ts`, which `pnpm test` does not run.

The test starts `node packages/cli/dist/main.js open better-auth/better-auth#13095 --fixtures fixtures --config-dir <temporary folder>`. The settings there give a temporary record folder for `better-auth/better-auth`. `PATH` starts with a folder that has a fake `gh` that writes a marker file and exits 1. The test stops only the process it started.

- [ ] **Step 1:** Write the test:
  - stdout is one URL on `http://127.0.0.1:`; `GET /` gives the built `index.html`, and each script and style file it names answers 200 with its content type and the content security policy;
  - `GET /api/queue` without the token gives 401; with it, 5 items;
  - `GET /api/unit` gives 2 layers, 21 hunks and the thread on line 451;
  - `opened`, `shown` for each stop, then `close can_explain` gives 409; after every hunk is marked `explained` it gives 200 and `endState: "can_explain"`;
  - the record folder has exactly `better-auth__better-auth__13094.jsonl` and `.md`; neither holds an added or removed line of the fixtures (trimmed, 12 characters or more), a verdict word or a percent number;
  - `GET /api/queue` now has 4 items and `closedUnits: 1`;
  - a second process, `today` with the same `--config-dir`, prints one JSON line with `can_explain: 1` and both `promptCompleted` and `studyCompleted` `false`;
  - `queue --fixtures fixtures` with the same `--config-dir`, in a third process, prints 4 units;
  - the marker file of the fake `gh` does not exist.
- [ ] **Step 2:** Run `pnpm e2e`. Expected: PASS. A failure here is a bug in an earlier task: fix it there, with a unit test that fails first.
- [ ] **Step 3:** Run `pnpm test && pnpm typecheck && pnpm prg today --config-dir "$(mktemp -d)"`. Expected: PASS, then one JSON line with zeros.
- [ ] **Step 4:** Commit: `test: end-to-end check of the built tool on fixtures`.

## After this plan

The owner sets `recordDirs` in `~/.config/prg/settings.json`, runs `prg open` on real PRs, and uses the tool for the first gate measures. The plan for build step 3 (cards in review) is written after that use.
