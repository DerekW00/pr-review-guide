# Cards in Review Implementation Plan

> **For agentic workers:** implement this plan task by task, test first. Steps use checkbox (`- [ ]`) syntax for tracking. Do not start other agents.

**Goal:** On a Deep or Critical unit the page shows one teaching card at the changed line that raised it, says why now, and brings the same decision back twice: once as a comparison with the earlier change, once with the card closed. Everything the owner does with a card goes to the record and never changes a hunk's status.

**Architecture:** `packages/core` gets pure functions: parse a card, match cards, fold card events into a state per card, select for a unit, turn an owner's step into events, build the view. `packages/cli` gets a card desk (`unit-cards.ts`) that reads cards, private card rules, settings and every record folder, fetches the earlier hunk, and hands core one `CardSituation`. `packages/web` gets new components that show the `cards` part of `UnitView`.

**Tech stack:** as before, plus the `yaml` package (2.9.1, ISC license) in `packages/core`.

**Specs:** `docs/superpowers/specs/2026-12-22-card-design.md` ("the design") wins over `docs/superpowers/specs/2026-12-22-guided-pr-review-design.md`.

## Global constraints

- `core` imports nothing from Node and does no I/O. `cli` owns all disk writes and all GitHub reads, through `packages/cli/src/gh.ts`, GET only. `web` talks only to the local server. zod only at the edges.
- Never run the tool, `gh` or a network call against a real repository. Tests use fakes and `fixtures/`. No model call. (`pnpm add yaml` reads the npm registry; that is allowed.)
- No verdict word about a PR, no risk percentage, no score, no word "learned".
- A record holds no code. Matched lines and the earlier hunk go to the page and are never written to disk.
- Words the owner writes go to the record only: not into a response, a URL, browser storage or a log.
- Text from a repository or a card is rendered as text or through the small Markdown subset of Task 2, never as raw HTML.
- No code comments. Commit messages carry no `Co-Authored-By` and no "Generated with" line.
- Do not touch `reports/`, `research_notes/`, `.superpowers/worktrees/` or `cards/`. Card fixtures live in `fixtures/cards/`. The tool works when `cards/` is missing or empty.
- Existing tests change only where this plan says so; say it in the commit body.
- `pnpm test` and `pnpm typecheck` pass before each commit. `pnpm e2e` passes from Task 9 on. Local commits only: no push, no new remote.
- Step 5 is built on another branch and edits `unit-view.ts`, `workbench.ts`, `settings.ts`, `args.ts`, `main.ts`, `views.ts`, `actions.ts`, core `index.ts`, `unit-screen.tsx` and `stop-section.tsx`. New code goes in new files, new tests in new test files. Edits to those files are a few added lines. `actions.ts` and `unit-view.ts` are not edited at all.

## Facts checked before planning

- **Card events change `deriveState` today.** With the current code, one `card_shown` on a part adds that part to `open`, and one on a part that a close had replaced turns `endState` from `can_explain` to `null`. The design lists this as untested. Task 1 fixes it.
- `z.discriminatedUnion("type", [...])` accepts a nested `z.discriminatedUnion("prompt", [...])` whose members share one `type`. The nested option has no `.shape`.
- All 66 lines of `.superpowers/card-samples/run.mjs` give the expected result with `rules/cards.json` and the current `mask.ts`. Every one of the 19 rules is hit at least once.
- No file in `fixtures/prs/` matches a card rule, so existing tests meet cards only through the area question.
- The guard of `ghRunner` already accepts `repos/o/r/compare/<sha>...<sha>`. It needs no change.
- `yaml` throws on duplicate keys and on more than one document; an unknown tag is only a warning; aliases are refused with `maxAliasCount: 0` in `toJS`.

## Review focus: inputs most likely to break it

1. A card event lands on a part that was explained, replaced or never marked, before or after a close: status, open parts, close check and end state must not move. Task 1.
2. The owner opens the full card, which puts the card in its gap, and the page redraws: the same card must stay open in this unit, with its first reason, and no second card may take its place. The same holds after a skip and after "not applicable". Tasks 5, 6.
3. The earlier commit is gone after a force push, the anchor is in another record folder, or GitHub fails for a moment: three different answers, no crash, and nothing about another folder's repository in this record. Tasks 8, 9.
4. Meeting 1 at 23:50, return on the third day at 08:00, a change of year or of the UTC offset between them: gaps count local calendar days. Task 4.
5. A card or an owner's text with `<img onerror>`, a code fence that never closes, a bidirectional control character or a `javascript:` link. Tasks 2, 11.
6. Two units are open in two tabs and one prompt is left today: only the first one shown gets it. Task 9.

---

## File map

```
packages/core/src/record.ts            change: card events, isCardEvent, status functions skip them
packages/core/src/record-page.ts       change: "Cards" section
packages/core/src/card-markdown.ts     Markdown subset -> blocks
packages/core/src/card-file.ts         card file text -> Card
packages/core/src/plan-check.ts        change: exports hunkHolds
packages/core/src/card-match.ts        matchCards, matchAreas
packages/core/src/card-state.ts        dates, fold, counts, demotion
packages/core/src/card-select.ts       selectForUnit and its texts
packages/core/src/card-actions.ts      CardAction (zod)
packages/core/src/card-views.ts        CardsView and its parts
packages/core/src/card-steps.ts        CardSituation -> events, view
packages/core/src/views.ts             change: UnitView.cards
packages/cli/src/teaching-settings.ts  settings fields, presets
packages/cli/src/settings.ts           change: one spread
packages/cli/src/rule-packs.ts         change: card pack, folder of a private pack
packages/cli/src/card-store.ts         cards folder -> Card map
packages/cli/src/all-records.ts        every record folder in settings
packages/cli/src/gh.ts                 change: loadHunkAt
packages/cli/src/fixtures-runner.ts    change: compare path
packages/cli/src/card-matches.ts       TriagedUnit -> MatchLayer
packages/cli/src/unit-cards.ts         card desk
packages/cli/src/workbench.ts          change: desk, cardAct
packages/cli/src/server.ts             change: POST /api/unit/cards
packages/cli/src/today.ts, tune.ts, clock.ts, args.ts, main.ts   change
packages/web/src/card-text.tsx, card-panel.tsx, area-question.tsx, card-links.tsx, stop-cards.tsx   new
packages/web/src/api.ts, unit-screen.tsx, layer-section.tsx, stop-section.tsx, style.css   change
fixtures/cards/*.md, fixtures/meetings/prs/*.json   new
```

### Task 1: Card events in the record, without effect on hunks

**Files:** Modify `packages/core/src/record.ts`, `record.fixtures.ts`, `record.test.ts`, `record-page.ts`. Create `packages/core/src/card-record.test.ts`.

**Uses:** `partFields`, `PartKey`, `overrideReason`, `MATCH_LABELS`, `deriveState`, `partStatus`, `openParts`, `checkClose`, `eventsForPrs`, `renderRecordPage`.

