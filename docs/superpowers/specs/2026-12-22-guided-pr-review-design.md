# Guided PR review tool: design

Date: 22 December 2026. Status: waiting for the owner's approval.
Lines marked **(call)** are choices the designer made where the owner did not decide. The owner can change them.

## Intent

An engineer who owns and approves many pull requests that coding agents wrote cannot read them all closely. The tool helps that person do three things:

1. Put the limited reading time on the changes that matter.
2. Know and keep a true record of what they read, explained and skipped.
3. Learn the engineering decisions behind the changes (system design, architecture, infrastructure, patterns, practices) while they review, and in a study mode.

The human stays in charge. The tool guides and teaches. It does not judge the code and it does not act on the PR.

## Goals

- For each unit of review: the touched risk areas with line reasons, a depth (Skim, Standard, Deep, Critical) with a time band, a reading order, and a list of what the tool did not check.
- A queue that fits a daily time budget and puts Critical units first.
- A private record tied to code content, which says "explained on this date, at this commit".
- Short concept cards, one decision each, shown at the place in the diff where the decision appears.
- A later question when the same decision returns, and a study mode.
- A core that works with no LLM. Model features are off by default for each repository.
- Useful for one person first. Open source later.

## Non-goals

- No approval, change request, merge, label or comment on a PR. The owner's words leave the tool only when the owner copies them.
- No list of AI findings and no bug hunting. Other tools do that.
- The tool keeps no architecture map. It can show what the owner's own command returns.
- No team dashboard, ranking of people or score of a person.
- No Chrome extension and no Linear integration in the first version.

## Anti-goals

The tool has failed, even if it works, when:

- It says or implies "safe", "LGTM" or "understands", or shows a risk percentage.
- It becomes a ritual on small PRs.
- A model output lowers a depth, a color or an order.
- The record claims more than what happened.
- A file in the reviewed repository can change what the tool shows.

## Constraints

- TypeScript, Node 22, pnpm workspace, Vitest, zod at the edges, React and Vite for the page.
- The owner writes the core types and two pure functions (triage, and the plan check that puts each hunk in exactly one place). Agents build the rest from those types.
- GitHub is read through a read-only wrapper around the `gh` CLI with fixed arguments. A test fails if a write call is possible. No clone. PR code is never run or checked out.
- Local server on 127.0.0.1 with a random port, a one-time token, Host and Origin checks and a strict content security policy. PR text and model text render as plain text.
- On work repositories: no LLM until the owner confirms the employer's policy. Records about work PRs stay with work material. Facts about a work repository never go into this project's files.
- Card text is original, with links to sources. Share-alike and non-commercial sources are link only.
- About 4 to 6 hours of the owner's time each week.

## Approaches

| Approach | For | Against |
|---|---|---|
| A. Local command plus local web page | Works on any repository, no store review, full control of rendering, easy to test | A second window beside GitHub |
| B. Browser extension beside the GitHub diff | In the place where review happens | Fragile against GitHub page changes, store review, harder security |
| C. Agent skill only | Fastest to make | Needs a model for everything, no fixed rules, no trusted record |

**Chosen: A.** The engine is a pure core, so it can move beside the GitHub diff later. Check after two weeks: if the page is opened on fewer than half of the Deep and Critical units, the engine moves to approach B.

## Decided behavior

### Units and triage
- A unit is one PR or one stack found from branch links. A stack has one depth (the highest of its layers), a reading order from the bottom layer up, and one record with a state per layer. A ticket key is only a queue label.
- Depth comes from fixed rules: auth, money, stored data, CI, public API, weakened tests and similar. Each reason cites lines. The owner can override a depth with one line of reason.
- A default rule pack, plus a private rule file per repository that lives in the owner's config folder, never in the reviewed repository. A `tune` command replays the rules on the owner's last 100 PRs, groups them into units, and prints the depth spread of the units. Target: about 1 unit in 10 Critical and 1 in 4 Deep.
- **(call) Which PRs count.** The queue and `tune` use PRs that the owner authored, is assigned to, or is asked to review. A PR that a bot account opened counts when the owner is the assignee or reviewer.
- A model may raise a depth with a cited line. It may never lower one.
- Each stop shows existing GitHub review threads, read only.
- A unit ends with exactly one of four states: "I can explain this", "I have open gaps", "I need another person", "shipped, not read closely". No type has an "approved" value. "I need another person" sends nothing: the owner asks that person.

