# Core and Tune Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A command, `prg tune`, that reads the owner's last 100 PRs through `gh`, groups them into units, rates each unit with fixed rules and prints the depth spread.

**Architecture:** `packages/core` holds pure functions and types with no I/O. `packages/cli` owns every read from GitHub and every write to disk. The owner writes the core types and two pure functions (Tasks 2, 6 and 7). Agents build the other tasks against those types.

**Tech Stack:** TypeScript (strict), Node 22, pnpm workspace, Vitest, zod at the edges, `gh` CLI.

**Spec:** `docs/superpowers/specs/2026-12-22-guided-pr-review-design.md`

## Global Constraints

- Node 22, pnpm workspace, Vitest, zod only at the edges (gh output, files on disk).
- `core` imports nothing from Node and does no I/O.
- GitHub is read through one wrapper with fixed arguments. A test fails if a write call is possible. No clone. PR code is never run or checked out.
- No LLM call anywhere in this plan.
- Depths are exactly `Skim`, `Standard`, `Deep`, `Critical`. End states are exactly `can_explain`, `open_gaps`, `need_person`, `not_read_closely`. No type has an "approved" value.
- Rules live in `rules/` (default pack) and in the owner's config folder (private file per repository). Nothing is read from a reviewed repository.
- Test fixtures come from public or personal repositories only. No work repository data in this repository.
- No code comments except license headers and public API contracts.
- Local commits after each task are approved by the owner (2026-12-22). No remote, no push, no AI credit line in a commit message.

## Review Focus

1. A file with no patch text (binary, very large, or a pure rename): it must appear as a file with zero hunks and a "not checked" reason, not vanish. Test in Task 3.
2. A PR with more than 100 files or a diff that `gh` truncates: the unit must say "partly read" in its not-checked list. Test in Task 9.
3. A stack whose base branch was deleted or changed after merge, or a cycle in branch links: each PR must still land in exactly one unit. Test in Task 8.
4. A keyword inside a comment or a string: it must not raise a depth. Test in Task 4.
5. `gh` is missing or not logged in: `tune` must stop with one clear line and exit code 2, not a stack trace. Test in Task 10.

---

## File map

```
package.json, pnpm-workspace.yaml, tsconfig.base.json, vitest.config.ts
packages/core/src/types.ts          owner: all domain types
packages/core/src/diff.ts           unified patch -> Hunk[]
packages/core/src/hash.ts           content hash of a hunk
packages/core/src/mask.ts           blank out comments and strings
packages/core/src/rules.ts          rule format (zod) and matchRules
packages/core/src/triage.ts         owner: triage
packages/core/src/plan-check.ts     owner: planCheck
packages/core/src/units.ts          PRs -> units (stacks)
packages/core/src/record.ts         event schema and deriveState
packages/core/src/index.ts
packages/cli/src/gh.ts              read-only gh wrapper
packages/cli/src/tune.ts            tune command
packages/cli/src/main.ts            entry, bin "prg"
rules/default.json                  default rule pack
fixtures/                           public PR data for tests
```

### Task 1: Workspace

**Files:** Create the root files in the file map, `packages/core/package.json`, `packages/cli/package.json`, `packages/core/src/index.ts`, `packages/core/src/smoke.test.ts`.

**Interfaces:** Produces: `pnpm test` (Vitest, all packages), `pnpm typecheck` (`tsc -b`), package names `@prg/core` and `@prg/cli`, bin `prg`.

- [ ] **Step 1:** `git init`. Create the workspace with `"strict": true`, `"noUncheckedIndexedAccess": true`, `"exactOptionalPropertyTypes": true`, ES modules, Node 22 target.
- [ ] **Step 2:** Write `smoke.test.ts`: `expect(1 + 1).toBe(2)`.
- [ ] **Step 3:** Run `pnpm install && pnpm test && pnpm typecheck`. Expected: 1 test passes, no type errors.
- [ ] **Step 4:** Commit: `chore: workspace`.

### Task 2 (owner): Core types

**Files:** Create `packages/core/src/types.ts`.

The owner designs these types. Later tasks need the names below. The fields are the owner's choice, within these guarantees.

