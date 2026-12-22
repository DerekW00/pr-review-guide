# Human-centered PR review experiences: tools, extensions, prototypes and evidence (as of 2026-12-22)

Reading key: "(fetched)" means the page was opened and the passage read through a fetch tool, which returns a model-extracted rendering of the page. "(snippet)" means the claim comes from a search result summary only and is low confidence. "(repo API, 2026-12-22)" means GitHub's repository API gave stars, license and last push. "Design:" is the meaning for the new tool.

## Which tools present a change as a guided tour or story, or regroup the diff by intent, dependency or risk, and what is their status?

### Takeaway
Guided, grouped, ordered review became a mainstream feature in 2026: Linear, Devin Review, CodeRabbit, Stage, Plannotator and GitHub Copilot (preview) all ship a version. Grouping plus ordering alone will not differentiate a new open-source tool, and none of the commercial products reviewed here publishes outcome evidence that it helps.

### Cited Findings
- Linear Diffs launched with "Guided reviews" (beta): core change first, each section explained as what changed then consequences, glue code separated; structural highlighting available. 2026-05-27 (fetched). Design: this is the baseline to beat on Linear pages. — [Linear changelog](https://linear.app/changelog/2026-05-27-linear-diffs)
- Linear Guides were extended to Basic plans on 2026-10-08; Guides are on mobile since 2026-11-05 and show reviewed-file state (fetched). Design: Linear users already have a native guide, so an extension there should add effort triage, learning and a record, not another guide. — [Linear changelog](https://linear.app/changelog)
- Linear docs: the Guide tab groups core changes first and lower-signal changes separately, explains why each section exists and links to diffs; display options collapse tests and hide generated or reviewed files. Undated docs, current in 2026-12 (fetched). — [Linear reviews docs](https://linear.app/docs/reviews)
- Linear risk scores have four levels (Low, Typical, High, Very high), up to 8 risk areas, and can be supplied by connected tools through a hidden `linear:extension` metadata block (`riskScore` plugin) in a GitHub PR, review or comment; unknown fields make Linear ignore the whole score. `github.com` to `linear.review` in a PR URL opens it in Linear (fetched). Design: an open-source tool can show its risk rating natively in Linear without touching Linear's DOM; posting the block writes to the PR, so it must be an explicit user action. — [Linear reviews docs](https://linear.app/docs/reviews)
- Linear Review Agent rates PR risk Low to Very high (opt-in setting, user instructions), offers Standard ($0.98) and Deep ($2.60) reviews, and lets the reviewer reply to findings or add them to chat (fetched). — [Linear Review Agent docs](https://linear.app/docs/review-agent)
- Devin Review (launched 2026-01-21) groups logically connected changes, orders hunks, explains each, and detects moves/copies; the launch post gives no measured benefit (fetched). Design: claims of benefit in this market are largely asserted. — [Cognition blog](https://cognition.com/blog/devin-review)
- Devin Review docs: Guide view and File tree view; severity labels for bugs and security; codebase-aware chat that can commit edits; GitHub, GitLab, Azure DevOps, Bitbucket, Perforce (partial); metered in ACUs. Current 2026-12 (fetched). — [Devin docs](https://docs.devinenterprise.com/work-with-devin/devin-review)
- CodeRabbit "Change Stack" (docs now call it CodeRabbit Explain; launched about 2026-05, launch month from snippet) groups a PR into numbered, dependency-aware layers in the order one would explain it, with chat on a layer, file or line range that answers against the snapshot; on by default, chat depends on plan (fetched). Design: pin explanations and chat to a commit SHA and show staleness. — [CodeRabbit docs](https://docs.coderabbit.ai/pr-reviews/change-stack)
- CodeRabbit's PR comment also gives an estimated review effort 1 (trivial) to 5 (very complex), no minutes, plus a Merge Risk rating Minimal to Critical, changed-file summaries and sequence diagrams (fetched). Design: effort and risk labels already exist, but the page documents no calibration or evidence for them. — [CodeRabbit walkthrough docs](https://docs.coderabbit.ai/pr-reviews/walkthroughs)
- Stage (hosted, GitHub two-way sync) splits PRs into chapters with intent and dependencies, flags high-risk areas and skimmable ones, and has a chat assistant; free for public repos, $30/user/month private. 2026-12 (fetched). — [Stage](https://stagereview.app/)
- stage-cli (MIT, 281 stars, last push 2026-09-07, repo API) generates chapters through an agent skill, runs locally, supports `--pr`, `.stageinstructions`, `.stageignore`; no chat, but comments can be resolved by the agent (fetched). Design: the "user's own agent generates a structured plan, a viewer renders it" architecture avoids holding API keys. — [stage-cli](https://github.com/ReviewStage/stage-cli)
- The ReviewStage repo that built Stage's chapter features in Oct-Nov 2026 (`ReviewStage/luke`) now resolves as `ReviewStage/vespin`, "a workspace for engineers and coding agents" (repo API, 2026-12-22). Design: possible repositioning; unconfirmed. — [vespin](https://github.com/ReviewStage/vespin)
- Haystack shipped an inbox, blast radius analysis, PR-aware chat and agent CLI/MCP through 2026-07-05 (latest changelog entry) (fetched). Its home page in 2026-12 describes verification runs with before/after evidence, "early" access and no guided walkthrough or pricing (fetched). Design: looks like a move from PR reading to runtime verification (inference). — [Haystack changelog](https://haystack.sh/changelog), [Haystack home](https://haystack.sh/)
- GitHub "Copilot change groups" groups related changes on the new Files changed page; public preview announced 2025-10-28 for Copilot Enterprise and Pro+ (fetched). No GA announcement found. The GitHub docs page on reviewing changes does not mention it (fetched). Design: GitHub may absorb basic grouping; do not make grouping the only value. — [GitHub changelog](https://blog.github.com/changelog/2025-10-28-grouping-changes-in-a-pull-request-with-copilot-in-public-preview/), [GitHub docs](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/reviewing-proposed-changes-in-a-pull-request)
- GitHub made the new Files changed page the default on 2026-01-22, with opt-out (snippet). — [GitHub changelog](https://github.blog/changelog/2026-01-22-improved-pull-request-files-changed-page-on-by-default/)
- CodeSee: GitKraken acquired it in May 2024 (snippet, older). codesee.io did not respond to an HTTPS request on 2026-12-22. Treat Review Maps as discontinued or unavailable (inference). — [GitKraken press](https://gitkraken.com/press/gitkraken-acquires-codesee-launches-devex-platform)
- Graphite was announced as acquired by Cursor in December 2025 and still sells under its brand (snippet, third-party). — [Tenki blog](https://tenki.cloud/blog/graphite-cursor-independent-code-review)
- GitButler's review product (Butler Review) is paused while the team focuses on the client, per docs seen mid-2026 (snippet). — [GitButler docs](https://docs.gitbutler.com/review/overview)
- Reviewable and CodeApprove: sites return HTTP 200 on 2026-12-22 (curl); Reviewable's support repo was pushed 2026-12-21 (repo API). CodeApprove's feature status not verified. — [Reviewable](https://reviewable.io/), [CodeApprove](https://codeapprove.com/)
- Sapling is active (GPL-2.0, pushed 2026-12-22) and reviewstack.dev returns HTTP 200; ReviewStack's own maintenance not checked. — [Sapling](https://github.com/facebook/sapling), [ReviewStack](https://reviewstack.dev/)
- CodeTour (MIT, 4.6k stars) last push 2026-05-05, not archived (repo API). Design: its `.tour` JSON is a ready, open format for a guided path; PR Tour already reuses it. — [microsoft/codetour](https://github.com/microsoft/codetour)
- Hacker News reaction to Stage (about April 2026, user opinion): several liked chapters for oversized PRs; the common objection was that it explains what changed, not why; others warned AI narratives can flatter the PR (fetched). Design: pull intent from the linked issue and agent transcript, and keep narrative neutral and checkable against lines. — [HN: Show HN Stage](https://news.ycombinator.com/item?id=47796818)

### Inferences
- The converged pattern is: overview, then ordered sections (core first), each with a short explanation and its real diff hunks, with generated or mechanical changes folded away, and chat scoped to a selection.
- What the surveyed products mostly lack is learning support, a reviewer-owned record of understanding, and transparent, inspectable risk/effort reasoning.

### Gaps
- No product surveyed publishes a controlled or usage-based measure that its grouping or guide improves defect detection or comprehension.
- Current Stage hosted-app roadmap and Graphite's late-2026 feature set were not verified.

## What browser extensions exist for PR review on GitHub, and how do they attach to the page?

### Takeaway
Several very small open-source extensions already overlay a guided order on GitHub PRs (Guided Review, PR Tour, PR Review Sorter), and PR Atlas adds a side panel driven by a local agent CLI. All appear early stage with little adoption.

### Cited Findings
- Guided Review (Apache-2.0, 59 stars, pushed 2026-12-11): Chrome MV3 extension plus CLI. Adds "Start Guided Review" to PR pages and opens an overlay; clusters hunks into review units (schema, logic, call sites, tests); BYO key (Anthropic, OpenAI, Grok) with no product backend; comments attach to real diff lines; falls back to one unit per file without a key; no chat, no risk or effort rating (fetched; stars from repo API). Design: the closest open-source overlap; differentiate on triage, chat, teaching and record. — [repo](https://github.com/nshntarora/guidedreview), [docs](https://guidedreview.dev/docs)
- Its HN launch had 2 points and no comments (fetched). — [HN](https://news.ycombinator.com/item?id=49179546)
- PR Atlas (Chrome Web Store, v3.18.0, updated 2026-12-16): side panel with 1 to 7 main ideas per PR, files in execution order, a Skim list for mechanical changes, risks flagged on lines; a macOS helper runs Claude Code, Codex or Copilot CLI read-only on a cached clone; panel steps scroll the native diff, ticking a file ticks "Viewed"; GitHub and GitLab (fetched). Design: the best template found for a side panel that drives, not replaces, the native diff. — [listing](https://chromewebstore.google.com/detail/pr-atlas/dkhjlcnkihdmphcanbipoomphadcpilc)
- PR Tour (MIT, 0 stars, 3 store users, v0.1.1 updated 2026-10-28): plays a CodeTour plan from a PR comment, `.tour` file or pasted text as a floating card over Files changed, marks Viewed, works without a token; page logic isolated in one file tested against saved page copies (fetched). Design: reuse the pattern of saved-page fixtures for selector tests. — [repo](https://github.com/GhaythFuad/pr-tour), [listing](https://chromewebstore.google.com/detail/pr-tour/dnfljchfhbdkoefakmnfakoloipkfdji)
- PR Review Sorter (MIT, 0 stars, pushed 2026-11-23): an agent encodes order, per-file reason and highlights in a URL; the extension reorders the Files changed list (repo API; behavior from snippet). — [repo](https://github.com/baruchiro/pr-review-sorter)
- Qodo Merge Chrome extension: PR chat inside the Files changed tab; documented as a Qodo v1 experience, naming has changed (snippet). — [Qodo docs](https://docs.qodo.ai/qodo-documentation/qodo-merge/integrations/chrome-extension/features)
- Refined GitHub (MIT, 32.7k stars, pushed 2026-12-19) injects inline UI and is actively maintained (repo API). Its history includes repeated breakage from GitHub markup changes (snippet). — [refined-github](https://github.com/refined-github/refined-github)
- A third-party project reports that in December 2026 GitHub's new Files changed view draws diff lines with CSS-module classes plus stable data attributes, requiring selector updates (snippet). Design: treat DOM integration as the main maintenance cost; prefer the REST/GraphQL API for data and keep DOM use to navigation and highlighting. — [geld PR 766](https://github.com/brandonmcconnell/geld/pull/766)
- Chrome side panel API (Chrome 114+, `open()` 116+): per-tab panels via `setOptions({tabId})`; `open()` only after a user gesture; panel files must be local to the extension (fetched). Design: a side panel cannot auto-open on PR load, so offer a toolbar icon or injected button. — [Chrome docs](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- Risk-score extensions exist: PRScope (deterministic risk score from code metrics, repo MIT 0 stars) and PR Focus (0 to 100 score from CI status, age, scope; its author reports users mostly skip AI setup) (snippet). No extension found that estimates review minutes. — [PRScope](https://chromewebstore.google.com/detail/prscope/jfngcklfbiljgpoeehlkpkackahgopoc), [PR Focus](https://chromewebstore.google.com/detail/pr-focus-ai-pro/ememaiabefeojkccjclglcmbjmdpnaoe)

### Inferences
- Three attachment patterns: (1) overlay replacing the diff (Guided Review), (2) reorder/decorate the native page (Sorter, Refined GitHub), (3) side panel or floating card that steers the native diff (PR Atlas, PR Tour). Pattern 3 keeps native commenting and permissions and also ports best to Linear.
- A requirement to install a key or a helper is a real adoption barrier; a no-key deterministic mode (file classification, ordering heuristics) is worth having.

### Gaps
- Sourcegraph's browser extension and Copilot Chat's injection on github.com were not checked in depth; the public Sourcegraph monorepo snapshot is archived (repo API).
- PR Atlas's license and source repository could not be verified (a search snippet said Apache-2.0; no matching repo found).

## What local review interfaces exist for agent-written changes before a PR?

### Takeaway
This is the most active part of the field: Plannotator (17.7k stars), tuicr (3.8k), difit (3.4k) and Hunk (10k) all close the loop "annotate diff lines, send comments back to the agent". Vendor-backed workspaces are churning (Vibe Kanban's company shut down, Conductor was acquired by Meta).

### Cited Findings
- Plannotator (Apache-2.0/MIT, 17.7k stars, pushed 2026-12-22): local diff viewer for git, jj, Perforce and GitHub/GitLab PRs; line/token/file annotations exported to the agent; "Ask AI" on selected lines through the installed agent CLI; "Guided Review" has an agent arrange chapters by importance with summaries over real diffs; nothing posts to the host until the user chooses (fetched; stars repo API). Design: the strongest existing open-source combination of guide plus ask; contributing or interoperating is an option. — [Plannotator](https://plannotator.ai/code-review/), [repo](https://github.com/backnotprop/plannotator)
- difit (MIT, 3.4k stars, pushed 2026-08-28): local GitHub-style viewer; "Copy Prompt" per comment; agent skills; imports PR threads; auto-collapses deleted and generated files; no AI ordering or explanation (fetched). — [difit](https://github.com/yoshiko-pg/difit)
- tuicr (MIT, 3.8k stars, pushed 2026-12-21): terminal review with vim keys; posts reviews to GitHub/GitLab/others or copies markdown for an agent (repo API; features from snippet). — [tuicr](https://tuicr.dev/)
- Hunk (MIT, 10k stars, pushed 2026-12-22) "review-first terminal diff viewer" and revdiff (MIT, 1k stars) with inline annotations (repo API). — [hunk](https://github.com/modem-dev/hunk), [revdiff](https://github.com/umputun/revdiff)
- Conductor: diff viewer with file list, commit filtering, line comments to the agent (fetched). Meta acquired it 2026-11-04; cloud shut 2026-11-20, local app maintained until early 2027 (fetched). — [docs](https://www.conductor.build/docs/reference/diff-viewer), [TechCrunch](https://techcrunch.com/2026/11/04/meta-acquires-ai-coding-startup-conductor/)
- Vibe Kanban (Apache-2.0, 29k stars): company announced shutdown 2026-04-10, repo now community maintained (snippet; repo pushed 2026-12-05). — [repo](https://github.com/BloopAI/vibe-kanban), [alternatives page](https://www.agentastic.dev/alternatives/vibe-kanban)
- Warp's `pr-walkthrough` agent skill builds a local interactive HTML walkthrough of a branch's PR (snippet; `warpdotdev/common-skills` MIT, 789 stars). — [repo](https://github.com/warpdotdev/common-skills)
- houshuang/ai-pr-review (11 stars, no license, pushed 2026-12-01): narrated walkthrough with importance levels per section, every changed file accounted for in a section or "Remaining Changes", invariants and worked examples for complex parts, per-section chat; no quiz (fetched). Design: "every hunk is accounted for" is a useful guarantee to copy. — [repo](https://github.com/houshuang/ai-pr-review)

### Inferences
- The users review agent work both before and after a PR exists, so the core (plan generation, ordering, record) should be a library usable from a CLI/agent skill and from the extension.

### Gaps
- No user studies found for any of these local tools.

## What have large companies published about review tooling that guides attention, and what evidence exists?

### Takeaway
Company evidence is strongest for queue-level attention (nudges, next-review recommendations, risk-based routing, comment filtering), not for in-diff guided reading. Automated comments steer where people look and can narrow search.

### Cited Findings
- Google Critique: move detection, whitespace ignore options, analyzer status chips, an "attention set" showing who must act next, per-file reviewed checkboxes; no described file-ordering guidance (chapter of the 2020 book, older) (fetched). — [SWE book ch. 19](https://abseil.io/resources/swe-book/html/ch19.html)
- Meta (2022, older): slow P75 Time In Review correlated with dissatisfaction; Next Reviewable Diff raised review actions 17%; NudgeBot cut Time In Review 7% and diffs waiting over three days 12%; Eyeball Time used as a guardrail against rubber-stamping (fetched). Design: pair any speed metric with an attention guardrail. — [Meta engineering](https://engineering.fb.com/2022/11/16/culture/meta-code-review-time-improving/)
- Meta RADAR (2026-05, v2 06): layered eligibility gates, static heuristics, a Diff Risk Score, LLM review and deterministic checks; 535K+ diffs reviewed, 331K+ landed; revert rate one third and incident rate one fiftieth of non-RADAR diffs; median review wall time down 35% (fetched). The comparison is observational with risk-selected diffs, so it does not show causal safety (inference). Design: combine deterministic gates with a model; do not rate risk by LLM alone. — [arXiv 2605.30208](https://arxiv.org/abs/2605.30208)
- Microsoft Nudge: reminders on overdue PRs cut resolution time about 60% across 8,500 PRs in a trial (snippet; study from 2020-2022, older). — [arXiv 2011.12468](https://arxiv.org/html/2011.12468v1)
- Uber uReview (2025-08-12): about 75% of comments rated useful, about 65% addressed; comments pass quality/confidence grading, dedup and category suppression; readability nits, minor logging, low-impact performance and style rated poorly, correctness and missing error handling rated well (fetched). Design: show few, high-severity findings; suppress nits by default. — [Uber blog](https://www.uber.com/us/en/blog/ureview/)
- Atlassian RovoDev (2026-01, ICSE SEIP): 1,900+ repos, 54k comments; PRs with its comments had about 31% lower median cycle time and 35.6% fewer human comments; its comments resolved 38.7% vs 44.45% for human ones; cohort comparison has possible sample bias (fetched). Design: fewer human comments can mean less work or less engagement; the record should capture what the human actually checked. — [arXiv 2601.01129](https://arxiv.org/html/2601.01129)

### Inferences
- Vendor-neutral lesson: rank and filter aggressively, explain why something is ranked high, and measure what reviewers looked at, not only time saved.

### Gaps
- No company publication found that measures a guided reading order inside a diff.

## What does gitStream or similar automation do with estimated review time and review classes?

### Takeaway
gitStream labels PRs with an estimated minutes-to-review from a LinearB model; CodeRabbit and PR-Agent use a relative 1-5 effort score. None found publishes accuracy per PR.

### Cited Findings
- gitStream automation adds a label "N min review" from `estimatedReviewTime` applied to the branch; red at 20+ minutes, yellow 5 to under 20, green under 5; formula not documented. Undated docs (fetched). Design: three buckets are a simple, understandable presentation; explain the inputs, which this does not. — [gitStream docs](https://docs.gitstream.cm/automations/provide-estimated-time-to-review/)
- LinearB says the estimate comes from a model trained on millions of PRs and offers it as a managed automation on its Essentials plan (snippet; blog possibly older). — [LinearB blog](https://linearb.io/blog/why-estimated-review-time-improves-pull-requests-and-reduces-cycle-time)
- gitStream repo is Apache-2.0, 345 stars, pushed 2026-12-21 (repo API). — [linear-b/gitstream](https://github.com/linear-b/gitstream)
- PR-Agent (MIT, 17.2k stars, repo now The-PR-Agent/pr-agent) publishes a "Review effort" 1-5 label from its `/review` tool, described as relative rather than a time measure (snippet). — [pr-agent](https://github.com/The-PR-Agent/pr-agent), [Qodo review docs](https://docs.qodo.ai/v1/tools/tools-list/review)

### Inferences
- Present effort as a band with stated reasons (size after excluding generated files, risk areas touched, reviewer familiarity), let the user override, and log actual time to calibrate locally.

### Gaps
- No independent validation of gitStream's or any LLM's review-time estimate was found. No explicit "review classes" definition was verified.

## What do academic prototypes and studies show about decomposition, ordering, summarization and guided review?

### Takeaway
Order demonstrably affects what reviewers notice, and they generally dislike alphabetical order; evidence that decomposition or AI guidance improves defect finding is weak or null. LLM-flagged locations can anchor reviewers.

### Cited Findings
- File position: 219,476 PRs showed earlier files get more comments; in a 106-participant experiment, odds of finding one seeded defect type were 64% lower when its file was last (no effect for the other type). 2022, ESEC/FSE (fetched, older). Design: order is a safety-relevant choice; put risky hunks early and track coverage of the tail. — [arXiv 2208.04259](https://arxiv.org/abs/2208.04259)
- Mining 330,343 multi-file PRs: latent-bug rate rose from 56.7% at position 1 to 61.5% at position 30, small but significant; each extra file lowered a file's odds of any comment about 8.7%; associations only. 2026-09-18 preprint (fetched, first part). — [arXiv 2609.22610](https://arxiv.org/html/2609.22610v1)
- Survey-based: only 10.2% of reviewers find alphabetical order optimal, 57.6% report problems, 66% want customizable ordering, dependency-aware grouping expected. 2026-05 (fetched). Design: make order switchable and explain it. — [arXiv 2609.04207](https://arxiv.org/abs/2609.04207)
- Diff-size-based ordering surfaces problem files higher than alphabetical (IntelliJ data, 2023, older) (fetched). — [arXiv 2306.06956](https://arxiv.org/abs/2306.06956)
- Change decomposition experiment (28 participants, 2018, older): fewer false positives and more context seeking, no change in defects found or understanding of rationale (fetched). Design: do not promise that grouping finds more bugs. — [arXiv 1805.10978](https://arxiv.org/abs/1805.10978)
- CG-Diff (2026-09-25): call-graph-organized diff; 7-person qualitative within-subjects study; helped orientation and relevance judgments before close reading; changes outside functions could be missed; no quantitative outcomes; open-source availability not stated (fetched). Design: a call-tree view must still show non-function changes. — [arXiv 2609.32057](https://arxiv.org/html/2609.32057)
- Controlled experiment, 29 experts, 50+ hours (arXiv 2411.11401): starting from an LLM review yielded more low-severity but not more high-severity findings, reviewers concentrated on flagged locations, no time saved, no confidence gain (fetched). Design: central for "human in charge"; let the reviewer form a view first (predict, then reveal), and prompt exploration outside flagged lines. — [arXiv 2411.11401](https://arxiv.org/abs/2411.11401)
- Field experiment at a company (arXiv 2505.16339, 2025): reviewers generally preferred AI-led upfront review over on-demand, depending on familiarity and PR severity (snippet). — [arXiv 2505.16339](https://arxiv.org/pdf/2505.16339)
- 32-practitioner Wizard-of-Oz study: LLM-authorship labels on segments increased time on them without changing overall thoroughness (snippet, 2026). — [arXiv 2605.02273](https://arxiv.org/pdf/2605.02273)

### Inferences
- Honest positioning: the guide helps orientation and allocation of attention; defect detection and learning benefits are hypotheses the tool should measure.

### Gaps
- No controlled study of an LLM-generated walkthrough's effect on comprehension or defect detection was found. No study of learning outcomes for early-career reviewers from such tools was found in this lane.

## Which open-source libraries could a new tool reuse?

### Takeaway
The stack is available under permissive licenses: @pierre/diffs or diff2html for rendering, Shiki, web-tree-sitter, github-url-detection and WXT for the extension.

### Cited Findings
All from the repo API on 2026-12-22 unless noted.
- @pierre/diffs: Apache-2.0, package version 1.7.3 (package.json), built on Shiki with vanilla and React components and a worker entry (snippet); docs warn APIs may change. — [pierre](https://github.com/pierrecomputer/pierre), [diffs.com](https://diffs.com/docs)
- diff2html MIT (pushed 2026-12-22); jsdiff BSD-3 (2026-12-22); react-diff-view MIT (last push 2026-03-30); git-diff-view MIT (2026-12-09). — [diff2html](https://github.com/rtfpessoa/diff2html), [jsdiff](https://github.com/kpdecker/jsdiff), [react-diff-view](https://github.com/otakustay/react-diff-view), [git-diff-view](https://github.com/MrWangJustToDo/git-diff-view)
- Shiki MIT (2026-12-22). — [shiki](https://github.com/shikijs/shiki)
- tree-sitter MIT; `web-tree-sitter` provides WebAssembly bindings usable in browsers (README read). Design: symbol and call-edge extraction for ordering can run client-side; MV3 content security rules for WASM need a spike. — [web binding](https://github.com/tree-sitter/tree-sitter/tree/master/lib/binding_web)
- difftastic MIT: structural diff, a Rust CLI (suits the local helper, not the page). — [difftastic](https://github.com/Wilfred/difftastic)
- github-url-detection MIT (pushed 2026-12-16): page-type detection extracted from Refined GitHub. — [repo](https://github.com/refined-github/github-url-detection)
- WXT MIT (10.9k stars): web extension framework. — [wxt](https://github.com/wxt-dev/wxt)
- Guided Review's core package (parsing, clustering) has no runtime dependencies and is Apache-2.0 (fetched). Design: candidate to fork or borrow. — [package.json](https://github.com/nshntarora/guidedreview/blob/main/packages/core/package.json)

### Inferences
- Reading data through the GitHub API and rendering inside the side panel only where needed minimizes dependence on GitHub's DOM.

### Gaps
- Bundle size, MV3 compatibility and performance of these libraries were not tested. A maintained GitHub PR selector library was not found beyond Refined GitHub's internals.

## Is there any open-source project that already combines guided reading order, effort triage and teaching? What names are taken?

### Takeaway
No project found combines all three plus a record of understanding. Pieces exist separately: guides (Guided Review, Plannotator, ai-pr-review), effort labels (PR-Agent), and PR quizzes (dkamm/pr-quiz and others).

### Cited Findings
- dkamm/pr-quiz (MIT, 214 stars, last push 2025-11-24): GitHub Action that quizzes on a PR and can gate merge (repo API; behavior from snippet). — [repo](https://github.com/dkamm/pr-quiz)
- tidewave-ai/pr-quiz (27 stars, no license, 2026-02): interactive compare-and-explain learning from a PR via the user's agent (snippet). — [repo](https://github.com/tidewave-ai/pr-quiz)
- revodatanl/pr-quiz (Apache-2.0, 2 stars): merge allowed only after a 100% quiz on the head commit (snippet). Critics note such gates can be passed by asking an AI (snippet, about a similar tool). Design: teaching should be opt-in formative practice, not a merge gate. — [repo](https://github.com/revodatanl/pr-quiz)
- Socratic tutor skills exist (for example ktaletsk/learn-codebase) but are not PR review tools (snippet). — [repo](https://github.com/ktaletsk/learn-codebase)
- ai-pr-review combines ordering, importance triage, teaching-style explanations and chat, but has no quiz, record, effort estimate or license (fetched). — [repo](https://github.com/houshuang/ai-pr-review)
- Names in use (from the sources above): Guided Review / guidedreview, PR Tour, Tour My Pull Request, PR Atlas, MergeAtlas, Stage / Stagent, Haystack, Change Stack, Devin Review, PR Review Sorter, PR Walkthrough, PR Quiz, PR Focus, PRScope, PR Panel, Plannotator, difit, tuicr, Hunk, revdiff, ReviewStack, Reviewable, CodeApprove, CodeTour, CG-Diff, Sphinx, Gater. — [Tour My Pull Request](https://chrome.google.com/webstore/detail/tour-my-pull-request/gfmcmkcdciebhnhcbchighdeegdaonnc), [MergeAtlas](https://www.everydev.ai/tools/mergeatlas)

### Inferences
- The open gap: PR-level triage with visible reasons, a predict-before-reveal guided path, follow-up questions, and a local, user-owned learning and shipping record.
- Avoid names built from "guided", "tour", "stage", "atlas", "walkthrough" plus "PR".

### Gaps
- GitHub search is not exhaustive; no trademark or store-wide name check was done. No candidate new name was checked for availability.
