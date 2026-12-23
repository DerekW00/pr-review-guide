# Study Mode and Public Cases Implementation Plan

> **For agentic workers:** implement this plan task by task, test first. Steps use checkbox (`- [ ]`) syntax for tracking. Do not start other agents.

**Goal:** `prg study` opens a third page screen where the owner works through a fixed list of up to 5 items in about 10 minutes: due card meetings on their own closed changes, then one new card or one public case. A finished session makes `prg today` report `studyCompleted: true`.

**Architecture:** `packages/core` gets four pure pieces: study events and the case format, `selectStudy`, the state of a session computed from events, and the study form of the existing `CardSituation`, so `offerEvents`, `stepEvents`, `cardsView` and `foldCards` do the meeting work unchanged. `packages/cli` gets a study desk beside the workbench. `packages/web` gets a study screen that reuses `CardPanel` and `DiffText`.

**Specs:** `docs/superpowers/specs/2026-12-22-guided-pr-review-design.md`; `docs/superpowers/specs/2026-12-22-card-design.md` ("the card design") binds the meetings.

## Global constraints

- Work only in this worktree. `core` imports nothing from Node and does no I/O. `cli` owns all disk writes and all GitHub reads, through `packages/cli/src/gh.ts`, GET only. `web` talks only to the local server. zod only at the edges.
- Never run the tool, `gh` or a network call against a real repository. Tests use fakes and `fixtures/`. No model call.
- No verdict word about a PR, no risk percentage, no score, no streak, no word "learned".
- No event holds code. Text of a hunk goes to the page and is never written to disk. The owner's words go to the record and back to the page that shows them: not into a URL, browser storage or a log.
- Text from a repository, a card or a case is shown as text (`showBidi`), never as raw HTML.
- No code comments. Commit messages carry no `Co-Authored-By` and no "Generated with" line. Do not touch `reports/`, `research_notes/` or `cards/`.
- Existing tests keep their assertions. No existing test needs a change in this plan; if one does, stop and say why in the commit body.
- `pnpm test` and `pnpm typecheck` pass before each commit; `pnpm e2e` passes in Task 8. Local commits only.
- Another agent edits `args.ts`, `settings.ts`, `workbench.ts`, `views.ts`, `unit-screen.tsx`, `card-steps.ts`, `unit-cards.ts` and `gh.ts` at the same time. New code and new tests go in new files. `workbench.ts`, `views.ts` and `unit-screen.tsx` are not edited at all.

## Facts checked before planning

- `matchCards` on a `ChangedFile` whose `patch` is one hunk's text gives the same card, rule, label, line and content hash as on the whole file (run on both `fixtures/meetings` PRs). So a study item needs no stored line text.
- A skip in unit 22 and a complete answer in the same unit a day later gives stage 2 in `foldCards`. A unit with an unanswered offer can be asked again.
- `promptsOn` counts every `prompt_offered`. A study offer would use the daily cap unless it is told apart. Task 1 does that.
- `chosenCard` and `askedIn` read the unit's own events. A study offer would become that unit's review card. Task 1 prevents it.
- The guard of `ghRunner` already accepts the `pulls/<n>` and `compare/<sha>...<sha>` reads a case needs.
- `readRecords` reads every `.jsonl` file in a record folder. A study log with that ending would break the tool for an owner whose record folder is the config folder, so the log is `study.ndjson`.
- On this branch 1038 tests pass before any change.

## Review focus: inputs most likely to break it

1. A study answer today with `promptCap: 1`, then a review of another unit with a due card: the review must still ask, and must not show the study answer as its own. Tasks 1, 6.
2. A due card whose only other closed unit had the full card opened, or is the unit of the last meeting: a meeting there can never count, so it must wait with a stated reason, not be offered. Task 3.
3. A closed unit whose matched hunk was replaced before the close: it did not ship and must not be used. Task 3.
4. The meeting was done in review, or the commit disappeared, between the start of the session and the item. Task 4, 6.
5. The page is reloaded, opened in two tabs, or double-clicked in the middle of an item. Task 6.
6. A case that cannot be read, a case whose PR moved on, a repository that turned private, and a cited line that no hunk holds. Tasks 5, 6.
7. A response that shows a case's decision, limits or points before the owner wrote or skipped. Tasks 4, 8.
8. Sessions with every item skipped, ended early, or running over midnight: what `today` says. Tasks 4, 5.

---

## File map

```
packages/core/src/record.ts            change: optional session on card events, three helpers
packages/core/src/card-state.ts        change: promptsOn skips study offers
packages/core/src/record-page.ts       change: names a study event
packages/core/src/study-record.ts      StudyItem, StudyEvent (zod)
packages/core/src/public-case.ts       PublicCase (zod), parseCases, caseRef, caseUrl
packages/core/src/card-select.ts       change: export three helpers
packages/core/src/study-select.ts      selectStudy
packages/core/src/study-session.ts     session state from events
packages/core/src/study-actions.ts     StudyAction (zod)
packages/core/src/study-item.ts        own item -> CardSituation; case view
packages/core/src/study-views.ts       view types, fact texts
packages/core/src/card-steps.ts        change: export nextMeeting
packages/cli/src/json-lines.ts         read and append JSON lines, taken out of record-store.ts
packages/cli/src/study-log.ts          study.ndjson in the config folder
packages/cli/src/study-settings.ts     settings field and defaults
packages/cli/src/case-store.ts         cases file -> PublicCase[]
packages/cli/src/study-desk.ts         view and actions of study mode
packages/cli/src/gh.ts                 change: loadHunkAtLine
packages/cli/src/unit-cards.ts         change: review events only; CardDesk.earlier
packages/cli/src/fixtures-runner.ts, server.ts, open.ts, args.ts, main.ts, settings.ts, today.ts   change
packages/web/src/answer-forms.tsx      answer field and points, taken out of card-panel.tsx
packages/web/src/study-api.ts, study-page.tsx, study-item.tsx, study-case.tsx, study.fixtures.ts   new
packages/web/src/api.ts, app.tsx, location.ts, main.tsx, card-panel.tsx, style.css   change
cases/cases.json                       24 public cases, our notes under CC BY 4.0
fixtures/meetings/cases.json, fixtures/meetings/case-prs/*.json   two invented cases
```

### Task 1: Study events in the two records