**Produces, in `record.ts`:**
- `ownerWords = z.string().regex(/\S/).max(4000)`; `guessWords = overrideReason.max(500)` (one line).
- `CARD_EVENT_TYPES = ["card_matched", "card_shown", "card_guessed", "prompt_offered", "prompt_answered", "prompt_skipped", "card_self_marked", "card_not_applicable"] as const`; `type CardEvent = Extract<RecordEvent, { type: (typeof CARD_EVENT_TYPES)[number] }>`; `isCardEvent(event: RecordEvent): event is CardEvent`.
- `type CardMeeting = 1 | 2 | 3`; `type CardShownView = "glance" | "full" | "compare" | "closed"`; `type CardWhy = "due" | "shipped" | "new" | "owner"`; `type EarlierMissing = "commit_gone" | "other_folder"`; `type EarlierRef = { unit: string; pr: number; path: string; contentHash: ContentHash; occurrence: number; commit: string; range: LineRange }`.
- Event shapes, all strict, all with `partFields`:

| type | extra fields |
|---|---|
| `card_matched` | `card`, `rule`, `label` (`Confirmed` or `Likely`) |
| `card_shown` | `card`, `cardVersion` (positive integer), `rule`, `label` (any of the three), `meeting`, `view`, `why` |
| `card_guessed` | `card`, `words` (`guessWords`) |
| `prompt_offered`, `prompt_skipped` | `prompt: "area"` with `area`; or `prompt: "card"` with `card`, `meeting` |
| `prompt_answered` | as `prompt_offered`, plus `words` (`ownerWords`), `earlier` (`EarlierRef` or null), `earlierMissing` (`EarlierMissing` or null) |
| `card_self_marked` | `card`, `cardVersion`, `meeting`, `points` (record of point id to boolean) |
| `card_not_applicable` | `card`, `rule` |

Each `prompt_*` type is one nested union on `prompt`. `deriveState` and `partStatus` skip an event when `isCardEvent` is true, before they look at its part. `eventsForPrs` needs no change: card events carry `pr`.

`renderRecordPage` leaves card events out of "Parts" and adds `## Cards` after it only when there is a card event other than `card_matched`. One line per event, in order.

- [ ] **Step 1:** In `record.fixtures.ts` replace the two old-shape events in `allEvents` and add one valid event per new type and per `prompt` value, exported as `cardEvents`. In `record.test.ts` change only the reading of `option.shape` in "has no field that can hold code" so that it also walks nested options.
- [ ] **Step 2:** Write failing tests in `card-record.test.ts`:
  - every event of `cardEvents` parses, and `new Set(types)` of `cardEvents` equals `CARD_EVENT_TYPES`;
  - refused: `card_matched` with `Possible`; `card_shown` with `meeting: 4`, `why: "score"` or no `cardVersion`; an `area` prompt with `card`; a `card` prompt without `meeting`; `card_guessed` with two lines or only spaces; `prompt_answered` without `earlier`; `earlier` with a field `text`; any card event with a field `line`;
  - "changes nothing about a hunk" (Review focus 1): take the histories `[]`, `[shown]`, `[answered]`, `[gap]`, `[skipped]`, `[notApplicable]`, `[answered, closed]`, `[answered on a part now gone, closed with only the current part]` and `[closed, gap]`. For each, insert all of `cardEvents` at the start, at the end and between every pair of events, once on the current part and once on the gone part. `deriveState`, `partStatus`, `openParts` and `checkClose` for all four end states `toEqual` the result without them. The history with the gone part must fail before the change;
  - "loads a record of step 2": a literal list of JSON lines, copied as step 2 writes them (`unit_opened`, `stop_shown`, `self_marked` with both results, `skipped`, `not_applicable`, `depth_overridden` with and without `from`, `unit_closed`), parses and `JSON.stringify` of each parsed event gives the line back;
  - `renderRecordPage`: with no card event the text equals the text of today; a part that has only card events is not listed under "Parts"; a guess, an answer of two lines (joined with ` / `), a skip, a self mark (`a yes, b no`) and a "not applicable" each give one line with the card id or the area; words `<img src=x> [a](b)` are escaped as override reasons are; the page never matches `/learned/i`.
- [ ] **Step 3:** Run `pnpm test record`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(core): card events that leave every hunk status alone`.

### Task 2: Card files

**Files:** Create `packages/core/src/card-markdown.ts`, `card-file.ts`, `card-file.test.ts`, `fixtures/cards/errors-swallowed-failure.md`, `timeout-on-outbound-call.md`, `authz-which-rows.md`, `race-check-then-write.md`. Modify `packages/core/package.json`, `pnpm-lock.yaml`, core `index.ts`, `fixtures/README.md`.

**Produces:**
- `card-markdown.ts`: `type CardInline = { kind: "text" | "code"; text: string }`; `type CardBlock = { kind: "paragraph"; content: readonly CardInline[] } | { kind: "list"; ordered: boolean; items: readonly (readonly CardInline[])[] } | { kind: "code"; text: string }`; `parseCardMarkdown(source: string): CardBlock[]`; `class CardTextError extends Error`; `refuseHtml(text: string): void`.
- `card-file.ts`: `interface CardPoint { id: string; text: string }`; `interface CardSource { title: string; url: string }`; `interface Card { id; title; glance; version: number; status: "draft" | "approved"; wave: 1 | 2; license: "CC-BY-4.0"; apply; points: readonly CardPoint[]; sources: readonly CardSource[]; problem: readonly CardBlock[]; notWhen: readonly CardBlock[]; check: readonly CardBlock[] }` (all other fields `string`); `parseCardFile(source: string): Card`, which throws `CardTextError` with one line that names the field or section.

Rules: front matter between `---` lines, read with `parseDocument`; any error or warning refuses the file; `toJS({ maxAliasCount: 0 })`; then one strict zod object. `version` is a positive integer. `points` has 2 to 4 entries with distinct ids. A source `url` starts with `https://`. All front-matter strings are one non-blank line. The body has exactly the three `##` headings of the design, in that order, each with content, with no text before the first and no other heading. HTML is `<` followed by a letter, `/`, `!` or `?`, outside inline code and fences; it is refused in the body and in every front-matter string. Markdown outside the subset (`**bold**`, `[a](b)`) stays as literal text. Indented list items join the same list. CRLF and a leading BOM are accepted.

The fixture cards are short original texts, each with a first line in its problem section that says "Test card". Statuses: `authz-which-rows` is `approved`, the others `draft`; `race-check-then-write` has `wave: 2`, the others 1.

- [ ] **Step 1:** Run `pnpm --filter @prg/core add yaml@^2.9.1`. Write the fixture cards. Name them in `fixtures/README.md` as test data written for this project.
- [ ] **Step 2:** Write failing tests:
  - each fixture parses to its id, wave, status, points and three non-empty sections;
  - `parseCardMarkdown`: two paragraphs, a list of three with inline code, an ordered list, and a fence that contains `<div>` and `## x` give exactly the expected blocks;
  - `it.each` refusals, each naming the field or section: an unknown front-matter key; a missing `glance`; `status: ready`; `wave: 3`; `license: MIT`; 1 point; 5 points; two points with one id; no source; `url: "javascript:alert(1)"`; a repeated key; an alias; a tag `!!js/function`; no front matter; two sections swapped; a missing section; a fourth section; a `###` heading; text before the first section; an empty section; `<img src=x onerror=alert(1)>` in a section, in `glance` and in a point; an unclosed fence;
  - `a < b` in text and `` `Array<string>` `` in inline code are accepted.