### Queue and budget
- The owner sets minutes per work day (first value 60). The queue adds time bands and shows what fits.
- For a unit that does not fit: later, ask another person, or the end state "shipped, not read closely".

### Record
- One append-only event file per unit is the source of truth. A Markdown page is generated from it.
- Events: unit opened, stop shown, card shown, prompt offered, answered, self-marked, skipped, not applicable, depth overridden, unit closed with its end state. Each state on screen is computed from events. Whether a review changed the PR is not an event: it is computed from GitHub (commits after the owner's review).
- A reviewed part is identified by a content hash plus the commit. A rebase that changes no line does not reopen it. A changed part reopens.
- The record holds paths, SHAs, content hashes, line ranges, card ids and the owner's words. It holds no code. An earlier hunk is fetched again by its commit when it is shown. If the commit is gone, the tool says so and shows the card alone.
- Location is a setting per repository, with no default for a work repository.

### Friction
- Nothing extra on low-risk units. One written prompt on the highest-risk units. A cap of 2 written prompts per day, counted in units. A skip is always possible and always recorded.
- The first time a Deep or Critical unit touches an area, the tool asks one line: "what is this part for?". This is that unit's prompt and it counts in the daily cap. Low-risk units get no question.

### Teaching
- One card is one decision, for example "which errors to retry". A fixed rule links a card to changed lines. Match labels: Confirmed, Likely, Possible. A Possible match shows a link only.
- Card shape: a one-line glance, problem and solution, "does not apply when", what to check in this diff, an apply question, 2 to 4 required points, sources.
- Three meetings with a decision. First: an optional one-line guess, then the full card. Second: the earlier hunk beside the new hunk, with "what do they share?". Third: the card stays closed and the owner applies it.
- The owner compares the answer with the required points. No model grades it.
- At most one open card per unit.
- What to teach next is chosen from three signals: what the person works on, what has been shipping, and learning science (a gap before a return, recall before re-reading, comparison of two cases, less help over time). No fixed count per week.
- Public cases (real merged PRs in open-source repositories, fetched at view time) cover decisions that the owner's own PRs do not reach, such as CI and infrastructure.
- The list below names 12 topics. A broad topic such as error handling is split into its decisions when its cards are written in step 3.
- First 12 topics: expand-and-contract migrations, locks in schema changes, transactions and races, retries with backoff, idempotency, timeouts and deadlines, backward and forward compatibility, error handling, safe rollout and flags, authorization and tenant scoping, evals for prompt and tool-schema changes, what a test proves.
- The designer drafts each card and checks each statement. The owner reads and approves each card before it ships.
- Teaching behavior is customizable. A study mode exists.

### Model route (later, off by default)
- First route: the owner's own coding agent writes a guide file through a small skill, in a fresh session. Input is a hunk list. Output is JSON: stops, reasons, system context and one question. The tool checks that each hunk appears once and each cited line exists.
- Second route: the Claude API, for personal and public repositories only.
- Model text has its own label, never fills the owner's fields, and stays closed on Deep and Critical units until the owner writes or skips. A model points only to quoted lines that the tool checked. It never says why the author chose something.

## Calls on points the owner did not decide

- **(call) Settings and floors.** One settings file in the owner's config folder, with three presets: `ship` (triage and record only), `learn` (default) and `study` (more prompts). Settings: teaching on or off, prompt cap, gap days, guess step, daily minutes, active cards, own cards, record location, model route per repository. Floors that no setting can change: read only, no verdict words, no risk percentage, skips are recorded, model text is labeled, a model cannot lower anything, nothing in a reviewed repository changes the tool.
- **(call) Signals.** "Working on" means open PRs that the owner authored or is assigned. "Shipping" means units merged in the last 30 days. prg reads no local uncommitted work in the first version. The tool reads no tracker. The owner's command can.
- **(call) Selection rule, first version.** Candidates are cards with a Confirmed or Likely match in an open unit. Order: a card that is due for its next meeting (first seen 3 days or more ago) comes first, then a card for a decision that shipped often with no answer, then a new card. The tool prints the reason ("why this now") with each choice. No hidden score.
- **(call) Study mode, first version.** A third screen and a `study` command. A session takes about 10 minutes and has up to 5 items: due decisions on the owner's own shipped hunks first, with the card closed, then one new decision or one public case. Sessions are started by the owner, so they are outside the daily cap. A completed session counts as that day's practice.
- **(call) Licenses.** Code under MIT. Cards under CC BY 4.0. Each file says which license covers it. Adapted material keeps its notice and credit. The final choice is the owner's.
- **(call) Publishing.** The repository stays private for the first month of use and until the owner has checked the two points about employer policy and employment terms. Then it goes public.
- **(call) Test data and work repositories.** Tests and agent work use fixtures from public and personal repositories only. The owner runs `tune` on a work repository. Its output is counts only, and the owner decides what to share.
- **(call) The `today` output.** A `today` command prints one JSON line: the date, the units closed today by end state, and whether a written prompt or a study session was completed. The owner's other tools can read it as "practice done today".
- **(call) GitHub access.** The `gh` CLI with the user's own login, also for other users. The tool's code never handles a token.
- **(call) Name.** Working name `pr-review-guide`. Names with "Tour", "Dojo", "Quiz" or "Wiki" are avoided.

## Structure

```
packages/core   pure functions and types: units, triage, plan check, record events, card match, selection
packages/cli    gh wrapper, commands: queue, open, tune, study, today
packages/web    local page: queue, unit, study
cards/          one Markdown file per decision, CC BY 4.0
rules/          default rule pack
```

`core` has no I/O. `cli` owns all reads from GitHub and all writes to disk. `web` talks only to the local server.

## Build order

1. **Core and tune.** The owner's types, triage, plan check, stack detection, record events. `tune` prints the depth spread on the last 100 PRs. No page yet.
2. **Page and record.** Queue with budget, unit page with reading order and stops, end states, record, the `today` output. No written prompt yet.
3. **Cards in review.** The written prompt, if the paper test keeps it. The first 6 cards, then 12. The match rules, the three meetings, the selection rule.
4. **Study mode and cases.**
5. **Model route** through the owner's coding agent.

Each step is used on real PRs before the next one starts. The tool is changed from that use.

## Gates and measures

- Paper test: on every second one of the owner's next 8 agent PRs. If fewer than 3 of 4 are completed, the written prompt is cut and the tool keeps triage, cards and record.
- Month one measures: (1) the page is opened on at least half of Deep and Critical units by week 2; (2) depth is overridden on fewer than 1 unit in 5; (3) at least half of offered prompts are completed, or the written prompt goes; (4) each week the owner explains 3 random shipped units from memory and compares with the record; (5) the share of the owner's reviews that change the PR.

## Left to the builder

- File formats of events, cards, rules and settings, within the types.
- The exact rule patterns. Start with paths, file types and keywords on added lines with comments and strings masked. Use ast-grep for TypeScript where a keyword is too weak.
- Page layout.
- Which area gives which depth, the time-band formula and the order inside a PR. The first research report has a starting table. CI is Critical.
- A stop is a group of hunks that a rule made. Hunks that no rule placed go in a visible "not placed" group, so the plan check always accounts for every hunk.
- The content hash covers the path and the changed lines, without context lines or line numbers.
- Stack detection for merged PRs, whose base branch can change after the merge.
- The local server lives in `packages/cli`. Every repository needs a record location before its first record is written.

## Open, and not blocking step 1

- The exercise shape after the paper test.
- Gap lengths and session size beyond the first values above. They change from use.
- Where public cases come from, and who chooses them.
- The final name.

## Background

- `reports/Guided PR review tool research.md`
- `reports/Guided PR review tool concept teaching.md`
- `research_notes/Guided PR review tool concept teaching/tools_direct_read.md`