**Files:** Modify `packages/core/src/record.ts`, `card-state.ts`, `record-page.ts`, core `index.ts`, `packages/cli/src/unit-cards.ts`. Create `packages/core/src/study-record.ts`, `study-record.test.ts`, `packages/cli/src/study-review.test.ts`.

**Uses:** `cardEvent`, `promptEvent`, `PartKey`, `ownerWords`, `isCardEvent`, `promptsOn(history, today)`, `chosenCard(history, own, gapDays)`.

**Produces, in `record.ts`:**
- `session: nameField.optional()` on every card event except `card_matched`. An event without it is a review event, so every old record loads as before.
- `partRange` (the `{ start, count }` object) is exported.
- `reviewEvents(events: readonly RecordEvent[]): RecordEvent[]` (no `session`); `sessionEvents(events: readonly RecordEvent[], session: string): RecordEvent[]`; `withSession(events: readonly RecordEvent[], session: string): RecordEvent[]` (stamps card events, leaves others). The first two keep event identity, because `chosenCard` searches by identity.

**Produces, in `study-record.ts`:**
- `StudyItem`, a strict union on `kind`:
  - `own`: `card`, `meeting` (1, 2 or 3), `rule`, `label` (`Confirmed` or `Likely`), `unit`, `commit`, `part: PartKey`, `range`, `why` (`due`, `shipped`, `new`), `reason` (non-empty);
  - `case`: `case`, `card`, `reason`.
- `type StudyOwnItem`, `type StudyCaseItem`; `SKIP_CAUSES = ["owner", "unread", "gone", "changed"] as const`, `type SkipCause`.
- `StudyEvent`, a strict union on `type`, all with `at` and `session`:

| type | extra fields |
|---|---|
| `study_started` | `items` (1 to 10 `StudyItem`) |
| `study_item_skipped` | `item` (index from 0), `cause` |
| `case_answered` | `item`, `case`, `card`, `commit`, `words` (`ownerWords`) |
| `case_skipped` | `item`, `case`, `card`, `commit` |
| `case_self_marked` | `item`, `case`, `card`, `commit`, `cardVersion`, `points` (point id to boolean) |
| `study_ended` | none |

**Behavior:** `promptsOn` ignores an event with `session`. `renderRecordPage` adds `, in a study session` after the commit of such an event. In `unit-cards.ts` add `const reviewed = reviewEvents(own)`; pass `reviewed` to `askedIn` and `chosenCard` and return it as `CardSituation.own`. `notApplicable` and `opened` keep reading `own`, so a study mark or opening still counts there.

- [ ] **Step 1:** Write failing tests in `study-record.test.ts`:
  - each card event of `record.fixtures.ts` parses with and without `session`, except `card_matched`, which refuses it; `session: ""` is refused; the literal lines of the "loads a record of step 2" test and one line per step 3 card event give the same line back through `JSON.stringify`;
  - each study event parses; refused: `study_started` with no item or 11 items, an own item with `label: "Possible"` or `meeting: 4`, `cause: "failed"`, `case_answered` with blank words, any event with a field `code`, `text` or `patch`;
  - `reviewEvents` and `sessionEvents` split a mixed list and return the same objects; `withSession` changes neither its input nor a `unit_closed`;
  - `promptsOn` gives 1 for one review offer and two study offers in other units on that day;
  - `foldCards` gives the same states for a history with and without `session` on its events;
  - `renderRecordPage` names the study session on an answer and not on a review answer.
- [ ] **Step 2:** Write failing tests in `study-review.test.ts` with the helpers of `unit-cards.test.ts` (copy what is needed): with `promptCap: 1`, a study offer and answer stamped `session: "2026-12-25-1"` in the record of unit 30, then unit 22 with the due card still has `asks: true`; the same study events in the record of unit 22 itself, without a self mark, leave its review card in state `open` with `points: null`; a study `card_not_applicable` in unit 22 removes the card there.
- [ ] **Step 3:** Run `pnpm test study`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(core): study events, apart from the daily prompt count`.

### Task 2: Public cases

**Files:** Create `packages/core/src/public-case.ts`, `public-case.test.ts`, `packages/cli/src/case-store.ts`, `case-store.test.ts`, `cases/cases.json`, `fixtures/meetings/cases.json`, `fixtures/meetings/case-prs/note-lookup.json`, `fixtures/meetings/case-prs/rate-fetch.json`. Modify core `index.ts`, `fixtures/README.md`.

**Uses:** `refuseHtml`, `CardTextError`, `readCards(dir)`, `isMissingFile`, `UserError`.

**Produces:**
- `PublicCase`, strict: `id` (`/^[a-z0-9][a-z0-9-]*$/`), `card`, `repo` (`owner/name`, neither part only dots), `pr`, `headSha` (40 hex), `path` (one line, relative), `line` (positive), `side` (`old` or `new`), `decision`, `look`, `limits` (text or `null`; the key is required, so each case states it), `license` (of the repository). Texts are one non-blank line without HTML.
- `parseCases(json: unknown): PublicCase[]`: the file is `{ license: "CC-BY-4.0", covers: string, cases: [...] }`, strict, with distinct ids. Throws `ZodError`.
- `caseRef(each: Pick<PublicCase, "repo" | "pr">): PrRef`; `caseUrl(each: Pick<PublicCase, "repo" | "pr">): string` (`https://github.com/<repo>/pull/<pr>`).
- `case-store.ts`: `CASES_FILE` (path of `cases/cases.json`, built as `CARDS_DIR` is); `readCases(path: string): Promise<PublicCase[]>`. A missing file gives `[]`. A broken one gives a `UserError` with the case id or index and the field.

**Content of `cases/cases.json`:** the source is `.superpowers/public-cases.json`, read only. `path`, `headSha` and `license` come from it, `side` is `new` everywhere, `covers` says "Our own notes in this file. The linked code stays under the license of its repository." Rewrite `decision` as one sentence, `look` as one or two, `limits` as one to three, in short plain sentences. The `check` field of the source corrects its `decision` and `why`: follow `check`. Quote no code, name no person or bot, and do not repeat a promise the source says did not hold.