- [ ] **Step 3:** Run `pnpm test card-file`. Expected: FAIL.
- [ ] **Step 4:** Implement and export both files from `index.ts`.
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(core): card files with a strict format and a small Markdown subset`.

### Task 3: Card matches, apart from triage

**Files:** Modify `packages/core/src/plan-check.ts` (rename the private `holds` to an exported `hunkHolds`), core `index.ts`. Create `packages/core/src/card-match.ts`, `card-match.test.ts`, `packages/cli/src/card-rules.test.ts`.

**Uses:** `matchRules(files: ChangedFile[], hunks: Hunk[], pack: RulePack): AreaHit[]`, `parseFile`, `parseSections`, `hunkKey`, `RulePack`, `Stop`.

**Produces:**
- `hunkHolds(hunk: Hunk, hit: AreaHit): boolean`
- `interface MatchLayer { pr: number; commit: string; files: readonly ChangedFile[]; hits: readonly AreaHit[]; stops: readonly Stop[] }` (`hits` are the triage hits)
- `interface Placed { part: PartKey; range: LineRange; commit: string; stopId: string; order: number }`. `order` counts hunks in reading order: layers from the bottom, then stops, then hunks in a stop.
- `interface CardMatch extends Placed { card: string; rule: string; label: MatchLabel; reason: string; side: HitSide; line: number; text: string }`. `text` is the matched line for the page; it is `""` for a whole-file match.
- `interface AreaMatch extends Placed { area: string }`
- `matchCards(layers: readonly MatchLayer[], pack: RulePack): CardMatch[]`: one per card, rule and part (its first line), sorted by `order`, then line, then rule id.
- `matchAreas(layers: readonly MatchLayer[]): AreaMatch[]`: one per area with a Confirmed or Likely hit, at its first hunk, sorted by `order`.

- [ ] **Step 1:** Write failing tests in `card-match.test.ts`:
  - an added-line and a removed-line hit get the part, `newRange`, commit, stop id, side, line and text of the hunk that holds them;
  - a whole-file hit attaches to the first hunk of the file only; a file with `patch: null` gives no match;
  - two hits of one rule in one hunk give one match with the first line; two rules of one card in one hunk give two;
  - `order` follows a two-layer stack bottom first, and a stop order that differs from the file order;
  - "never changes a depth": `triage` and `defaultStops` with the default pack give the same result before and after `matchCards` ran on the same input, and a pack whose card rule has area `auth` still leaves `matchAreas` empty when the triage hits are empty;
  - `matchAreas` ignores `Possible` hits.
- [ ] **Step 2:** Write `card-rules.test.ts` on `rules/cards.json`: copy all 66 `cases` from `.superpowers/card-samples/run.mjs` into an `it.each` table with the same path, line and expected `area:label` list. Add: 19 rules with distinct ids; 12 distinct areas; every rule id is hit by at least one line of the table; no `areaDepths`; no rule id is also in `rules/default.json`.
- [ ] **Step 3:** Run `pnpm test card-match card-rules plan-check`. Expected: `card-match` FAILS; `card-rules` and `plan-check` pass, because the rules exist already.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(core): card matches by hunk, apart from triage`.

### Task 4: State per card and counts from the record

**Files:** Create `packages/core/src/card-state.ts`, `card-state.test.ts`, `cards.fixtures.ts`. Modify core `index.ts`.

**Produces:**
- `interface HistoryEvent { folder: string; event: RecordEvent }`; `inTimeOrder(history: readonly HistoryEvent[]): HistoryEvent[]` (by `Date.parse(at)`, stable)
- `dayOf(at: string): string` (the first 10 characters: the local date that `localIso` wrote); `addDays(day: string, days: number): string`; `repoOf(unit: string): string` (lower case)
- `type GapDays = readonly [number, number]`
- `interface CardAnchor { folder: string; earlier: EarlierRef; on: string }`
- `interface CardState { card: string; stage: 0 | 1 | 2 | 3; anchor: CardAnchor | null; lastUnit: string | null; dueOn: string | null; skippedOn: string | null; skipsInRow: number; snoozedUntil: string | null }`
- `foldCards(history: readonly HistoryEvent[], gapDays: GapDays): ReadonlyMap<string, CardState>`
- `demotedRules(history, repo: string): ReadonlySet<string>`; `shippedNoAnswer(history, today: string, unit: string): ReadonlyMap<string, number>`; `promptsOn(history, today: string): number`; `areasAsked(history, repo: string): ReadonlySet<string>`

All take a history in time order. Units compare in lower case. The fold follows section 4 of the design:

1. `card_shown` with `view: "full"` at stage 0: stage 1, this part is the anchor, `lastUnit` is this unit, due on `dayOf(at) + gapDays[0]`. At any other stage: no change, but the card counts as opened in that unit.
2. `card_self_marked` counts only when all of this holds: `meeting` is `stage + 1` and is 2 or 3; `dayOf(at)` is on or after `dueOn`; the unit is not `lastUnit`; when the unit had a `prompt_offered` for this card, a `prompt_answered` for it came before the mark; the full card was not opened in this unit before that answer, or before the mark when there was no offer. Then all points ticked: stage + 1, `lastUnit` is this unit, due on `+ gapDays[1]`, or no due date at stage 3. One point missing: stage 1, `lastUnit` is this unit, due on `+ gapDays[0]`. The anchor never changes.
3. `prompt_answered` for a card sets `skipsInRow` to 0. `prompt_skipped` for a card sets `skippedOn` and adds 1; at 2 it sets `snoozedUntil` to the day + 14 and `skipsInRow` to 0.
4. `card_matched`, `card_guessed` and `card_not_applicable` change no state.

`demotedRules`: a showing is one unit in which a rule has a `card_shown`; it is "not applicable" when the unit also has a `card_not_applicable` for that rule. Showings are ordered by first event. A rule is demoted when at least 2 of its last 5 are "not applicable". `shippedNoAnswer`: units other than `unit` with a `card_matched` for the card, a `unit_closed` in the last 30 days, and no `prompt_answered` for that card. `promptsOn`: distinct units with a `prompt_offered` on that day.

