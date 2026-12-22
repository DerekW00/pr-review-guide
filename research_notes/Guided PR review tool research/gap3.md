# Build, fork or contribute: source-level comparison of open-source guided review projects

Research date: 2026-12-22. "API" below means the GitHub REST API as read on that date. Source files were read at each repository's default branch (HEAD) on that date. No project was installed or run, so behaviour claims come from code, READMEs and store listings, not from testing.

Recommendation in one table (an inference, argued in the sections below):

| Project | Verdict | Why |
|---|---|---|
| Guided Review | Reuse or adapt its core (hunk inventory, plan validation, `.diff` fetch, ReviewHost split) | Apache-2.0, small, TypeScript, extension-first; no rating, chat or record |
| Plannotator | Borrow the guide prompt ideas and coverage rule; optionally depend on `@plannotator/core`; do not fork | Very large, fast-moving, local-app product, not a browser extension |
| stage-cli | Borrow the risk rubric, strict hunk coverage and "Other changes" design; do not build on it | MIT, but the company sunset its hosted product and the CLI has been quiet since September |
| PR Atlas | Closest competitor. Study it, consider contributing; borrow analyzer ideas | Apache-2.0 with a NOTICE; extension plus local CLI helper, risks and reading order; 1 maintainer, weeks old |
| PR Tour (GhaythFuad) | Borrow line anchoring and Viewed-checkbox handling; optionally read CodeTour as an input format | MIT, no LLM, tiny |
| houshuang/ai-pr-review | Read for validation and citation checking; do not copy code until a LICENSE file exists | README says MIT, repository has no license file |

## 1. Exact license, is the full source public, any proprietary parts

### Takeaway
All candidates have public source. Guided Review and PR Atlas are Apache-2.0, stage-cli and PR Tour are MIT, Plannotator is dual Apache-2.0 or MIT; houshuang/ai-pr-review says "MIT" in its README but ships no license file.