| id | card | line | limits must say |
|---|---|---|---|
| `posthog-100627` | `migration-old-code-still-runs` | 12 | step 1 of 2, the column still exists; #100630 drops it |
| `posthog-100630` | same | 14 | step 2 of 2, after #100627; the order is written in the PR text and no code enforces it; dropped data does not come back |
| `posthog-23593` | `schema-lock-blocks-writes` | 33 | old rows are not checked until #25597; adding the check still takes a short exclusive lock |
| `trigger-dev-4588` | same | 1 | a failed concurrent build can leave an invalid index, and a second run then skips it |
| `trigger-dev-3075` | `race-check-then-write` | 453 | inside a caller's transaction a window may remain, and the discussion left this open; no test was added |
| `langfuse-16562` | same | 803 | not complete: an unclear queue error still deletes the row, old and new workers can still make duplicates during a deploy, a missing queue is skipped without an error |
| `prometheus-13562` | `retry-which-errors` | 1686 | the pause is kept in whole seconds, so a very short one may do little; rate-limit answers are retried only when a setting is on |
| `openai-python-3555` | same | 823 | a zero, negative or unreadable wait value still uses the normal backoff |
| `hatchet-5887` | `idempotency-repeat-is-safe` | 141 | the key can expire before a long run ends; a member of the tenant can take the key; more runs can now go in parallel |
| `dbos-1307` | same | 2061 | the database function that sends messages has the same problem and is not changed; a resend across the upgrade does not match the old id |
| `undici-6280` | `timeout-on-outbound-call` | 683 | covers interim answers only; sending the request body can still restart the timer, so it is not a limit on the whole call |
| `supabase-js-2732` | same | 113 | `null` |
| `vercel-ai-17010` | `compat-old-readers-and-writers` | 24 | does not help clients already shipped; an unknown kind of message still fails |
| `airflow-72327` | same | 174 | `null` |
| `playwright-44450` | `errors-swallowed-failure` | 158 | after the first error all later queued operations are skipped |
| `pnpm-15578` | same | 54 | `null` |
| `grpc-go-9019` | `rollout-how-to-stop` | 324 | one step of a series: the new limit is off by default, and the announced default change had not happened when this case was checked |
| `otel-collector-16434` | same | 47 | off by default, so invalid bytes still pass through; the repair itself came in an earlier PR |
| `plane-9008` | `authz-which-rows` | 335 | no test guards the lookup against a later change |
| `gitea-40274` | same | 19 | `null` |
| `t3code-39947` | `evals-evidence-for-prompt-change` | 612 | the comparison leaves out one combination, one case got worse, and a larger rerun was not done |
| `todoist-mcp-868` | same | 39 | the weaker model still did the wrong thing in every run, so the description alone does not prevent it |
| `tanstack-query-12131` | `test-what-would-fail` | 450 | `null` |
| `vite-23728` | same | 38 | `null` |

The two fixture cases use invented repositories and invented code: `note-lookup` (`octo/notes#31`, card `authz-which-rows`, first in the file, with `limits`) and `rate-fetch` (`octo/rates#32`, card `timeout-on-outbound-call`, `limits: null`). `note-lookup.json` has two hunks in the cited file, at least 30 lines apart, and a second file, so that "only the hunk around the line" can be tested. Both are `PrInfo` files with `state: "merged"`. Name both in `fixtures/README.md` as written for this project.

- [ ] **Step 1:** Write failing tests in `public-case.test.ts`: a valid file parses; `it.each` refusals: `repo` of `octo`, `../..` and `octo/a/b`; a 39-digit sha; `path: "/etc/x"`; `line: 0`; no `limits` key; `limits: ""`; two lines in `decision`; `<img src=x>` in `look`; an unknown key; two cases with one id; `license: "MIT"` at the top. `caseUrl` gives the exact link.
- [ ] **Step 2:** Write failing tests in `case-store.test.ts`:
  - a missing file gives `[]`; a broken file gives a `UserError` that names case and field;
  - `CASES_FILE` has 24 cases; each `card` is a key of `readCards(CARDS_DIR)`; each of the 12 cards has exactly 2 cases;
  - the ids with `limits: null` are exactly the six of the table;
  - `decision` has one sentence (no `[.!?]` followed by a space); no text has a backtick, a brace, a semicolon, `=>` or an `@name`, and none matches `/\bapprov|\bLGTM\b|\bsafe\b|\blearned\b|\breviewer\b|\d\s*%/i`;
  - each pair names its partner: `posthog-100627` contains `#100630`, `posthog-100630` contains `#100627`;
  - both fixture cases parse, their PR file has the same `ref` and `headSha`, and exactly one hunk holds the cited line.