- [ ] **Step 1:** Write failing tests:
  - each transition of the design's section 4 as one test, with stage, due date, anchor and `lastUnit`;
  - no change for: a self mark one day early; in the same unit as the last meeting; with the wrong meeting; after the full card was opened in that unit; with an offer that was never answered; at stage 3;
  - with no offer in the unit (written prompts off), a complete self mark raises the stage;
  - a gap keeps the first anchor, and the next complete comparison gives stage 2;
  - skip, answer, skip gives no snooze; skip, skip gives `snoozedUntil` 14 days after the second;
  - "counts local calendar days" (Review focus 4): meeting 1 at `2026-12-29T23:50:00-08:00` is due on `2027-01-01`, and a self mark at `2027-01-01T00:10:00+01:00` counts;
  - events of two folders, given out of order, fold the same as in order, and the anchor keeps its folder;
  - `demotedRules`: 2 of 5 demotes; 2 of the last 6 with the older one outside the last 5 does not; a glance and a full view in one unit are one showing; another repository is not affected;
  - `shippedNoAnswer`, `promptsOn` and `areasAsked`: one positive case and one case per condition that excludes; an area skipped in one unit counts as asked.
- [ ] **Step 2:** Run `pnpm test card-state`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): card state and counts from the record`.

### Task 5: Selection for one unit

**Files:** Create `packages/core/src/card-select.ts`, `card-select.test.ts`, `card-days.test.ts`. Modify `cards.fixtures.ts`, core `index.ts`.

**Produces:**
- `interface Teaching { teaching: boolean; promptCap: number; gapDays: GapDays; guess: boolean; activeCards: readonly string[] }`
- `type AskedPrompt = { prompt: "area"; area: string } | { prompt: "card"; card: string }`
- `interface ChosenCard { card: string; rule: string; meeting: CardMeeting; why: Exclude<CardWhy, "owner">; state: CardState | null; shipped: number }`: the unit's one open card, with the state and count as they were when it was chosen
- `chosenCard(history: readonly HistoryEvent[], own: readonly RecordEvent[], gapDays: GapDays): ChosenCard | null`: from the first `card_shown` in `own` whose `why` is not `owner`; state and count come from the events of `history` before that event. The caller passes the same event objects in both.
- `interface SelectionInput { now: string; unit: { id: string; folder: string; depth: Depth; matches: readonly CardMatch[]; asked: AskedPrompt | null; chosen: ChosenCard | null; notApplicable: readonly { card: string; rule: string }[]; opened: readonly string[] }; area: AreaMatch | null; cards: readonly Pick<Card, "id" | "wave">[]; states: ReadonlyMap<string, CardState>; shippedNoAnswer: ReadonlyMap<string, number>; promptsToday: number; demoted: ReadonlySet<string>; settings: Teaching }`. `area` is the due area, or the one this unit was already asked about. `unit.opened` holds the cards with a `card_shown` with `view: "full"` in this unit's own events.
- `interface OpenCard { match: CardMatch; meeting: CardMeeting; why: Exclude<CardWhy, "owner">; view: "glance" | "compare" | "closed"; reason: string; noQuestion: string | null; guess: boolean; asks: boolean }`; `interface CardLink { match: CardMatch; note: string | null }`; `interface Selection { area: AreaMatch | null; open: OpenCard | null; links: readonly CardLink[] }`
- `selectForUnit(input: SelectionInput): Selection`; `causeText(match: CardMatch): string`

Order of work, on top of section 5 of the design:

1. Teaching off or Skim: empty. Standard: links only, also when a card was chosen earlier.
2. The slot is free when `promptCap > 0`, `promptsToday < promptCap` and `asked` is null. A given area takes it.
3. With `chosen`: the open card is the best remaining match of that card, same rule first. With no match left, or when that card and rule are in `notApplicable`, there is no open card and nothing takes its place. `asks` is true only when `asked` is this card.
4. Without `chosen`: candidates, tiers and tie-breaks as designed. A due card is no candidate in the unit of its last meeting, nor in a unit where its full card was already opened. It stays a link with the note `Due. Waits for a unit with a free question.` With `promptCap: 0` tier 1 stays, with `asks: false`.
5. `view`: meeting 1 is `glance`; meeting 2 is `compare` when the anchor's folder is this unit's folder, else `closed`; meeting 3 is `closed`.
6. Links: every other card with a match that is not marked "not applicable" here, one link per card, at its best match (not demoted, then Confirmed, Likely, Possible, then `order`).

Texts, exact. `{date}` is `YYYY-MM-DD`.

- cause: `Matched line {n}: {rule reason} ({label}, rule {id}).`; for a whole-file match `Matched file: {rule reason} ({label}, rule {id}).`
- reason: the three `Due:` and `New to you:` texts of the design. With `why: "due"` the date, path and PR are those of the anchor.
- `noQuestion`: the two texts of the design. Only for meeting 1 with no free slot, `guess` on and `promptCap` above 0; the area text wins.
- link note, first that applies: `Possible match only.` / `Not turned on. Add it to "activeCards" in the settings.` / `Three meetings recorded.` / `Rule {id} was marked not applicable in 2 of its last 5 showings in this repository, so it is a link here.` / `Skipped twice in a row. Not offered until {date}.` / `Skipped today.` / `Returns after {date}.` with the last day of the gap / `Due. Waits for a unit with a free question.` / null.

- [ ] **Step 1:** Write failing tests in `card-select.test.ts`:
  - each numbered rule above and each candidate exclusion, one test each;
  - each tie-break: earlier due date; higher count; Confirmed before Likely; earlier `order`; card id;
  - `shippedNoAnswer` of 1 gives `why: "new"`, of 2 gives `why: "shipped"`;
  - every exact text above, once, with `toBe`;
  - "keeps the chosen card" (Review focus 2): after the full card was opened (state now stage 1, in its gap) the result has the same card, meeting, `why` and `reason`; after a skip and after "not applicable" no other card is open;
  - a card opened as a link in this unit during its gap, now due, is not open: the next candidate is, or `open: null` without one, and the card takes no slot and keeps its link with the `Due.` note;
  - a chosen card whose match is gone after a push gives `open: null`;
  - `promptCap: 0`: no area taken by the caller, a due card is open with `asks: false` and `noQuestion: null`.
- [ ] **Step 2:** Write `card-days.test.ts`, one test per day of section 5: Monday 2026-12-21, Tuesday 2026-12-22, Thursday 2026-12-24, Friday 2027-01-01. A helper in `cards.fixtures.ts` holds the events of the days as literals, and each test folds all events before each unit. Assert for U1 to U11: area or none, open card, meeting, `why`, `view`, `guess`, `asks`, `noQuestion`, and the link notes; `promptsToday` before each unit; and the state after each day: card 1 due 2026-12-27 and card 5 due 2026-12-31 after Thursday, card 5 at stage 3 after Friday, card 3 still at stage 1 with one skip.
- [ ] **Step 3:** Run `pnpm test card-select card-days`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(core): one open card per unit, with the reason why now`.

### Task 6: Steps of the owner, and the view

**Files:** Create `packages/core/src/card-actions.ts`, `card-views.ts`, `card-steps.ts`, `card-steps.test.ts`. Modify `views.ts` (one import, `readonly cards?: CardsView` on `UnitView`), core `index.ts`.