| Name | Must guarantee |
|---|---|
| `Depth` | Exactly the four depths, ordered, with a `maxDepth(a, b)` helper |
| `EndState` | Exactly the four end states |
| `PrRef` | owner, repo, number |
| `PrInfo` | `PrRef`, head and base branch names, head SHA, state, created and merged times, changed files |
| `ChangedFile` | path, previous path if renamed, status, patch text or `null` |
| `Hunk` | file path, old and new line ranges, added lines, removed lines, `contentHash` |
| `AreaHit` | area id, match label (`Confirmed`, `Likely`, `Possible`), file path, line number, rule id, reason text |
| `Triage` | depth, time band in minutes (low, high), hits, a list of "not checked" reasons |
| `Stop` | id, title, `HunkKey` (path plus content hash) entries in reading order |
| `PlanCheckResult` | ok, or the hunks that are missing and the hunks that appear twice |
| `Unit` | a single PR or a stack with layers from the bottom up; the type makes a stack with zero layers impossible |

- [x] **Step 1:** Done on 2026-12-22: the owner accepted the types in `packages/core/src/types.ts`. A stack has at least two layers. All later tasks use these names and fields as written in that file.
- [ ] **Step 2:** Run `pnpm typecheck`. Expected: no errors.
- [ ] **Step 3:** The plan author updates the signatures in Tasks 3 to 10 to the owner's names, then explains any difference before a change.

### Task 3: Diff parser and content hash

**Files:** Create `packages/core/src/diff.ts`, `hash.ts`, `diff.test.ts`, `hash.test.ts`, `fixtures/patches/*.patch`.

**Interfaces:** Consumes `ChangedFile`, `Hunk`. Produces `parseFile(file: ChangedFile): Hunk[]` (ranges are `LineRange { start, count }`) and `contentHash(path: string, added: readonly string[], removed: readonly string[]): ContentHash` (the only place that casts a string to `ContentHash`).

- [ ] **Step 1:** Write failing tests:
  - a patch with two `@@` headers gives 2 hunks with the right new-line ranges;
  - `patch: null` gives `[]`;
  - a "\ No newline at end of file" line is not an added or removed line;
  - `contentHash` is equal for the same changed lines at different line numbers and with different context lines;
  - `contentHash` differs when the path differs or one added line differs.