- [ ] **Step 3:** Run `pnpm test case`. Expected: FAIL.
- [ ] **Step 4:** Implement, then write the 24 cases from the source.
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat: public cases with our own notes, and two invented ones for tests`.

### Task 3: The list of a session

**Files:** Create `packages/core/src/study-select.ts`, `study-select.test.ts`. Modify `packages/core/src/card-select.ts`, core `index.ts`.

**Uses:** `foldCards`, `demotedRules`, `shippedNoAnswer`, `dayOf`, `repoOf`, `CardState`, `Teaching`, `HistoryEvent`, `StudyEvent`, `StudyItem`, `PublicCase`.

**Changes in `card-select.ts`:** export `standingOf(state, today)`, `reasonText(picked: Pick<Picked, "meeting" | "why" | "state" | "shipped">)`, and `isActive(input: Pick<SelectionInput, "cards" | "settings">, card)`. No behavior changes.

**Produces:**
- `interface StudySettings { readonly items: number; readonly cases: boolean }`
- `interface StudyInput { now: string; history: readonly HistoryEvent[]; log: readonly StudyEvent[]; cards: readonly Pick<Card, "id" | "wave">[]; cases: readonly Pick<PublicCase, "id" | "card">[]; teaching: Teaching; study: StudySettings }` (all `readonly`; `history` is in time order)
- `interface StudyPlan { readonly items: readonly StudyItem[]; readonly due: number; readonly waiting: readonly { readonly card: string; readonly dueOn: string }[] }`
- `selectStudy(input: StudyInput): StudyPlan`

**Rules, in this order:**
1. `teaching.teaching` false: an empty plan.
2. A hunk can be used for a card when all of this holds: its unit has a `unit_closed`; the unit's **last** `unit_closed.parts` holds the part of a `card_matched` event for the card; the rule is not demoted in that repository; the unit has no `card_not_applicable` for that card and rule; the unit has no full opening, answer or self mark of the card, from review or study; the unit is not the card's `lastUnit` (compared without case); no `study_item_skipped` with cause `gone` points to an own item with that unit, commit and part. With `teaching.promptCap` 0, the unit also has no `prompt_offered` for the card, because a self mark without an answer cannot count there.
3. Per card take the unit closed last, then `Confirmed` before `Likely`, then the earliest event.
4. Due cards: active, `standingOf` is `due`. Order: earliest `dueOn`, then card id. With a usable hunk it counts in `due`; without one it goes to `waiting`.
5. The first `study.items` due cards become items with `reasonText`.
6. If a place is left, one more item. First choice: an active card whose standing is `new` and that has a usable hunk, ordered by 2 or more in `shippedNoAnswer(history, today, "")` first, then higher count, then the unit closed last, then label, then card id. Reason: the existing "shipped" text, or `New to you: a change you closed on {date} had this decision.`
7. Otherwise, with `study.cases`, one case: its card is in `cards` and in no item of this list; the case has no `case_answered`, `case_skipped` or `case_self_marked` in the log, and no `study_item_skipped` with cause `gone`. Cases whose card has no `card_matched` in the history come first; then fewer cases already met for that card; then file order. Reasons: `Extra practice: none of your recorded changes had this decision.` or `Extra practice: no new card is left on your own closed changes.`

- [ ] **Step 1:** Write failing tests with the builders of `cards.fixtures.ts`. `closedUnit` there has `parts: []`; add a builder `shippedUnit(where, parts)` in the new test file.
  - one due card and one closed unit with it: one `own` item with meeting 2, the commit and range of the `card_matched` event, and the reason `Due: you read this card on 2026-12-21 at src/session.ts (#7). Meeting 2 of 3.` (path as in the fixture);
  - due on its day and not the day before; stage 2 gives meeting 3; a retired, snoozed, inactive or skipped-today card gives nothing;
  - Review focus 2, `it.each`: only the unit of the last meeting; a unit with a full opening; one with an answer; one with a self mark; one marked not applicable; a unit that is not closed; a demoted rule. Each gives no item and `waiting: [{ card, dueOn }]`. With a cap above 0, an offer without an answer in that unit does not stop it; with `promptCap: 0` it does, and another usable unit is taken when there is one;
  - Review focus 3: a matched part that is not in the last close is not used; one in the last but not in the first close is;
  - 6 due cards with `items: 5`: the five longest overdue, `due: 6`, no new card and no case;
  - 1 due, 1 new and cases: due then new, no case; without the new card: due then case; `cases: false`: due only;
  - two unanswered closed units beat a newer single one, with the "shipped" reason;
  - the case of a card already in the list is passed over; a case with an unmatched card beats an earlier one with a matched card; answered, skipped and gone cases are not offered; one skipped with cause `unread` is;
  - `teaching: false` gives the empty plan; with no earlier card offer in the usable unit, `promptCap: 0` and any number of prompts today change nothing (compare whole plans);
  - the same input twice gives equal plans, and the input is not changed (deep-freeze it).
- [ ] **Step 2:** Run `pnpm test study-select`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): the study list, with the reason for each item`.

### Task 4: State of a session, steps and views

**Files:** Create `packages/core/src/study-session.ts`, `study-actions.ts`, `study-item.ts`, `study-views.ts`, `study-session.test.ts`, `study-item.test.ts`. Modify `packages/core/src/card-steps.ts` (export `nextMeeting`), core `index.ts`.

**Uses:** `CardSituation`, `offerEvents`, `stepEvents`, `cardsView`, `matchCards`, `parseFile`, `hunkKey`, `standingOf`, `sessionEvents`, `withSession`, `CardAction`, `EarlierHunk`.

**Produces, `study-session.ts`:**
- `type StudyItemState = "open" | "answered" | "done" | "skipped" | "not_applicable"`
- `interface SessionItem { readonly item: StudyItem; readonly state: StudyItemState; readonly at: string | null; readonly cause: SkipCause | null }` (`at` is the event that settled it)
- `interface StudySession { readonly id: string; readonly startedAt: string; readonly endedAt: string | null; readonly items: readonly SessionItem[] }`
- `studySessions(log: readonly StudyEvent[], history: readonly HistoryEvent[]): StudySession[]`, in start order
- `isSettled(item: SessionItem): boolean` (neither `open` nor `answered`); `isOver(session): boolean` (ended, or all settled)
- `completedOn(session: StudySession): string | null`: the local day of the last settling event, when every item is settled and at least one is `done`; otherwise `null`
- `runningSession(sessions: readonly StudySession[], now: string): StudySession | null`: the last one that is not over and started less than 12 hours ago

The state of an own item comes only from card events with this `session`, the item's unit (without case) and card, plus `study_item_skipped`. `done`: a full opening for meeting 1, a `card_self_marked` for meetings 2 and 3. The state of a case comes from the log; `case_self_marked` is `done`. When several apply: `done`, `not_applicable`, `skipped`, `answered`.

**Produces, `study-actions.ts`:** `StudyAction`, a strict union on `action`: `start`; `show`, `skip_item` with `session`, `item`; `step` with `session`, `item`, `step: CardAction`; `answer_case` with `session`, `item`, `words` (`ownerWords`); `mark_case` with `session`, `item`, `ticked: string[]`; `end` with `session`.

**Produces, `study-item.ts`:**
- `studyMatch(item: StudyOwnItem, text: string, pack: RulePack): CardMatch`. Build one modified `ChangedFile` with the item's path and `text` as patch, one stop with its hunks, and call `matchCards`. Take the match with the item's card and rule and put the item's `part`, `range` and `commit` on it. No match (the rule changed): `side: "file"`, `line: 0`, `text: ""`, `reason: "this rule matched when the change was recorded, but the code shown here alone does not match it"`, and rule and label from the item.
- `interface OwnItemInput { session: string; item: StudyOwnItem; match: CardMatch; folder: string; history: readonly HistoryEvent[]; cards: ReadonlyMap<string, Card>; states: ReadonlyMap<string, CardState>; earlier: EarlierHunk | null; teaching: Teaching }`
- `ownSituation(input: OwnItemInput): CardSituation`: `own` is this session's events of the item: its unit and its card, because one session can hold two cards of one unit; no area, no links; `open` has the item's `meeting`, `why` and `reason`, `noQuestion: null`, `guess: meeting === 1 && teaching.guess`, `asks: meeting !== 1 && teaching.promptCap > 0`, and `view`: `glance` for meeting 1, `compare` for meeting 2 with the anchor in `folder`, else `closed`.
- `ownShown(situation, session: string, at: string): RecordEvent[]` and `ownStep(situation, session: string, step: CardAction, at: string): { ok: true; events: RecordEvent[] } | { ok: false }`: `offerEvents` and `stepEvents`, stamped with `withSession`.
- `stillOffered(item: StudyOwnItem, states: ReadonlyMap<string, CardState>, now: string): boolean`: for meeting 1 the standing is `new`; for 2 and 3 it is `due` with this meeting and another `lastUnit`.
- `caseView(input: { each: PublicCase; card: Card; text: string; changed: boolean; state: StudyItemState }): CaseView`

**Produces, `study-views.ts`:**
- `interface CaseView { title; draft: boolean; question; repo; pr: number; url; license; path; commit; code; changed: boolean; reveal: { decision: string; look: string; limits: string | null; points: readonly CardPoint[] } | null }` (other fields `string`). `question` is the card's `apply`. `reveal` is `null` while the state is `open`.
- `interface StudyLine { kind: StudyItem["kind"]; title: string; place: string; reason: string }`; `interface StudyItemLine extends StudyLine { state: StudyItemState; fact: string }`
- `interface StudyView { off: boolean; due: number; waiting: readonly string[]; next: readonly StudyLine[]; session: { id: string; over: boolean; items: readonly StudyItemLine[] } | null }`
- `type StudyItemView = { kind: "own"; index: number; state: StudyItemState; unit: string; commit: string; code: string; card: OpenCardView } | { kind: "case"; index: number; state: StudyItemState; case: CaseView } | { kind: "unread"; index: number; state: StudyItemState; text: string }`
- `interface StudyReply { view: StudyView; item: StudyItemView | null }`
- `studyView(input: { plan: StudyPlan; off: boolean; session: StudySession | null; history: readonly HistoryEvent[]; cards: ReadonlyMap<string, Card>; cases: readonly PublicCase[] }): StudyView`. `place` is `{path} ({unit})` or `{repo}#{pr}`. `waiting` lines read `{title} Due since {date}. It waits for another closed change of yours with this decision.`
- `UNREAD_TEXTS: Readonly<Record<Exclude<SkipCause, "owner">, string>>`, one sentence each for `unread`, `gone` and `changed`.