**Produces:**
- `CardAction` (zod, strict, on `action`): `open_card { card }`; `guess { card, words: guessWords }`; `answer_area { area, words: ownerWords }`; `answer_card { card, words: ownerWords }`; `skip_area { area }`; `skip_card { card }`; `self_mark { card, ticked: string[] }`; `card_not_applicable { card }`.
- `type EarlierHunk = { state: "shown"; earlier: EarlierRef; text: string } | { state: "missing"; reason: EarlierMissing } | { state: "unread" }`
- `interface CardSituation { unit: string; own: readonly RecordEvent[]; cards: ReadonlyMap<string, Card>; matches: readonly CardMatch[]; selection: Selection; states: ReadonlyMap<string, CardState>; earlier: EarlierHunk | null }`. `earlier` is null unless the open card is in meeting 2.
- `matchedEvents(situation: CardSituation, at: string): RecordEvent[]`; `offerEvents(situation: CardSituation, shown: readonly PartKey[], at: string): RecordEvent[]`; `stepEvents(situation: CardSituation, action: CardAction, at: string): { ok: true; events: RecordEvent[] } | { ok: false }`; `cardsView(situation: CardSituation): CardsView`
- `card-views.ts`: `CardText { problem; notWhen; check: readonly CardBlock[]; apply: string; points: readonly CardPoint[]; sources: readonly CardSource[] }`; `CardMatchView { card; title; glance; draft: boolean; cause; path; side: HitSide; line: number; text: string }`; `CardLinkView extends CardMatchView { note: string | null; full: CardText | null }`; `OpenCardView extends CardMatchView { part: PartKey; meeting: CardMeeting; reason: string; noQuestion: string | null; guess: boolean; view: "glance" | "compare" | "closed"; question: string; asks: boolean; state: "open" | "answered" | "marked" | "skipped"; points: readonly CardPoint[] | null; earlier: { state: "shown"; path: string; pr: number; commit: string; text: string } | { state: "missing"; reason: EarlierMissing } | { state: "unread" } | null; full: CardText | null; outcome: string | null }`; `AreaQuestionView { area: string; part: PartKey; state: "open" | "answered" | "skipped" }`; `CardsView { area: AreaQuestionView | null; open: OpenCardView | null; links: readonly CardLinkView[] }`

Behavior:

- `matchedEvents`: one `card_matched` per card and part with a Confirmed or Likely match whose card is loaded, Confirmed first, none that `own` already has.
- `offerEvents`: for the shown parts only. The area question gives `prompt_offered` once per unit. The open card gives `card_shown` with its view once per unit, and `prompt_offered` when it takes the slot. A meeting 2 with `earlier.state` `missing` is recorded with view `closed`. With `unread`: nothing for that card.
- `open_card`: any match of the unit, also a link and a Possible match. Gives `card_shown` with `view: "full"`, once per unit and card. `why` is the reason of the open card, or `owner` for a link; for a link `meeting` is `min(stage + 1, 3)`.
- `guess`: only with `guess: true` and no guess yet. Gives `card_guessed` and then the full card, so one click does both.
- `answer_*` and `skip_*`: only after the offer and before an answer or a skip. `skip_card` is also allowed for meeting 2 or 3 with `asks: false`. An answer to meeting 2 carries `earlier` when it was shown, else `earlierMissing`; any other answer has null for both.
- `self_mark`: meeting 2 or 3, after the answer, or with `asks: false` straight after the card was shown; once per unit; every ticked id is a point of the card. `points` holds all points. With a point missing it also gives the full card.
- `card_not_applicable`: any match of the unit, with the rule of the shown match.
- All others: `{ ok: false }`. An `open_card` for a card already open in this unit is `{ ok: true, events: [] }`.
- `cardsView`: `question` is the title in meeting 1, `What do these two changes share?` in meeting 2 with the earlier hunk shown, else the card's `apply`. `points` is null before the answer when `asks` is true. `full` is null until the full card was opened in this unit. `draft` is a boolean, so a response has no status word. `outcome` after a mark or a skip, exact: `Meeting {m} of 3 recorded. Returns after {date}.` / `Three meetings recorded.` / `A point is missing, so the card is open. Returns after {date}.` / `Recorded. The card was opened before the answer, so its next meeting stays the same.` / `Skip recorded.` / `Skip recorded. Skipped twice in a row, so it is not offered until {date}.`

- [ ] **Step 1:** Write failing tests:
  - every event that any function returns parses with `RecordEvent`, and no event contains the matched line, the hunk text or the earlier text of the fixture;
  - each behavior above: one accepted case with the exact events, and each refusal;
  - "the points stay closed until the answer": before the answer the JSON of `cardsView` contains no point text, no problem text and, in meeting 3, no glance (the glance is `""` there), but it has the apply question;
  - the words of a guess and of an answer are in no field of `cardsView`;
  - one full run per meeting through `offerEvents`, `stepEvents` and `foldCards`: stage 1, stage 2, stage 3; and a run with a missing point that ends at stage 1 with the full card in the view;
  - `cardsView` for a unit with teaching off or Skim is `{ area: null, open: null, links: [] }`.