### Cited Findings
- Guided Review: Apache-2.0 (GitHub license detection, root `LICENSE` and `apps/cli/LICENSE`). The monorepo holds the extension, CLI, core, UI and website. README says there is no product backend and users bring their own LLM key. — [repo](https://github.com/nshntarora/guidedreview), [README](https://github.com/nshntarora/guidedreview/blob/main/README.md) (accessed 2026-12-22)
- Plannotator: dual "Apache 2.0 or MIT at your option", copyright 2025-2026 backnotprop; `LICENSE-APACHE` and `LICENSE-MIT` in root. — [README](https://github.com/backnotprop/plannotator/blob/main/README.md), [CONTRIBUTING](https://github.com/backnotprop/plannotator/blob/main/CONTRIBUTING.md) (accessed 2026-12-22)
- Plannotator's code review page says it is free under MIT / Apache-2.0 and names no paid tier; it shows a "Spaces soon" / workspaces link without describing it. — [plannotator.ai/code-review](https://plannotator.ai/code-review/) (accessed 2026-12-22, via a summarising fetch)
- stage-cli: MIT (`LICENSE`, package.json). — [repo](https://github.com/ReviewStage/stage-cli) (accessed 2026-12-22)
- Stage's hosted product was closed source relative to this and was sunset on 2026-07-31; the founders said the chapters experience continues in the free open-source CLI and skill. Announcement dated 2026-07-20. — [Stage is sunsetting](https://stagereview.app/blog/stage-is-sunsetting). Note: the marketing home page still shows pricing and no sunset notice — [stagereview.app](https://stagereview.app/)
- PR Atlas: Chrome Web Store listing says "Open source (Apache-2.0)" and links the repository; version 3.18.0, updated 2026-12-16, 10 users, 2 ratings. — [store listing](https://chromewebstore.google.com/detail/pr-atlas/dkhjlcnkihdmphcanbipoomphadcpilc), [repo](https://github.com/icevita/pr-atlas)
- PR Atlas has a `NOTICE` file (copyright 2026 Mykola Sedletskyi) asking redistributors to keep the attribution in a NOTICE file, documentation or an About/credits screen. — [NOTICE](https://github.com/icevita/pr-atlas/blob/main/NOTICE)
- "PR Tour" is ambiguous. The Chrome extension is GhaythFuad/pr-tour (MIT). Other same-named projects: 2018kguo/prtour (MIT, npm `prtour` 0.1.3, self-contained HTML tours), mattpollack/PrTour (GPL-3.0, Rust, created 2026-12-22), seastian/prtour.nvim (MIT). — [GhaythFuad/pr-tour](https://github.com/GhaythFuad/pr-tour), [2018kguo/prtour](https://github.com/2018kguo/prtour), [mattpollack/PrTour](https://github.com/mattpollack/PrTour)
- houshuang/ai-pr-review: README "License" section says MIT; the GitHub license endpoint returns 404, there is no LICENSE file in the tree, and package.json has no `license` field. — [README](https://github.com/houshuang/ai-pr-review/blob/main/README.md), [repo](https://github.com/houshuang/ai-pr-review) (accessed 2026-12-22)
- Apache-2.0 section 4 duties on redistribution: give recipients the license; mark modified files; keep copyright, patent, trademark and attribution notices in source form; carry the attribution notices of any NOTICE file. — [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) (text read from the verbatim copy in [pr-atlas LICENSE](https://github.com/icevita/pr-atlas/blob/main/LICENSE); license dated 2004, still current)
- MIT requires keeping the copyright and permission notice in copies or substantial portions. — [MIT, SPDX](https://spdx.org/licenses/MIT.html) (not re-fetched in this run)

### Inferences
- An Apache-2.0 or MIT new project can reuse code from Guided Review, Plannotator (pick either license), stage-cli, PR Atlas and PR Tour. Set up a `NOTICE`/third-party file from the first copied file.
- Do not copy GPL-3.0 code (mattpollack/PrTour) into a permissively licensed tool.
- Ask the houshuang author to add a LICENSE file before copying; a README line is weak grounds.

### Gaps
- Contributor license agreements: none seen in the files listed, but not exhaustively checked.
- Whether Plannotator's Inbox or workspace cloud features have closed server parts was not verified.

## 2. Activity and health

### Takeaway
Only Plannotator is large and clearly active with many outside contributors. Every other candidate is effectively a one- or two-person project.

### Cited Findings
- Guided Review: created 2026-07-19; 59 stars, 5 forks; releases v0.2.0 (2026-08-20) to v0.4.0 (2026-10-30); 149 commits since 2026-10-01 with the latest default-branch commit 2026-11-24; contributors nshntarora 584, dependabot 58, seanschneeweiss 3. — [repo](https://github.com/nshntarora/guidedreview), [releases](https://github.com/nshntarora/guidedreview/releases), [contributors](https://github.com/nshntarora/guidedreview/graphs/contributors)
- Guided Review outside PRs: seanschneeweiss PRs #107, #114, #120 were merged (opened September-October, merged October). Recent open owner PRs (#166-#182, November-December) are mostly documentation/guide pages. No CONTRIBUTING or roadmap file in the tree; no issues (non-PR) returned by the API. — [pulls](https://github.com/nshntarora/guidedreview/pulls)
- Plannotator: created 2025-12-28; 17,709 stars, 1,329 forks, 219 open issues and PRs; v0.29.52 released 2026-12-22, with several releases that day. Maintainer backnotprop dominates commits; the next contributor has 53. — [releases](https://github.com/backnotprop/plannotator/releases), [contributors](https://github.com/backnotprop/plannotator/graphs/contributors)
- Plannotator outside PRs (GitHub search, author not backnotprop): 608 merged, 308 closed unmerged, 70 open; all merged PRs total 4,480. CONTRIBUTING is short: fork, change, open PR; dual license inbound. No roadmap file seen. — [merged outside PRs](https://github.com/backnotprop/plannotator/pulls?q=is%3Apr+is%3Amerged+-author%3Abacknotprop)
- stage-cli: created 2026-04-26; 281 stars, 32 forks; last default-branch commit 2026-09-07 (v0.1.7 on npm, same day); no commits since 2026-10-01; no GitHub releases; contributors dastratakos 89, charleslpan 2, one other 1. Outside PRs #79 (2026-08-31), #82 (2026-10-02), #83 (2026-12-15) are open; issues such as GitLab support, deep linking and stale-chapter detection (2026-05-29) remain open. — [repo](https://github.com/ReviewStage/stage-cli), [pulls](https://github.com/ReviewStage/stage-cli/pulls), [npm](https://www.npmjs.com/package/stagereview)
- PR Atlas: repository created 2026-12-03; 1 star; 23 commits by one contributor; releases up to v3.18.0 (2026-12-17); 0 issues; all 8 PRs are the owner's. CONTRIBUTING welcomes PRs, asks for no build step, no runtime dependencies, a read-only agent and no new network destinations. — [repo](https://github.com/icevita/pr-atlas), [CONTRIBUTING](https://github.com/icevita/pr-atlas/blob/main/CONTRIBUTING.md)
- PR Tour: created 2026-10-27; 0 stars; 10 commits, one contributor; v0.1.1 (2026-10-27); last push 2026-11-29. Store submission was "under review" per README; a "PR Tour" item now appears in the store's related list. — [repo](https://github.com/GhaythFuad/pr-tour), [store page listing it as related](https://chromewebstore.google.com/detail/pr-atlas/dkhjlcnkihdmphcanbipoomphadcpilc)
- ai-pr-review: created 2026-03-12; 11 stars; 116 commits, one contributor; 54 since 2026-10-01, latest 2026-12-01; no releases; all sampled PRs are the owner's; one open issue (2026-04-02, install failure). — [repo](https://github.com/houshuang/ai-pr-review), [issues](https://github.com/houshuang/ai-pr-review/issues)

### Inferences
- "Contribute" is realistic only for Plannotator (accepts many outside PRs, but the maintainer sets direction and the product is agent-feedback centred) and possibly Guided Review or PR Atlas after asking the maintainer.
- A fork of stage-cli would mean owning it. Forking Plannotator would mean chasing several releases a day.

### Gaps
- Median time to review outside PRs was not computed.
- PR Atlas's dates suggest it was developed elsewhere before 2026-12-03 (version already 3.x); not verified.

## 3. Reading order, explanations, hunk coverage, reference validation

### Takeaway
All LLM-based tools ask the model for an ordered grouping and then validate it in code, but the guarantees differ: stage-cli enforces hunk coverage by failing, PR Atlas and Plannotator sweep leftover files into a catch-all, Guided Review only drops invented or duplicate ids, and ai-pr-review also checks line ranges and `file:line` citations.

### Cited Findings
Guided Review ([buildPrompt.ts](https://github.com/nshntarora/guidedreview/blob/main/packages/core/src/review/buildPrompt.ts), [reviewPlan.ts](https://github.com/nshntarora/guidedreview/blob/main/packages/core/src/review/reviewPlan.ts), [annotate.ts](https://github.com/nshntarora/guidedreview/blob/main/packages/core/src/review/annotate.ts))
- One LLM pass per file-aligned chunk (about 60,000 characters), with a hunk-id inventory; order is schema/types, core logic, call sites, then each feature's tests; "context" is 2-5 sentences of intent, explicitly no verify checklists.
- The prompt says every hunk id appears in exactly one unit and treats PR title, description and diff as untrusted data.
- Code drops unknown files and hunk ids, removes duplicates, splits mixed test/production units and streams units. A reference whose ids are all invalid becomes the whole file.
- No code path in these files adds omitted hunks back: the final plan is just the validated units. The sidebar has separate "Files" and "Review units" tabs ([Sidebar.tsx](https://github.com/nshntarora/guidedreview/blob/main/packages/ui/src/review/components/Sidebar.tsx)).
- Without an API key it falls back to one unit per file.
- The model produces no line numbers, so there is nothing to validate beyond ids.

Plannotator ([guide-prompt.ts](https://github.com/backnotprop/plannotator/blob/main/packages/core/guide-prompt.ts), [guide.ts](https://github.com/backnotprop/plannotator/blob/main/packages/core/guide.ts))
- An agent CLI writes a title, intent and sections ordered "by IMPORTANCE": implementation heart, consequences, then glue. It is told not to hunt bugs and not to explore the repository; high risk may be flagged in prose callouts.
- Coverage is by file, not hunk: each changed file must be in exactly one section or `unplacedFiles`; unplaced files render in a trailing "Everything else" section.
- `validateGuideOutput` drops files outside the changeset and duplicates, and fails closed if no section survives.
- Splitting one file across chapters is an open request — [issue #1908](https://github.com/backnotprop/plannotator/issues/1908) (2026-10-14).

stage-cli ([SKILL.md](https://github.com/ReviewStage/stage-cli/blob/main/skills/stage-chapters/SKILL.md), [show.ts](https://github.com/ReviewStage/stage-cli/blob/main/packages/cli/src/show.ts), [build-other-changes.ts](https://github.com/ReviewStage/stage-cli/blob/main/packages/cli/src/build-other-changes.ts))
- The user's coding agent reads a `prep` file and writes chapters (causal grouping; foundation, core, integration) with a prologue, "key changes" phrased as questions for human judgment with line ranges, and a High/Medium/Low `riskLevel` with reasons per chapter. Risk is defined as how bad a missed problem would be, not file or line count.
- The prologue schema has complexity (`low` to `very-high`) and typed focus areas with severity ([prologue.ts](https://github.com/ReviewStage/stage-cli/blob/main/packages/types/src/prologue.ts)).
- `show` errors on missing or extra hunks, re-checks coverage when loading a saved file, and sanitizes line references against the diff. Lockfiles, ignored files and renames go to a synthetic "Other changes" chapter.

PR Atlas ([pr_atlas_host.py](https://github.com/icevita/pr-atlas/blob/main/host/pr_atlas_host.py), [analyzer.js](https://github.com/icevita/pr-atlas/blob/main/src/analyzer.js), [store listing](https://chromewebstore.google.com/detail/pr-atlas/dkhjlcnkihdmphcanbipoomphadcpilc))
- A local, no-AI analyzer does diff parsing, import/call analysis, chapters, reading order and detects mechanical groups; the AI CLI then returns 1-7 "main ideas", at most 6 files each in execution order, a one-line "check" per file, line spots, up to 6 risks (high/medium), call edges and skim groups, under hard word limits.
- Host validation keeps only known file paths, deduplicates, and puts every unplaced file into "Other changes" marked "Unclassified by the guide. Check these files individually." Coverage is by file.
- In the validator read, spot and risk line numbers are coerced to integers but not checked against diff ranges.

PR Tour ([README](https://github.com/GhaythFuad/pr-tour), [tour.ts](https://github.com/GhaythFuad/pr-tour/blob/main/src/tour.ts), [check-tour.ts](https://github.com/GhaythFuad/pr-tour/blob/main/src/check-tour.ts))
- No LLM in the extension. An agent (or person) writes a CodeTour JSON posted as a PR comment or loaded from a file; steps have file, line, side and an `anchor` (the line's code) to re-find lines after new commits; a commit `ref` flags outdated tours; a check script validates locations before posting. No hunk coverage rule seen.

ai-pr-review ([README](https://github.com/houshuang/ai-pr-review/blob/main/README.md), [walkthrough-schema.js](https://github.com/houshuang/ai-pr-review/blob/main/src/walkthrough-schema.js), [citation-check.js](https://github.com/houshuang/ai-pr-review/blob/main/src/citation-check.js))
- Read-only research pass over the pinned repository, then a writer produces narrative sections with annotated line ranges and importance (critical, important, supporting, context), diagrams and review tips; tips are then investigated by Codex in a disposable worktree.
- Rejects duplicate section ids, unknown files and ranges outside diff blocks, with one model repair round; file coverage is derived from the diff ("Remaining Changes"); prose `file:line` citations are checked against the head tree without a model.

### Inferences
- Best combination for the new tool: Guided Review's hunk-id inventory (the model never writes code or line numbers) plus stage-cli's "code computes coverage and a visible catch-all" plus ai-pr-review's line and citation checks for any prose reference.
- A missed hunk must be visible by construction. A prompt rule alone is not a guarantee.
- Effort and time budgeting is the clear gap: none of the read schemas has a recommended minutes or review-depth field.

### Gaps
- Guided Review's UI package was not fully read; a UI-level indication of unassigned hunks could exist.
- PR Atlas's panel code may check line spots against the diff at render time; not verified.
- Output quality of any tool was not tested.

## 4. GitHub and LLM connections; current Files changed page

### Takeaway
Two connection styles exist: extension with browser session cookies (Guided Review, PR Atlas, PR Tour's no-token mode) and local app with `gh` (Plannotator, stage-cli, ai-pr-review). LLM access is either a user API key in the extension or the user's local agent CLI.

### Cited Findings
| Tool | GitHub | LLM | Surface |
|---|---|---|---|
| Guided Review | Fetches `github.com/.../pull/N.diff` with session cookies; review submission uses OAuth device flow, classic scopes `repo read:user` | User API key for Anthropic, OpenAI or Grok; CLI can use Claude Code, Codex or Grok | Overlay over the PR page; local CLI web UI |
| Plannotator | Uses the user's `gh` / `glab` auth | Local agent CLI | Local browser app launched by agent/CLI |
| stage-cli | `gh` CLI, github.com `origin` | User's coding agent via a skill | Local web UI |
| PR Atlas | Session cookies for diff; optional `gh`, `git clone` by helper | Claude Code, Codex (beta) or Copilot CLI (beta) through a native-messaging helper | Extension side panel and full screen; GitHub and GitLab |
| PR Tour | None in manual mode; optional fine-grained PAT, Pull requests read-only | None in the extension | In-page card |
| ai-pr-review | `gh` CLI proxy | Anthropic API key plus Claude Code, or Codex CLI | Local SPA |

Sources: [diffFetch.ts](https://github.com/nshntarora/guidedreview/blob/main/apps/extension/src/lib/github/diffFetch.ts), [oauthConfig.ts](https://github.com/nshntarora/guidedreview/blob/main/apps/extension/src/lib/github/oauthConfig.ts), [manifest.config.ts](https://github.com/nshntarora/guidedreview/blob/main/apps/extension/manifest.config.ts), [Plannotator code review](https://plannotator.ai/code-review/), [stage-cli README](https://github.com/ReviewStage/stage-cli/blob/main/README.md), [PR Atlas PRIVACY](https://github.com/icevita/pr-atlas/blob/main/PRIVACY.md), [PR Tour README](https://github.com/GhaythFuad/pr-tour), [ai-pr-review README](https://github.com/houshuang/ai-pr-review/blob/main/README.md).

- GitHub made the new Files changed page the default on 2026-01-22 with an opt-out to classic. It also offers an experimental virtualized mode for large PRs, and warns that extensions needing all diff content on the page may not work there. — [GitHub Changelog](https://github.blog/changelog/2026-01-22-improved-pull-request-files-changed-page-on-by-default/)
- No announcement retiring the classic page was found; GitHub kept changing PR pages through December 2026 (Overview page preview and updates). — [GitHub Changelog](https://github.blog/changelog/)
- Guided Review takes diff data from the `.diff` URL, not the DOM, and its button anchoring handles classic and new React layouts. — [buttonAnchor.ts](https://github.com/nshntarora/guidedreview/blob/main/apps/extension/src/content/buttonAnchor.ts)
- PR Atlas's page adapter has selectors for classic, unified, split and newer React diff views and for GitHub's Viewed checkbox. — [page.js](https://github.com/icevita/pr-atlas/blob/main/src/page.js)
- PR Tour scrolls down to force lazy rendering, clicks "Load diff" on large diffs, falls back to matching code if line markers change, and has test fixtures for both `changes` and `files` views. — [README](https://github.com/GhaythFuad/pr-tour), [fixtures](https://github.com/GhaythFuad/pr-tour/tree/main/test/fixtures)

### Inferences
- Get the diff from `.diff` or the API and treat the DOM only as a place to scroll and highlight. That survives redesigns and virtualization.
- A classic `repo` OAuth scope grants write access to all of the user's repositories; prefer no token for reading and a fine-grained token or GitHub App for writing.
- A native helper unlocks the user's existing subscription but adds a shell-script install step; a user API key is simpler to install. Supporting both behind one provider interface is worth designing early.
- No candidate integrates with Linear's review pages; this looks open.

### Gaps
- None of the extensions was run against the current GitHub UI.
- Linear review page support was checked only by absence in the READMEs and manifests read, not by exhaustive code search.

## 5. Separable ordering core and extension points

### Takeaway
No project offers a plugin API for adding triage, learning prompts or a record. `@plannotator/core` is the only published library with guide logic; Guided Review's core is cleanly separated but private.

### Cited Findings
- `@guided-review/core` is `private: true`, version 0.0.0, Apache-2.0; it exports diff parsing, prompt building, chunking, plan parsing and validation, providers and `annotateReview`. Not on npm (404). `@guided-review/cli` 0.4.0 is published. — [core index.ts](https://github.com/nshntarora/guidedreview/blob/main/packages/core/src/index.ts), [package.json](https://github.com/nshntarora/guidedreview/blob/main/packages/core/package.json)
- Guided Review isolates GitHub and Chrome behind a `ReviewHost` implementation. — [githubHost.ts](https://github.com/nshntarora/guidedreview/blob/main/apps/extension/src/content/githubHost.ts)
- Its plan JSON schema sets `additionalProperties: false`, so new fields (risk, minutes, questions) need core edits. — [reviewSchema.ts](https://github.com/nshntarora/guidedreview/blob/main/packages/core/src/review/reviewSchema.ts)
- `@plannotator/core` is published (npm 0.25.43, Apache-2.0); its header says the guide prompt, schema and validator are browser-safe, zero-dependency and usable by external hosts. It also exports dozens of unrelated inbox modules. `@plannotator/ai` is private and `guide-viewer` is not on npm. — [guide-prompt.ts](https://github.com/backnotprop/plannotator/blob/main/packages/core/guide-prompt.ts), [npm](https://www.npmjs.com/package/@plannotator/core)
- stage-cli offers `.stageinstructions`, `--instructions`, `.stageignore`, a chapters JSON file and a local SQLite store with view-state and comment tables; `@stagereview/types` is private; ingestion schemas are strict. — [schema.ts](https://github.com/ReviewStage/stage-cli/blob/main/packages/cli/src/schema.ts), [README](https://github.com/ReviewStage/stage-cli/blob/main/README.md)
- PR Atlas is plain JS plus a Python standard-library helper with no build step; `analyzer.js` and `guide.js` are separate files, not packaged as a library. — [CONTRIBUTING](https://github.com/icevita/pr-atlas/blob/main/CONTRIBUTING.md)
- PR Tour's input is the CodeTour format, which any generator can write. — [tour.ts](https://github.com/GhaythFuad/pr-tour/blob/main/src/tour.ts), [CodeTour](https://github.com/microsoft/codetour)

### Inferences
- Recommended path: new repository; vendor (copy with notices) Guided Review's `packages/core` diff parser, inventory and validation, then extend the schema; do not depend on a private 0.0.0 package.
- Alternative: offer Guided Review's maintainer the triage fields upstream first. It is the smallest ask and tests whether contributing works.
- Make the tour format open (CodeTour-compatible export) so agent authors and other tools interoperate.

### Gaps
- Plannotator has plugin packages for agent hosts; whether any hook can add fields to a guide was not found but not exhaustively searched.

## 6. User demand for risk/effort ratings, chat, learning, record

### Takeaway
Issue trackers give little direct evidence: no requests for quizzes, learning modes or effort ratings were found. Demand signals are what vendors and authors chose to build (risk levels, Ask AI, progress tracking).

### Cited Findings
- Plannotator issue-title searches for "quiz", "learning", "risk score" and "review history" returned zero; the only "effort" title hit is about showing agent model effort. — [issues](https://github.com/backnotprop/plannotator/issues) (searched 2026-12-22)
- Guided Review-related asks there: split a file across sections ([#1908](https://github.com/backnotprop/plannotator/issues/1908), 2026-10, open), auto-start guide with saved defaults ([#2666](https://github.com/backnotprop/plannotator/issues/2666), 2026-11, open), mark a section reviewed when its files are viewed ([#2244](https://github.com/backnotprop/plannotator/issues/2244), closed), Go to Definition and edit suggestions.
- Plannotator already has Ask AI on selected lines, and saves annotations to `~/.plannotator` so an agent can distil repeated feedback into a review skill. — [code review page](https://plannotator.ai/code-review/)
- ai-pr-review has per-section chat and "Ask AI" on selection, review progress, importance levels and incremental "explain only changes since my review". — [README](https://github.com/houshuang/ai-pr-review/blob/main/README.md)
- PR Atlas has a per-file "explain" with an optional reviewer question, saved progress per PR version and guide sharing via PR comment. — [claude.js](https://github.com/icevita/pr-atlas/blob/main/src/panel/claude.js), [README](https://github.com/icevita/pr-atlas/blob/main/README.md)
- stage-cli's `stage-resolve` lets an agent answer or act on comments; it has no in-UI model chat per its README. — [README](https://github.com/ReviewStage/stage-cli/blob/main/README.md)
- Guided Review: no chat, rating, learning feature or issue requests found. — [repo](https://github.com/nshntarora/guidedreview)
- GhaythFuad/pr-tour issues concern tour storytelling order and repeated edits. — [issues](https://github.com/GhaythFuad/pr-tour/issues?q=is%3Aissue)

### Inferences
- Reading order plus explanation is now common; learning prompts, a record of what the reviewer understood, and time budgeting are the unoccupied parts. Absence of requests also means demand is unproven: validate with users early.
- "Ask about these lines" is table stakes.

### Gaps
- Issue search was title-focused for Plannotator and did not cover its discussions; Discord, Reddit and Hacker News were not searched.
- stage-cli and ai-pr-review have too few issues to read demand from them.