Facts, exactly: `Card opened.` · `Answer and points recorded.` · `Points recorded.` (no answer was asked) · `Answer recorded, points not saved.` · `Skipped.` · `Not shown: the code could not be read.` · `Not shown: the code is no longer available.` · `Not shown: this card changed after the session started, so it is not asked here.` · `Marked not applicable.` · `Not reached.` A case that is `done` or `answered` adds ` Extra practice: no card moved forward.`

- [ ] **Step 1:** Write failing tests in `study-session.test.ts`: each state from its events, and the precedence; a review event or an event of another session in the same unit changes nothing; `completedOn` for all done, one done and the rest skipped, all skipped (`null`), one item open and ended (`null`), all settled and not ended (a day), last item settled after midnight (the later day); `runningSession` at 11 h 59 min, at 12 h, after `study_ended`, and with all items settled; every fact text, none matching `/\d+ of \d+|score|learned|fail/i`.
- [ ] **Step 2:** Write failing tests in `study-item.test.ts` on `fixtures/meetings` data copied into the test as text:
  - `studyMatch` gives the same match as `matchCards` on the whole file; a part with `occurrence: 1` keeps it; a pack without the rule gives the `file` form;
  - a meeting 2 through `ownShown`, `answer_card`, `self_mark` with all points: every event has the session, `foldCards` over the history plus these events gives stage 2, `promptsOn` for that day is 0; with one point missing the full card opens and the stage is 1; opening the full card first gives no stage change;
  - meeting 3 has `view: "closed"` and an empty `glance`; `promptCap: 0` offers no prompt and still takes a self mark; meeting 1 with a guess gives stage 1 with the anchor on this hunk;
  - `answer_area`, a step for another card and a second answer are refused;
  - `stillOffered` is false after the meeting was done in a review, after a gap mark there, and after a first opening for a `new` item;
  - Review focus 7: `JSON.stringify(caseView(...))` in state `open` contains neither the decision, `look`, `limits` nor any point text; in `answered` and `skipped` it contains all.