- [ ] **Step 2:** Run `pnpm test card-steps`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): card steps as events and the card view`.

### Task 7: Settings, cards folder, private card rules, all record folders

**Files:** Create `packages/cli/src/teaching-settings.ts`, `teaching-settings.test.ts`, `card-store.ts`, `card-store.test.ts`, `all-records.ts`, `all-records.test.ts`. Modify `settings.ts`, `rule-packs.ts`, `today.ts`.

**Produces:**
- `teaching-settings.ts`: `teachingFields`, a record of optional zod fields: `preset` (`ship`, `learn`, `study`), `teaching: "on" | "off"`, `promptCap` (integer 0 to 10), `gapDays` (two integers from 1 to 365), `guess: "on" | "off"`, `activeCards` (list of non-blank strings); `teachingOf(settings: Settings): Teaching`.
- `settings.ts`: `...teachingFields` inside `settingsShape`, nothing else. No field has a zod default, so the result for a missing file stays `{ dailyMinutes: 60, recordDirs: {} }`.
- `rule-packs.ts`: `readCardPack(): Promise<RulePack>` reads `rules/cards.json`; `packLoader(base: RulePack, configDir: string, own?: { folder: string; what: string }): PackLoader` with today's values as default; `cardPackLoader(base: RulePack, configDir: string): PackLoader` reads `<config>/card-rules/<owner>__<repo>.json`, named "a private card rules file" in errors.
- `card-store.ts`: `CARDS_DIR: string`, the `cards/` folder of the tool; `readCards(dir: string): Promise<ReadonlyMap<string, Card>>`. Reads `*.md` in name order. A missing or empty folder gives an empty map. A bad file, or an id that is not the file name, throws a `UserError` of one line with the file name and the problem.
- `all-records.ts`: `recordFolders(settings: Settings): string[]` (resolved, distinct; moved out of `today.ts`); `readAllRecords(settings: Settings): Promise<{ folder: string; records: RecordFile[] }[]>`.

| preset | teaching | promptCap | gapDays | guess |
|---|---|---|---|---|
| `ship` | off | 0 | 3, 7 | off |
| `learn` (default) | on | 2 | 3, 7 | on |
| `study` | on | 4 | 3, 7 | on |

A setting that is present wins over the preset.

- [ ] **Step 1:** Write failing tests:
  - the table; `{ preset: "study", promptCap: 1 }` gives 1 and the rest of `study`; `{ preset: "ship", teaching: "on" }` gives teaching on with cap 0;
  - refused with the field name on one line: `promptCap: -1`, `gapDays: [3]`, `gapDays: [0, 7]`, `guess: true`, `preset: "fast"`; and the floors `recordSkips`, `readOnly`, `verdict`, `modelLabel` as unknown keys;
  - `readCards` on `fixtures/cards` gives 4 cards; a missing folder gives 0; a bad file and a wrong id are named; a `README.txt` is ignored;
  - "every shipped card is valid": `readCards(CARDS_DIR)` resolves and each id is an area of `readCardPack()`. It passes with no folder and checks the 12 files when they arrive;
  - `cardPackLoader`: a private file replaces a rule by id, for its own repository only, and leaves the triage pack of that repository as it was; a bad file names no repository;
  - `readAllRecords`: two repositories with one folder read it once; a folder that does not exist gives no records; a broken line in any folder is named.
- [ ] **Step 2:** Run `pnpm test teaching-settings card-store all-records`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS, with `settings.test.ts`, `today.test.ts` and `tune.test.ts` unchanged.
- [ ] **Step 5:** Commit: `feat(cli): teaching settings, card files, private card rules`.

### Task 8: The earlier hunk by its commit

**Files:** Modify `packages/cli/src/gh.ts`, `fixtures-runner.ts`. Create `packages/cli/src/earlier-hunk.test.ts`.

**Produces:** `loadHunkAt(run: Runner, ref: PrRef, commit: string, part: HunkKey): Promise<string | null>`

It reads `repos/{o}/{r}/pulls/{n}` for `base.sha` with its own small schema, so `pullSchema` and its fakes stay. Then it reads `repos/{o}/{r}/compare/{base.sha}...{commit}` with `files` as in `filesSchema`, and gives the `hunkTexts` entry whose `parseFile` hunk has the same path, content hash and occurrence. It gives null when `commit` is not 7 to 64 lower-case hex digits (no call is made), when either answer is HTTP 404 or 422, or when no hunk has that key. Any other failure is a `GhError`, as today. The three-dot compare starts at the merge base, so a merged or rebased PR still gives the PR's own change.

`fixtures-runner.ts`: `base.sha` in the pull answer (40 zeros), and the path `/repos/{o}/{r}/compare/{base}...{head}`, which answers `{ files }` of the PR in that repository whose `headSha` is `head`, else 404.

- [ ] **Step 1:** Write failing tests:
  - through `servePrs`, the text of a fixture hunk comes back equal to its `hunkTexts` entry; for a hunk that occurs twice the right occurrence is given;
  - null for: an unknown commit; an HTTP 422 answer; a commit that has the path with other content; the commit `main...x/../y` with no call made;
  - HTTP 500 rejects with `GhError` kind `other`, HTTP 401 with kind `auth`;
  - the calls are exactly two, both `api --method GET`, and `ghRunner` accepts both with `execFile` mocked as in `gh.test.ts`; `ghRunner` refuses the compare path with a branch name that holds `:` or `{`, with `--method POST`, and with an extra argument. The guard's two patterns are unchanged in the diff.
- [ ] **Step 2:** Run `pnpm test earlier-hunk`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(cli): read an earlier hunk by its commit`.

### Task 9: Cards on the workbench and the server

**Files:** Create `packages/cli/src/card-matches.ts`, `unit-cards.ts`, `unit-cards.test.ts`, `fixtures/meetings/prs/first-catch.json`, `second-catch.json`. Modify `workbench.ts`, `server.ts`, `server.test.ts` (one row in its `API` table), `fixtures/README.md`.

**Produces:**
- `card-matches.ts`: `matchLayers(triaged: TriagedUnit): MatchLayer[]`, with stops from `defaultStops(hunks, triage.hits, pack.areaDepths)`, as `unit-view.ts` builds them.
- `unit-cards.ts`: `interface CardDesk { at(triaged: TriagedUnit, depth: Depth, dir: string): Promise<CardSituation | null> }`; `createCardDesk(options: { run: Runner; configDir: string; cardsDir: string; now: () => Date }): CardDesk`. Null when teaching is off.
- `workbench.ts`: `WorkbenchOptions` gets `readonly cardsDir?: string` (default `CARDS_DIR`); `Workbench` gets `cardAct(ref: PrRef, action: CardAction): Promise<UnitView>`.
- `server.ts`: `POST /api/unit/cards` with the strict body `{ ref, action: CardAction }`, through the same media type, size and token checks.

Desk, on each call: read settings, cards, card pack and all record folders; build the history in time order; take this unit's own events from that same read, in the folder `resolve(dir)`, with `findRecords`, and use the unit id of that record as `recordOf` does (folders compare only after `resolve`, so `~/x/` and `~/x` are one folder); take `asked` from its first `prompt_offered` and `opened` from its `card_shown` events with `view: "full"`; `area` is the asked area, or with `promptCap` above 0 the first of `matchAreas` that `areasAsked` lacks; drop matches whose card is not loaded; call `chosenCard` and `selectForUnit`. When the open card is in meeting 2 and not yet marked or skipped, load the earlier hunk: anchor in another folder gives `missing: other_folder` with no call; null gives `missing: commit_gone`; a `GhError` of kind `other` gives `unread`; kinds `auth` and `missing` throw. A loaded or gone hunk is kept in memory for the life of the process; `unread` is not.

Workbench, kept small: `unit`, `act` and `cardAct` add `cards: cardsView(situation)` to the view they return, from a situation read after the write. In `act`, `opened` also appends `matchedEvents`, and `shown` also appends `offerEvents` for the parts of that stop, in the same `appendEvents` call. `cardAct` takes its turn in the same queue as `act`, checks the head SHA of the PR that holds the card's or the area's part as a mark does, and refuses with a `UserError`: `PART_CHANGED` when that part is gone, else `This card cannot take that step now. Reload the page.`

Fixtures: two invented open PRs in `octo/widgets`, numbers 21 and 22, base `main`, distinct branches, 40-digit hex SHAs. One changes `src/auth/login.ts`, the other `src/auth/logout.ts`; each adds one empty `catch` with different code around it. Both rate Deep. They are not in `fixtures/prs/`, so existing counts stay.

- [ ] **Step 1:** Write the fixtures. Write failing tests in `unit-cards.test.ts` with `fixtures/cards`, `servePrs` and a clock that the test moves:
  - meeting 1: `unit(21)` writes nothing; `opened` adds `card_matched`; `shown` of the stop adds `card_shown` with `glance` and `prompt_offered` with area `auth`; the open card has no guess field and names the area; `open_card` adds the full card; a second `shown` and a second `open_card` add nothing;
  - meeting 2 four days later on 22: `earlier.text` is the hunk of 21; the points are absent before `answer_card` and present after it; the answer event has `earlier` with the commit of 21; `self_mark` with all points gives stage 2 in the next view;
  - with `areasAsked` empty and `promptCap: 1`, the second unit opened that day gets `today's 1 are used` and no prompt event (Review focus 6); opened in two views at the same time, only the one shown first has a `prompt_offered`;
  - "says why there is no earlier change" (Review focus 3): commit unknown gives `commit_gone` and the apply question; the anchor in another record folder gives `other_folder`, makes no compare call, and no file in this folder contains the other repository's name or path; HTTP 500 on compare gives `unread`, the unit still opens, no card event is written by `shown`, and the next call reads it again;
  - a push that removes the matched line: `cardAct` is refused and nothing is written;
  - `overrides` to Standard give links only, to Skim nothing; `teaching: "off"` gives no `cards` field and no card event;
  - two repositories whose settings write one folder in two ways (`x` and `x/`) count as the same folder, so meeting 2 compares;
  - an empty and a missing cards folder: the unit opens, marks and closes, and the area question still works;
  - private card rules in `<config>/card-rules/` change the match and leave `depth`, `ruleDepth`, `timeBand` and `stops` equal to those with teaching off;
  - after the full run, no line of the hunks of 21 and 22 of 12 characters or more is in any file under the config folder;
  - over HTTP: the new route answers 200, 401 without the token, 400 for an unknown field, 409 for a refused step, and the response shows the owner's saved words back.
- [ ] **Step 2:** Run `pnpm test unit-cards server`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck && pnpm e2e`. Expected: PASS, with `unit.test.ts`, `workbench.test.ts` and `served.e2e.ts` unchanged.
- [ ] **Step 5:** Commit: `feat(cli): cards on the unit, with the earlier change beside the new one`.

### Task 10: `today`, `tune` and the hidden options

**Files:** Modify `packages/cli/src/today.ts`, `today.test.ts` (new tests only), `tune.ts`, `clock.ts`, `clock.test.ts`, `args.ts`, `args.test.ts`, `main.ts`. Create `packages/cli/src/tune-cards.ts`, `tune-cards.test.ts`.

**Produces:**
- `today.ts`: `promptCompleted` is true when any record folder has a `prompt_answered` whose `dayOf(at)` is the date.
- `tune-cards.ts`: `cardLines(units: readonly TriagedUnit[], packFor: PackLoader, cardIds: readonly string[]): Promise<string[]>`. `cardIds` are the areas of `rules/cards.json`, so an area of a private pack is never printed.
- `clock.ts`: `clockFrom(start?: string): () => Date`: real time, or `start` plus the time that passed since the call.
- `args.ts`: hidden flags `--now <ISO time>` on `open` and `today` and `--cards <folder>` on `open`, as `readonly now?: string` and `readonly cards?: string` on those commands. An invalid time gives null. `USAGE` does not name them.

The `tune` block stands before "Top rules by hits:", because an existing test reads everything after that title:

```
Cards (units matched, most units in 30 days):
  errors-swallowed-failure  12  5  returns
  retry-which-errors  1  1  does not return
```

A unit counts once per card, for Confirmed and Likely matches that `matchCards` can place. Its date is the oldest `createdAt` of its PRs. "returns" means 2 or more units whose first and last date are at most 30 days apart. Cards are in the order of `rules/cards.json`, zeros included.

- [ ] **Step 1:** Write failing tests:
  - `today`: an area answer today gives true; an answer yesterday, an offer, a skip and a guess today give false; the answer may be in the second folder;
  - `tune`: on the public fixtures all 12 cards are `0  0  does not return`; two units 30 days apart return, 31 days apart do not; a stack that matches in both layers is one unit; a `Possible` match does not count; a private card rule counts under its card and its own area is not printed; a bad private card file exits 2 before any PR is read and names no repository; the block holds no path, title, branch or repository;
  - `clockFrom("2026-12-21T10:00:00Z")()` is that time or up to a second later and never goes back;
  - `parseCommand` reads both flags, refuses `--now yesterday` and `queue --now ...`, and `USAGE` has neither.
- [ ] **Step 2:** Run `pnpm test today tune clock args`. Expected: FAIL.
- [ ] **Step 3:** Implement. `main.ts` passes the clock and `cardsDir` to `createWorkbench`, and the clock to `runToday`.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS, with every earlier `tune` test unchanged.
- [ ] **Step 5:** Commit: `feat(cli): prompt of the day in today, card counts in tune`.

### Task 11: Cards on the page

**Files:** Create `packages/web/src/card-text.tsx`, `card-panel.tsx`, `area-question.tsx`, `card-links.tsx`, `stop-cards.tsx`, `cards.fixtures.ts`, `cards.test.tsx`. Modify `api.ts`, `api.test.ts` (new test only), `unit-screen.tsx`, `layer-section.tsx`, `stop-section.tsx`, `style.css`, and the two fake `Api` objects in `unit-screen.test.tsx` and `queue-screen.test.tsx` (one line each, for the type).

**Produces:**
- `Api.cardAct(id: string, action: CardAction): Promise<UnitView>`, a POST to `/api/unit/cards`
- `type OnCard = (action: CardAction) => Promise<boolean>`, true when the server took it
- `CardTextView({ text }: { text: CardText })`, `CardPanel({ card, newText, busy, onCard })` (`newText` is the text of the current hunk), `AreaQuestion({ question, busy, onCard })`, `CardLinks({ links, busy, onCard })`, `StopCards({ cards, stop, busy, onCard })`
- `StopSection` gets `children?: ReactNode`, shown above the hunks while the stop is open. `LayerSection` gets `cardsAt?: (stop: StopView) => ReactNode`. `UnitScreen` fills it with `StopCards`, which shows the area question and the panel only at the stop that holds their part, and puts `CardLinks` after the layers.

The page:
- **Panel, all meetings:** a region labelled by the card's title question; `Draft: not yet read and approved by you` when `draft`; the cause; the matched line in a `code` element, when there is one; the reason; `noQuestion`; "Not applicable here" as one button; `outcome` in a `role="status"`.
- **Meeting 1:** the glance. With `guess`: a one-line field labelled "Your guess (optional)" and "Save and open the card". Always "Open the card".
- **Meeting 2:** the earlier hunk and the new hunk as two `DiffText`, side by side when wide and stacked when narrow, headed with path, PR and commit. Missing, exact: `The earlier change is no longer available from GitHub.`, `The earlier change is in another record folder, so it is not shown here.`, `The earlier change could not be read now. Reload the page to try again.` With the last one there is no field and no points.
- **Meetings 2 and 3:** the question as the label of a text area, "Save the answer", "Skip". With `asks: false` there is no text area and a button "Show the points" instead. Then a `fieldset` with one checkbox per point, none ticked, with the legend "Which points did your answer cover?" (with `asks: false`: "Which points did you think of?") and "Save the points". "Open the card" stays available and says before the answer that this meeting will then not count.
- **Area question:** heading `What is this part for?`, the area name, a text field labelled with the same words, "Save the answer", "Skip". Afterwards `Answer recorded.` or `Skip recorded.`
- **Links:** one button "Other cards that match ({n})", closed at first, with `aria-expanded`. Each entry: title, cause, note, "Open the card", and the full card under it once opened.
- **Full card:** the three sections with the design's headings, the apply question, the points as a list, and sources as links with `target="_blank"` and `rel="noreferrer"`. `CardBlock` becomes React elements only; no `dangerouslySetInnerHTML`. Every string goes through `showBidi`.
- A field keeps its text when the server refuses and is empty after success. Nothing is kept in browser storage. No keyboard trap: native buttons, fields and forms only.

- [ ] **Step 1:** Write failing tests in `cards.test.tsx` through `UnitScreen` with a fake `Api`:
  - each meeting: the texts above, and the exact action that each control sends, also with the keyboard alone (Tab, Space, Enter);
  - guess, "Not applicable here" and "Skip" send one action with one click; there is no "Skip" in meeting 1;
  - each input, text area and checkbox has an accessible name; each section with a card is a region with a name;
  - before the answer no point is on the page; afterwards one unticked checkbox per point, and the sent `ticked` list equals the ticked ones;
  - the three missing texts; `unread` shows no field;
  - `asks: false` has no text area, and shows the points after one click with no request;
  - the draft label only for a draft card;
  - links closed at first, with their number; opening one sends `open_card`;
  - "renders text as text" (Review focus 5): `<img src=x onerror=alert(1)>` in a matched line, an earlier hunk and a card block makes no `img` element; a right-to-left override shows as `\u202E`;
  - a refused step keeps the typed text and shows the message; a taken step empties the field;
  - a view without `cards`, and one with an empty `CardsView`, render as today: the existing tests of `unit-screen.test.tsx` pass with only the fake extended;
  - `document.body.textContent` never matches `/learned|LGTM|\d\s*%/i` in any state.
- [ ] **Step 2:** Run `pnpm test cards.test api`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck && pnpm e2e`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(web): cards, comparison and self-check on the unit page`.

### Task 12: Two meetings with the built tool

**Files:** Create `packages/cli/src/cards.e2e.ts`. Fix in the files of earlier tasks only what this test shows to be wrong.

**Uses:** the built `packages/cli/dist/main.js`, `--fixtures fixtures/meetings`, `--cards fixtures/cards`, `--now`, a temporary config folder, and a fake `gh` on `PATH` that leaves a marker file, as in `served.e2e.ts`. Move the shared start and request helpers of `served.e2e.ts` into `packages/cli/src/served.fixtures.ts`; its assertions stay the same.

- [ ] **Step 1:** Write the test. Times are built from local parts, so it passes in any time zone.
  - **Day 1, 2026-12-21 10:00.** Start `open octo/widgets#21`. Load the unit, send `opened` and `shown`. The area question `auth` and the glance of `errors-swallowed-failure` are there, with the cause and `New to you: first match in reading order.` Answer the area, open the card. Mark the hunks and close as `can_explain`. Stop the process.
  - **Day 5, 2026-12-25 10:00.** Start a new process on `octo/widgets#22`. The card is in meeting 2 with `Due: you read this card on 2026-12-21 at src/auth/login.ts (#21). Meeting 2 of 3.`; the earlier text is the hunk of 21 and the current hunk is there too; no point text is in the response. Answer, then tick all points: the outcome is `Meeting 2 of 3 recorded. Returns after 2026-12-31.`
  - `today --now` for day 5 gives `promptCompleted: true`; for day 6 it gives false.
  - The two record files hold the owner's words, the event types of both meetings in order, and no changed line of the two PRs. No file in the config folder except the records and their Markdown pages was written.
  - Every response and record is free of `/\bLGTM\b|\blearned\b|\d\s*%/i`. The fake `gh` was never called.
  - The built page's script holds none of the YAML parser: it does not contain `Alias resolution is disabled`.
- [ ] **Step 2:** Run `pnpm e2e`. If it fails, find the cause, add the missing unit test in the task's own test file, then fix it.
- [ ] **Step 3:** Run `pnpm test && pnpm typecheck && pnpm e2e`. Expected: PASS.
- [ ] **Step 4:** Check the diff of the whole step: no code comment, nothing under `cards/`, `reports/` or `research_notes/`, no edit in `actions.ts` or `unit-view.ts`, `READ_PATH` and `DOT_SEGMENT` unchanged.
- [ ] **Step 5:** Commit: `test: two card meetings with the built tool`.

---

## Rulings

Choices this plan makes where the design leaves one open. The owner can change them.

1. `deriveState` and `partStatus` skip card events by type. The design's claim that they already have no effect is wrong for the current code.
2. Gaps, the 14 days and the 30 days count local calendar dates as written in the record, not hours.
3. `Returns after {date}` names the last day of the gap, so the sentence is true on the day the card returns.
4. The anchor stays the first hunk, also after a gap. The design says later openings have no effect.
5. "Card not opened before the answer" is checked in the same unit only.
6. A due card is not offered in the unit of its last meeting, nor in a unit where its full card was already opened, because a self mark there could not count.
7. A unit's open card is fixed by its first `card_shown`. Later draws use the state and count from that moment. A skip or "not applicable" does not bring another card into the unit.
8. With `promptCap: 0` there is no area question and no guess field. Meetings 2 and 3 show with "Show the points", and a complete self mark counts without an answer.
9. Links show one entry per card, at its best match.
10. Opening a link counts as a showing for rule demotion. This gives a demoted rule a way back.
11. A whole-file match prints `Matched file:` instead of `Matched line 0:`.
12. A hunk that cannot be found again at a commit GitHub still has is recorded as `commit_gone`, and the page says "no longer available". A passing GitHub failure is neither recorded nor offered.
13. For `other_folder`, `earlier` is null, so no fact about one repository enters another folder's record. The page itself still prints the anchor's path in the reason.
14. The earlier hunk comes from a three-dot compare with the PR's base SHA. The commit endpoint would show only that commit's own change. The guard is not extended.
15. Card steps have their own action type and route, so `UnitAction` and `actions.ts` stay as they are for step 5.
16. Presets: `ship` is teaching off and cap 0; `study` is cap 4. `promptCap` goes up to 10.
17. Private card rules live in `<config>/card-rules/`, apart from `<config>/rules/`.
18. A broken card file stops the tool with its name, as a broken rule file does.
19. `card_matched` is recorded at every depth when teaching is on, and only for cards that are loaded.
20. An answer may have several lines, up to 4000 characters. A guess is one line, up to 500.
21. `tune` prints only the card ids of the tool's own pack.
22. `--cards` and `--now` are hidden options for tests. With `--fixtures` alone, the tool's own cards are used.

## Merging with step 5

- `workbench.ts`: both branches wrap the result of `buildUnitView`. Apply `withGuide` first, then add `cards`.
- Step 5's `guide_shown` also puts hunks on the screen. After the merge it must append `offerEvents` for the parts of that model stop, as `shown` does. Otherwise a card read in the model order is never offered. Add one test for it.
- The page shows cards in the stops of the fixed order. Whether they also show in the model order is for the owner to decide.