- [ ] **Step 2:** Run `pnpm test diff hash`. Expected: FAIL, functions not defined.
- [ ] **Step 3:** Implement. Hash input: path, then removed lines, then added lines, each line prefixed with `-` or `+`, joined with `\n`. Use SHA-256 from `@noble/hashes` (pure and synchronous, so `core` stays free of Node imports and of async code), as hex, first 16 characters.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): diff parser and content hash`.

### Task 4: Masking and rule matching

**Files:** Create `packages/core/src/mask.ts`, `rules.ts`, their tests, `rules/default.json`.

**Interfaces:** Consumes `Hunk`, `ChangedFile`, `AreaHit`. Produces `maskLine(line: string, ext: string): string`, `RulePack` (zod schema and type), `parseRulePack(json: unknown): RulePack`, `matchRules(files: ChangedFile[], hunks: Hunk[], pack: RulePack): AreaHit[]`.

Rule shape: `{ id, area, label, reason, paths?: string[] (globs), exts?: string[], addedLine?: string (regular expression), removedLine?: string }`. A rule with only `paths` or `exts` gives one hit per matching file at line 0. A rule with `addedLine` or `removedLine` tests masked lines and gives one hit per matching line.

- [ ] **Step 1:** Write failing tests:
  - `maskLine('const a = "retry" // retry', 'ts')` contains no `retry`; the code outside the string and comment is unchanged and the length is unchanged;
  - a rule `addedLine: "\\bretry\\b"` hits `await retry(fn)` and does not hit `// retry later` or `"retry"`;
  - a `paths: ["**/*.sql"]` rule hits a file `db/migrations/001.sql` with label from the rule;
  - `parseRulePack` rejects an unknown `label` and a rule with no matcher;
  - `rules/default.json` parses and holds at least one rule for each of these areas: `auth`, `money`, `stored-data`, `ci`, `public-api`, `tests-weakened`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Masking covers line comments and single-line strings for `ts tsx js jsx mjs cjs py go rs java sql`. An unknown extension is not masked and its line hits are downgraded to `Possible`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): masking, rule pack and matcher`.

### Task 5: Fixtures from public PRs

**Files:** Create `fixtures/prs/*.json` (6 public PRs, each as `PrInfo`), `fixtures/README.md` (source URL and license of each), `packages/core/src/fixtures.test.ts`.

- [ ] **Step 1:** Fetch 6 merged public PRs with `gh api` from repositories with a permissive license: one SQL migration, one CI workflow change, one auth change, one docs-only change, one PR with a renamed file, one two-PR stack.
- [ ] **Step 2:** Test: each fixture parses, and `parseFile` then `matchRules` runs on each without a throw; the docs-only fixture gives zero hits.
- [ ] **Step 3:** Run. Expected: PASS.
- [ ] **Step 4:** Commit: `test: public PR fixtures`.

### Task 6 (owner): Triage

**Files:** Create `packages/core/src/triage.ts`, `triage.test.ts`.

**Interfaces:** Consumes `AreaHit`, `ChangedFile`, `Hunk`, `Triage`. Produces `triage(files, hunks, hits): Triage`.

Values from the spec: CI is `Critical`. A hit with label `Possible` never raises a depth. A file with no patch adds a "not checked" reason. The time band grows with changed lines outside tests. The first research report (lines 59 to 80) has a starting table for area-to-depth and for the time band.

- [ ] **Step 1:** The owner writes the failing tests first: no hits gives `Skim`; one `Confirmed` CI hit gives `Critical`; only `Possible` hits give the same depth as no hits; a null-patch file appears in "not checked"; adding a hit never lowers the depth (property test over the fixtures).
- [ ] **Step 2:** The owner implements, runs the tests, and they pass.
- [ ] **Step 3:** Commit: `feat(core): triage`.

### Task 7 (owner): Plan check

**Files:** Create `packages/core/src/plan-check.ts`, `plan-check.test.ts`.

**Interfaces:** Consumes `Hunk`, `Stop`, `PlanCheckResult`. Produces `planCheck(hunks: Hunk[], stops: Stop[]): PlanCheckResult` and `defaultStops(hunks: Hunk[], hits: AreaHit[]): Stop[]`.

Guarantee: every hunk is in exactly one stop. `defaultStops` puts hunks that no rule placed in a stop with id `not-placed`.

- [ ] **Step 1:** The owner writes the failing tests: a complete plan is ok; a missing hunk is reported; a hunk in two stops is reported; two hunks with the same hash in different files are two hunks; `planCheck(h, defaultStops(h, hits))` is ok for every fixture.
- [ ] **Step 2:** The owner implements, runs the tests, and they pass.
- [ ] **Step 3:** Commit: `feat(core): plan check`.

### Task 8: Units and stacks

**Files:** Create `packages/core/src/units.ts`, `units.test.ts`.

**Interfaces:** Consumes `PrInfo`, `Unit`, `Triage`, `maxDepth`. Produces `groupUnits(prs: PrInfo[]): Unit[]` and `unitDepth(layers: Triage[]): Depth`.

A PR whose base branch is the head branch of another PR in the list, in the same repository, is the layer above it.

- [ ] **Step 1:** Write failing tests:
  - three PRs A (base `main`), B (base A's head), C (base B's head) give one stack with layers A, B, C;
  - two PRs on `main` give two single units;
  - two PRs with the same base head give two stacks that share the bottom PR only once: the second child starts its own unit;
  - a cycle (A on B, B on A) gives two single units;
  - a base branch that matches no PR gives a single unit;
  - every input PR is in exactly one unit (checked for each case);
  - `unitDepth` returns the highest depth of the layers.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): units and stacks`.

### Task 9: Read-only gh wrapper

**Files:** Create `packages/cli/src/gh.ts`, `gh.test.ts`.

**Interfaces:** Produces `type Runner = (args: readonly string[]) => Promise<{ code: number; stdout: string; stderr: string }>`, `listMyPrs(run: Runner, limit: number): Promise<PrRef[]>`, `loadPr(run: Runner, ref: PrRef): Promise<{ pr: PrInfo; partial: boolean }>`, `ghRunner: Runner`, and `GhError` with a `kind` of `missing`, `auth` or `other`.

Allowed argument shapes, and no others: `gh api --method GET <path>` where the path starts with `repos/` or `search/issues`, and `gh auth status`. `listMyPrs` uses four searches (author, assignee, review requested, reviewed by, each `is:pr`, sorted by created date) and removes duplicates.

- [ ] **Step 1:** Write failing tests with a fake `Runner`:
  - every call that `listMyPrs` and `loadPr` make matches the allowed shapes;
  - `ghRunner` throws before it starts a process when the arguments contain `--method POST`, `-X`, `-f`, `-F`, `--input`, `pr merge`, `pr review` or `pr comment`;
  - files are read with `per_page=100` and all pages; `partial` is true when GitHub reports more changed files than were returned;
  - the same PR from two searches appears once;
  - exit code 4 or "not logged in" on stderr gives `GhError` with kind `auth`; a spawn `ENOENT` gives kind `missing`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement with `execFile` (no shell). Parse every response with zod.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(cli): read-only gh wrapper`.

### Task 10: Record events

**Files:** Create `packages/core/src/record.ts`, `record.test.ts`.

**Interfaces:** Consumes `EndState`, `Depth`. Produces `RecordEvent` (zod schema and type, a union on `type`: `unit_opened`, `stop_shown`, `card_shown`, `prompt_offered`, `answered`, `self_marked`, `skipped`, `not_applicable`, `depth_overridden`, `unit_closed`), each with `at` (ISO time), `unit` id and `commit`; part events also carry `path`, `contentHash` and line range. Produces `deriveState(events: RecordEvent[], current: readonly PartKey[]): UnitState` with state per PR in `layers` (changed by the final review), where `UnitState` lists open parts, explained parts and the end state.

- [ ] **Step 1:** Write failing tests:
  - a part answered at hash H is "explained" while H is in `currentHashes`, and "reopened" when it is not;
  - the same hash at a new commit stays explained;
  - a `skipped` event is kept in the state and never removed by a later event;
  - `unit_closed` with `can_explain` while a part is reopened gives end state `null` (the unit is open again);
  - an event with an unknown `type` fails to parse;
  - no event schema has a field that can hold code (`grep` test on the schema keys: none of `patch`, `code`, `diff`, `lines`).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. No file I/O in this task.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): record events and derived state`.

### Task 11: The `tune` command

**Files:** Create `packages/cli/src/tune.ts`, `main.ts`, `tune.test.ts`.

**Interfaces:** Consumes everything above. Produces `runTune(run: Runner, opts: { limit: number; rules?: string }): Promise<{ exitCode: number; text: string }>` and the bin `prg tune [--limit 100] [--rules <file>]`.

Output: counts only. One line per depth with the number and share of units, the number of stacks, the number of units marked "partly read", and the 10 rule ids with the most hits. No repository name, no PR title, no path.

- [ ] **Step 1:** Write failing tests with a fake `Runner` that serves the fixtures:
  - the output lists the four depths and their shares add to 100%;
  - the two-PR stack fixture counts as one unit;
  - the output contains none of the fixture repository names, PR titles or file paths;
  - a `GhError` of kind `auth` or `missing` gives exit code 2 and one line of text;
  - `--rules` with a file that fails `parseRulePack` gives exit code 2 and names the bad rule id.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The private rule file is read from `~/.config/prg/rules/<owner>__<repo>.json` when it exists and is merged over the default pack by rule id.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: all pass.
- [ ] **Step 5:** Run `pnpm --filter @prg/cli exec prg tune --limit 20` against the owner's personal repositories. Expected: a depth table and exit code 0.
- [ ] **Step 6:** Commit: `feat(cli): tune`.

## After this plan

The owner runs `prg tune` on the real PR history, reads the spread against the target (about 1 unit in 10 Critical, 1 in 4 Deep), and changes rules. The plan for build step 2 (page and record) is written after that.