- [ ] **Step 3:** Run `pnpm test study`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(core): study sessions from events, meetings by the same rules as in review`.

### Task 5: Settings, the study log, reading a case, `today`

**Files:** Create `packages/cli/src/json-lines.ts`, `study-log.ts`, `study-settings.ts`, `study-log.test.ts`, `case-hunk.test.ts`, `study-today.test.ts`. Modify `record-store.ts`, `settings.ts` (one spread), `gh.ts` (one function), `fixtures-runner.ts`, `today.ts`.

**Produces:**
- `json-lines.ts`: `readJsonLines<T>(path: string, what: string, parse: (value: unknown) => T): Promise<T[]>` and `appendJsonLines(path: string, values: readonly unknown[]): Promise<void>`, moved out of `record-store.ts`, which now uses them with the same messages.
- `study-log.ts`: `studyLogPath(configDir: string): string` (`study.ndjson`); `readStudyLog(configDir): Promise<StudyEvent[]>` (a missing file is `[]`, a broken line is a `UserError` with its number); `appendStudyEvents(configDir, events: readonly StudyEvent[]): Promise<void>` (parses each event before it writes).
- `study-settings.ts`: `studyFields = { study: z.strictObject({ items: z.int().min(1).max(10).optional(), cases: z.enum(["on", "off"]).optional() }).optional() }`; `studyOf(settings: Settings): StudySettings` with 5 and on as defaults. It is optional in `Settings`, like the teaching fields, so no test that compares whole settings changes.
- `gh.ts`: `loadHunkAtLine(run: Runner, ref: PrRef, commit: string, at: { path: string; line: number; side: "old" | "new" }): Promise<{ text: string; headSha: string } | null>`. It reads the pull once (base sha, head sha, `base.repo.private`) and compares the base with `commit`, as `loadHunkAt` does. `null` when the commit or the PR is gone (404, 422), the repository is private, or no hunk of that file holds the line. Any other failure throws `GhError`. It returns the text of that one hunk only.
- `fixtures-runner.ts`: `servePrs(prs, unlisted: readonly FixturePr[] = [])`: `unlisted` PRs answer pull, files and compare reads and never the search. `fixturesRunner(dir)` reads `<dir>/case-prs/*.json` into `unlisted` when the folder exists and keeps their state. `FixturePr` gets `isPrivate?: boolean`; the pull answer gets `base.repo.private`.
- `today.ts`: `studyCompleted` is true when `completedOn` of any session equals today. `promptCompleted` counts only answers without `session`.

- [ ] **Step 1:** Write failing tests:
  - `study-log.test.ts`: a round trip; a last line without a newline; a broken line 2 is named with file and number; `readRecords` on a folder that also holds `study.ndjson` ignores it; `study: { items: 0 }`, `{ items: 11 }`, `{ cases: true }` and an unknown key are refused by `readSettings` with the field name; defaults and overrides of `studyOf`;
  - `case-hunk.test.ts`: `note-lookup` gives the text of the cited hunk and nothing of the other hunk or file; a line between two hunks gives `null`; `side: "old"` reads old line numbers; a PR whose head moved gives the text at the asked commit with the new `headSha`; 404, 422 and a private repository give `null`; HTTP 500 throws; every recorded call starts with `api --method GET`; the search of `fixturesRunner("fixtures/meetings")` lists 21 and 22 only;
  - `study-today.test.ts`: a session with a done and a skipped item today gives `studyCompleted: true` without a `study_ended`; all skipped, ended early, and finished yesterday give `false`; a study answer leaves `promptCompleted: false`; no `study.ndjson` gives today's line unchanged.
- [ ] **Step 2:** Run `pnpm test study case-hunk`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS, with `record-store.test.ts` and `today.test.ts` unchanged.
- [ ] **Step 5:** Commit: `feat(cli): study log, study settings, one hunk of a public case, studyCompleted in today`.

### Task 6: The study desk, the server and `prg study`

**Files:** Create `packages/cli/src/study-desk.ts`, `study-desk.test.ts`, `study-server.test.ts`, `study-command.test.ts`. Modify `unit-cards.ts`, `server.ts`, `open.ts`, `args.ts`, `main.ts`.

**Uses:** Tasks 1 to 5, `loadHunkAt`, `cardPackLoader`, `readCardPack`, `readAllRecords`, `appendEvents`, `localIso`.

**Produces:**
- `unit-cards.ts`: `CardDesk` gets `earlier(anchor: CardAnchor, folder: string): Promise<EarlierHunk>`, the existing inner `earlierOf`.
- `study-desk.ts`:
  - `interface StudyDesk { view(): Promise<StudyView>; act(action: StudyAction): Promise<StudyReply> }`
  - `createStudyDesk(options: { run: Runner; configDir: string; now: () => Date; cardsDir?: string; casesFile?: string }): StudyDesk`
- `server.ts`: `startServer(workbench, files, study?: StudyDesk)`; `GET /api/study` gives `StudyView`; `POST /api/study/actions` takes `{ action: StudyAction }` and gives `StudyReply`. Both answer 404 without a desk. Take the JSON body check out of `readActionRequest` into `readJson<T>(request, shape)` and use it for all three posts.
- `open.ts`: `openServer` takes `study?: StudyDesk` and `screen?: "study"`; `pageUrl(server, ref, screen?)` gives `#token=<token>&study` for the study screen.
- `args.ts`: `{ name: "study"; fixtures?; now?; cards?; cases?; configDir }`; `open` also takes `cases`. `--cases <file>` is hidden like `--cards`. `USAGE` gets `  prg study`. `main.ts` builds both desks for `open` and `study` in one branch.

**Behavior of the desk:**
- `view()` reads files only, no GitHub call. `session` is the running session, else the last one started today that is over, else `null`.
- `start` returns the running session if there is one. An empty plan is a `UserError`. Otherwise it appends `study_started` with the planned items and the id `{day}-{n}`, `n` counting that day's sessions from 1.
- Every other action finds its session by id. An unknown id, an unknown index, or any action but `show` and `end` on an ended session is a `UserError`: `This item cannot take that step now. Reload the page.` `end` on an ended session writes nothing.
- An own item: find the record folder and file that hold its `card_matched` event; load the hunk with `loadHunkAt` at the item's commit; build the match, the earlier hunk (meeting 2) and the situation. A `null` hunk is `gone`; a `GhError` of kind `other`, or a missing card file, is `unread`; while the item is `open`, `stillOffered` false or `isUsedUp` over the events outside this session is `changed`, also after the item was shown. `isUsedUp` checks a full opening, an answer, a self mark, not applicable for the rule and, with `promptCap` 0, an offer. It does not check a rule demoted, or a unit closed again without the hunk, after the session started: the list of a session is fixed. A read that failed is not tried again within the same request, so the page never shows a question that was not recorded. Kinds `missing` and `auth` are thrown.
- A case: the `StudyCaseItem` names an id in the cases file; the repository, path and sha come only from that file. Read it with `loadHunkAtLine`. A removed case or a `null` is `gone`; a `GhError` of kind `other` is `unread`. `changed` in `CaseView` compares `headSha`.
- Loaded hunks are kept in memory by item, so a step after `show` makes no new call. `unread` is not kept.
- `show` on an open own item appends `ownShown` to the unit's record. On any other item it writes nothing.
- `step` appends `ownStep` to the unit's record. In state `skipped` or `not_applicable` it is refused with the `UserError` above and writes nothing. In state `done` it takes only `open_card`, and `card_not_applicable` once per session, as review does after a card is opened; the item stays `done`.
- The view of an own item takes `commit` from its `StudyOwnItem`. `answer_case` needs state `open`; `mark_case` needs `answered` and known point ids; both need readable code.
- `skip_item` on an item that cannot be shown appends `study_item_skipped` with that cause. On an own item it takes the `skip_card` step; when that is refused (meeting 1, or already answered) it appends `study_item_skipped` with `owner`. On an open case it appends `case_skipped`, on an answered one `study_item_skipped` with `owner`. A settled item is refused.
- Actions run one after another, as in the workbench. The reply carries the owner's saved words, so that the page can show them beside the points.

- [ ] **Step 1:** Write failing tests in `study-desk.test.ts`. Build the record with the real workbench: open 21 on the 21st, open its card, close it; open 22 and close it as "not read closely". Then on the 25th:
  - `view()` gives `due: 1` and two lines (the card, then `octo/notes#31`) and makes no `gh` call; `start` writes only `study.ndjson`;
  - the item list stays the same after a settings change, a new close and a removed case file entry;
  - the meeting: `show` gives `card.meeting` 2, the earlier text of 21 and the code of 22; answer and mark give the outcome `Meeting 2 of 3 recorded. Returns after 2026-12-31.`; the review workbench then reads the same stage;
  - the case: before the answer the reply holds no decision; after it, all of it; no event goes to any unit record; `foldCards` is the same before and after;
  - Review focus 4: the compare read gives 404 (`gone`), 500 (`unread`, and a second `show` reads again), the meeting done in review in between (`changed`), each with nothing in the unit record; `skip_item` records the cause; a `gone` hunk is not planned again, an `unread` one is;
  - Review focus 5: `show` twice writes once; two `answer_card` at once write one answer and refuse the other; `start` twice gives one session; a second desk on the same folder resumes it;
  - Review focus 6: a moved head gives `changed: true`; a private repository gives `gone`;
  - two skips in a row of one card, a day apart, give no offer for 14 days, as in review;
  - `teaching: "off"`: `off: true`, no items, `start` refused; no closed unit and `cases: "off"`: `next: []`;
  - no line of `study.ndjson` or a record contains a changed line of the fixtures.
  - settled items: `card_not_applicable` twice writes one event, on an open and on a done item; after it on an open item, `answer_card`, `self_mark` and `open_card` are refused and `foldCards` is unchanged; `open_card` after a skipped meeting 1 is refused and the card stays `new`; on a done item `open_card` is taken and a second `self_mark` refused;
- [ ] **Step 2:** Write failing tests in `study-server.test.ts` (both routes; 401 without the token; 400 for an unknown action, a blank answer and an extra key; 415; 404 without a desk; 409 with the message for a refused step) and `study-command.test.ts` (`study` and its hidden options parse; `study extra`, `study --rules x`, `queue --cases x` do not; `USAGE` names `prg study` and not `--cases`; `pageUrl` for the study screen).
- [ ] **Step 3:** Run `pnpm test study`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(cli): study sessions on the local server, and prg study`.

### Task 7: The study screen

**Files:** Create `packages/web/src/answer-forms.tsx`, `study-api.ts`, `study-page.tsx`, `study-item.tsx`, `study-case.tsx`, `study.fixtures.ts`, `study.test.tsx`. Modify `api.ts`, `app.tsx`, `location.ts`, `main.tsx`, `card-panel.tsx`, `style.css`.

**Uses:** `StudyView`, `StudyReply`, `StudyAction`, `CardPanel`, `DiffText`, `showBidi`.

**Produces:**
- `api.ts`: `createSender(token: string, fetcher?: typeof fetch): (path: string, body?: unknown) => Promise<Response>`, the inner `send` made public. `Api` does not change.
- `study-api.ts`: `interface StudyApi { view(): Promise<StudyView>; act(action: StudyAction): Promise<StudyReply> }`; `createStudyApi(token: string, fetcher?: typeof fetch): StudyApi`.
- `location.ts`: `STUDY_HASH = "#study"`; `isStudy(hash: string): boolean`; `takeToken` keeps `#study`. `readHash` keeps its two fields.
- `answer-forms.tsx`: `AnswerForm({ question, busy, onSave, skip }: { question: string; busy: boolean; onSave(words: string): Promise<boolean>; skip: ReactNode })`; `PointsForm({ points, legend, busy, onSave }: { points: readonly CardPoint[]; legend: string; busy: boolean; onSave(ticked: string[]): Promise<boolean> })`. `CardPanel` uses both; its tests do not change. `CardPanel` shows no empty paragraph when `reason` is `""`.
- `App({ api, study = null }: { api: Api | null; study?: StudyApi | null })`: a unit in the address wins, then `#study`, then the queue. The queue page shows the link `Study (N due)` to `#study` once `study.view()` answers, and `Study` when that call fails; the queue does not wait for it.

**The page:**
- Start: heading `Study`, `Up to {n} items, about 10 minutes.` with the number of planned items, the list (title, place, reason) and `Start the session`. The `waiting` lines follow. Opening the page records nothing.
- Nothing to do: `Nothing is due, and no new card or case is left.`; with `waiting` lines `No item can be shown now.`; with `off` `Teaching is off in the settings, so there is nothing to study.`
- Item: heading `Item 2 of 4`, the reason, then the item. It starts with `show` for the first item that is not settled. The heading takes the focus when the item changes.
  - Own: unit and path, the code (not twice when `CardPanel` shows a comparison), then `CardPanel` with `reason: ""` and `newCommit` from the view's `commit`. In state `skipped` or `not_applicable` its fact stands in place of `CardPanel`, so no form or step button is left. In state `done` `CardPanel` stays: it has no form then, only `Open the card` (until opened) and `Not applicable here`.
  - Case: `Extra practice. This does not move the card forward: meetings count only on your own changes.`, the repository name, its license, the link to the PR (`target="_blank" rel="noreferrer"`), the commit, the code, the card's question with an answer field, then decision, what to look at, limits when there are any, and the points. With `changed`: `This PR has changed since the case was written. The code below is from the commit in the case.`
  - Unread: its text and `Skip this item`.
  - `Skip this item` shows while the item is open or answered, except where `CardPanel` already shows its own `Skip`.
  - A settled item shows its outcome and `Next item`, or `See what was done` after the last, which sends `end`.
  - `End the session` is always there.
- End: `What was done`, one line per item with title, place and fact, a link to the queue, and `Start another session` when `next` is not empty.
- When the first `show` of an item fails, `Try again` sends it again.
- A reply whose session is over and whose item is not settled goes to the end screen.
- After `Not applicable here` on a done item, `Marked not applicable.` stands in place of `CardPanel`.
- A failed call shows its message as an alert and keeps what the owner typed. Buttons are disabled while a call runs.

- [ ] **Step 1:** Write failing tests in `study.test.tsx`, with a fake `StudyApi` that records actions:
  - `isStudy` and `takeToken` with `#token=abc&study`; the App shows queue, study and unit by address; the link text with 2 due, 0 due and a failed call; a queue test without `study` shows no link;
  - the start screen sends nothing until the button; each of the three empty texts;
  - a session of an own item and a case by keyboard only (`user.tab`, `user.keyboard`): answer, tick, `Next item`, answer, tick, `See what was done`; the actions sent, in order, equal the expected list, and the focus is on each new heading;
  - before the answer the document has no decision, limits or point; after an answer and after a skip it has them; `limits: null` shows no "Limits" heading;
  - a comparison shows the new code once, with the short commit of the view; a skipped and a not applicable own item show their fact and no card form or step button; a done one shows no form; meeting 1 shows the guess field and one skip button; meeting 2 shows one skip button;
  - an unread item offers `Skip this item`, then the next item;
  - a reload with item 1 settled starts at item 2;
  - a refused answer keeps the text and shows the alert;
  - `<img src=x onerror=alert(1)>` and a bidirectional control in a path, a decision, a repository name and the code render as text; `document.querySelector("img")` is `null`;
  - no screen matches `/learned|LGTM|score|streak|\d\s*%/i`.
- [ ] **Step 2:** Run `pnpm test study.test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS, with `cards.test.tsx`, `location.test.ts` and `queue-screen.test.tsx` unchanged.
- [ ] **Step 5:** Commit: `feat(web): study screen, and its link from the queue`.

### Task 8: A session with the built tool

**Files:** Create `packages/cli/src/study.e2e.ts`. Modify `packages/cli/src/served.fixtures.ts`: `startServed(command: "open" | "study", args, env)`, with `startOpen` calling it; `changedLines(fixtures: string, folder = "prs")`.

- [ ] **Step 1:** Write the test, with `--fixtures fixtures/meetings --cards fixtures/cards --cases fixtures/meetings/cases.json --now ... --config-dir ...` and the fake `gh` of `served.fixtures.ts`:
  1. On 21 December with `open`: unit 21, answer the area question, open the card, mark each hunk, close as `can_explain`. Unit 22: `opened`, close as `not_read_closely`.
  2. `today` on the 25th: `studyCompleted: false`. Keep `promptsOn(history, day)` for the 21st and the 25th, computed from the record files.
  3. On 25 December with `study`: the printed URL ends in `&study`. `GET /api/study` gives `due: 1` and two items: the card with `Due: you read this card on 2026-12-21 at src/auth/login.ts (#21). Meeting 2 of 3.`, then `octo/notes#31`.
  4. `start`; `show` item 0: view `compare`, the earlier text is the hunk of 21. Answer, tick all points: `Meeting 2 of 3 recorded. Returns after 2026-12-31.`
  5. `show` item 1: only the cited hunk; no response so far contains the decision, the limits or a point of the case. `answer_case`: now it does. `mark_case`, then `end`: the facts are `Answer and points recorded.` and the same with the extra-practice sentence.
  6. `today` on the 25th: `studyCompleted: true`, `promptCompleted: false`; on the 26th `studyCompleted: false`. `promptsOn` gives the same two numbers as in step 2.
  7. A new `study` server on the 25th gives the ended session, `due: 0` and as next item `octo/rates#32`. Start it, skip the case, end: a third server has `next: []`.
  8. `study.ndjson` has exactly `study_started`, `case_answered`, `case_self_marked`, `study_ended`, `study_started`, `case_skipped`, `study_ended`. The record of 22 gained exactly `card_shown`, `prompt_offered`, `prompt_answered`, `card_self_marked`, all with the session id; the record of 21 gained nothing.
  9. No file under the config folder contains a changed line of `prs` or `case-prs` (`leakedLines`); no response contains the owner's words; nothing matches `/\bLGTM\b|\blearned\b|\bapprov|\bscore\b|\d\s*%/i`; the fake `gh` was not called.
- [ ] **Step 2:** Run `pnpm e2e`. Expected: PASS. Fix what it finds in the file that owns it, with a unit test there first.
- [ ] **Step 3:** Run `pnpm test && pnpm typecheck && pnpm e2e`. Expected: PASS.
- [ ] **Step 4:** Commit: `test: a study session with the built tool`.

## Rulings

Choices this plan makes where the decisions left them open. The owner can change each one.

1. **Shipped** means closed in this tool's record, with any end state, and the hunk was in the unit at its last close. GitHub is not asked whether the PR was merged. This is the meaning `shippedNoAnswer` already has.
2. **Told apart by a field.** Study uses the existing card events in the unit's record, with an optional `session`. New event types there would need a second fold. An older build of the tool cannot read a record that has the field.
3. **Due first, all of it.** Due meetings fill all places when there are 5 or more. The new card or case takes a place only when one is left. The new card on an own change comes before a case, so cases start once no new card is left on closed changes.
4. **A skipped meeting follows the card design**: not offered again that day, and two skips in a row silence the card for 14 days. Skipping a first meeting or a case changes no card.
5. **A completed session** has every item settled (done, skipped, not applicable or not readable) and at least one done. Pressing `End the session` early is recorded and does not complete it. The final button is not needed for `today`.
6. **`promptCompleted` stays about review prompts.** A study answer sets `studyCompleted` only.
7. **`promptCap: 0`** still removes the text field in study meetings, as the card design's ruling says. A case always has its answer field. **Teaching off** (or preset `ship`) turns study off, and the page says so.
8. **Cases may use wave 2 cards** that are not turned on, because a case is not a meeting. A case never uses a card that is already in the same session.
9. **"What to look at" appears with the decision**, after the answer or skip, because it would give the decision away. The PR link is visible from the start, as the decisions ask.
10. **An unfinished session is resumed for 12 hours.** After that it stays in the log without an end and a new one can start.
11. **An item that cannot be shown** is recorded in the study log, also for an own hunk, because nothing happened with the card. A hunk or case that is gone is not offered again; one that failed to load is.
12. **Study settings are optional fields** with defaults in `studyOf`, `items` from 1 to 10. The study desk is an optional argument of the server. Both keep existing tests and the parallel branch untouched.
13. **The generated `.md` page of a closed unit is not rewritten** by a study step, as card steps after a close do today. The page's own "Show the record page" is always current.

## Not confirmed

- The 24 cited lines come from the source file and were not read again on GitHub. A line that no hunk holds shows as "no longer available". The owner should open each case once.
- That about 10 minutes fits 5 items. It changes from use.
- That the comparison of a merged PR's base and head on GitHub still gives the PR's own diff for each case. Tests use fixtures only.

## Merging with the cards and model-route branch

`integration` already has commits this branch lacks. Expected touch points: `args.ts` there has a `TARGETS` record, which needs `study: 0`; `USAGE`, `FLAGS` and the `main.ts` switch each gain lines on both sides; `settings.ts` gains one spread; `unit-cards.ts` there drops the `settled` check, next to our `reviewEvents` line; `loadHunkAt` there refuses a comparison cut at 300 files, and `loadHunkAtLine` should use the same check; `card-state.ts` there has `markResults`, one result for each self mark from the same fold as `foldCards`, which `ownSituation` passes on as `marks`. After the merge run `pnpm test`, `pnpm typecheck` and `pnpm e2e` again.
