# AI code review products and first-party review features (state as of 2026-12-22)

## What do these products offer today?

### Takeaway
Summaries, inline findings with severity, and PR chat are now table stakes. During 2026 the main vendors also shipped human-facing layers (grouped or ordered walkthroughs, risk ratings, auto-approval), so "guided review with chat" is no longer a gap by itself. All sources were accessed 2026-12-22; "undated" means a live docs page with no visible date. "(search)" means the claim comes from a search summary and was not opened.

### Cited Findings

**GitHub Copilot code review (active)**
- Sept 18, 2026: the overview comment shows Copilot's current assessment, the effort level used, and findings grouped into Open, Resolved since last review, and Previously missed; PR and per-file summaries remain. — [GitHub changelog, 2026-09](https://blog.github.com/changelog/2026-09-18-copilot-code-review-an-improved-review-experience/). Design: review state that survives new commits is expected.
- Oct 28, 2026: Max effort level (multi-model), every review includes an approval assessment, and Copilot approvals are generally available (off by default, can count toward required approvals, dismissed on new commits). — [GitHub changelog, 2026-10](https://blog.github.com/changelog/2026-10-28-copilot-code-review-merge-with-confidence-with-max-and-approvals/)
- Nov 17, 2026: Adaptive effort assesses each PR's complexity and risk and picks Lite, Balanced or Max. This is AI effort, not human effort. — [GitHub changelog, 2026-11](https://blog.github.com/changelog/2026-11-17-copilot-code-review-adaptive-effort-secret-detection-and-more/)
- Dec 2026: Adaptive and Max reported generally available (Dec 15), with estimated per-review averages of $0.25 / $1.50 / $10 (search, secondary). — [letsdatascience, 2026-12](https://letsdatascience.com/news/github-makes-copilot-code-review-max-adaptive-and-security-s-ef8b08a8)
- Copilot Chat answers questions about a whole PR, a file, selected lines or a failing check, from the PR page. — [GitHub docs, undated](https://docs.github.com/en/copilot/tutorials/explore-pull-requests)
- Replies to Copilot review comments are visible to people but not to Copilot. — [GitHub docs, undated](https://docs.github.com/en/copilot/how-tos/copilot-on-github/use-copilot-agents/copilot-code-review)
- No Copilot feature that orders files for review was found (search). PR summaries do not auto-update after new commits (search). — [GitHub docs](https://docs.github.com/en/copilot/responsible-use/pull-request-summaries)

**CodeRabbit (active)**
- Walkthrough comment: grouped changed-files summary, sequence diagrams, estimated review effort 1 to 5 (file count, nature of change, logic complexity), Merge Risk, linked-issue assessment, related PRs, suggested reviewers. — [docs, undated](https://docs.coderabbit.ai/pr-reviews/walkthroughs)
- Merge Risk: Minimal/Low/Moderate/High/Critical with an explanation and commit SHA; counts concrete correctness, data, security, availability, permission and rollback risk; explicitly does not count how important the touched code is. — [docs, undated](https://docs.coderabbit.ai/pr-reviews/merge-risk). Design: "importance" and "risk" are separable; CodeRabbit rates only risk here.
- Explain (formerly Change Stack): numbered layers in explanatory order (roughly how the change was built, not diff order), real dependencies recorded explicitly, chat from a layer, file or line range (plan-dependent), snapshot tied to head commit. — [docs, undated](https://docs.coderabbit.ai/explain); renamed/surfaced in changelog Nov 30, 2026 — [changelog](https://docs.coderabbit.ai/changelog)
- Triage (launched Sept 15, 2026): cross-repo queue with P0 to P3 priority and reason. Priority uses issue severity, linked ticket priority and downstream blocked PRs; automatic P0 needs external evidence. — [prioritization docs, undated, open beta per search](https://docs.coderabbit.ai/triage/prioritization), [changelog](https://docs.coderabbit.ai/changelog)
- Triage cards also show "Human review needed" (Light / Standard / Thorough / Review later, from scope, evidence, uncertainty, architectural risk), a second Risk (Low/Medium/High, includes review effort), and blast radius. — [Triage view docs, undated](https://docs.coderabbit.ai/triage/cards). Design: closest shipped analogue to "how much effort should I put in".
- Price: usage-based, $1 per review (Essentials, up to 25 files per increment) or $3 (Advanced); old seat plans $24 to $72/month annual for existing subscribers; free for public repos. — [pricing, undated](https://www.coderabbit.ai/pricing)
- "Learnings" is the bot learning team preferences, not the human learning. — [changelog, 2026-11](https://docs.coderabbit.ai/changelog)
- Sept 23, 2026 blog gives a manual five-question self-check before approving; no quiz feature described. — [CodeRabbit blog](https://coderabbit.ai/blog/do-you-understand-what-youre-about-to-merge)

**Greptile (active)**
- PR summary (what, who it affects, why), 0 to 5 merge-readiness confidence score, auto-chosen diagrams, P0/P1/P2 severity badges, follow-ups via @greptileai in the PR. — [docs, undated](https://www.greptile.com/docs/code-review/first-pr-review)
- Price: credits at $1; Base review 1 credit, Plus 3, Apex 10; Core $100/month per developer; free for qualified non-commercial OSI-licensed projects. — [pricing, undated](https://www.greptile.com/pricing.md)

**Graphite (active as a brand; acquired by Cursor)**
- Cursor announced an agreement to acquire Graphite (Dec 2025; search). — [Cursor blog](https://cursor.com/blog/graphite). Secondary sources say Cursor was itself acquired by SpaceX (Aug 2026) and renamed Grok Build (Nov 30, 2026) (search) — [Wikipedia](https://en.wikipedia.org/wiki/Cursor_(company)). The cursor.com/docs/bugbot URL now redirects to docs.grok.com, which I observed.
- Pricing page still sells AI Reviews and Graphite Chat: Hobby free (limited), Starter $20, Team $40/user/month annual (unlimited). — [pricing, undated](https://graphite.com/pricing)
- Chat is a panel on the PR review page where you highlight lines and ask (search). — [Graphite Chat docs](https://graphite.com/docs/graphite-chat)

**Cursor / Grok Build Bugbot (active)**
- PR summary, rules learned from merged/closed PR activity, `@cursor remember`, effort Low/Default/High/Smart, usage-based billing; a `riskScore` option exists in config but is not explained; no approval feature described on the page. — [docs, undated](https://docs.grok.com/build/agents-window/bugbot)
- May 2026: moved from $40/seat to usage billing, average run $1.00 to $1.50 (search). — [Cursor blog, 2026-05](https://cursor.com/blog/may-2026-bugbot-changes)

**Qodo (hosted) and PR-Agent (open source)**
- Qodo's PR summary gives intent, tags, a time estimate (e.g. "10-20 Minutes"; optionally published as a PR label), walkthrough with diagram and high-level assessment, and files grouped by category; chat in PR comments. — [docs, undated](https://docs.qodo.ai/code-review/pr-summary). Design: time-to-review estimates already exist.
- Qodo advertises Merge Risk and an auto review-effort mode. — [docs, undated](https://docs.qodo.ai/code-review)
- Hosted pricing sources conflict (credits vs $30/user); unverified. — [DEV, 2026](https://dev.to/rahulxsingh/qodo-ai-pricing-free-vs-teams-vs-enterprise-plans-in-2026-2mh5)
- PR-Agent: MIT, about 17.2k stars, donated by Qodo to community ownership; described as a "community-maintained legacy project"; /describe, /review, /ask; `/help_docs` disabled over a credential-exposure issue. — [repo](https://github.com/the-pr-agent/pr-agent). Its older docs describe a 1 to 5 "Review effort" label (search) — [docs v1](https://docs.qodo.ai/v1/tools/tools-list/review)

**Devin Review (Cognition, active)**
- Guide view groups related changes across files and explains each group; findings by status; PR chat with codebase context that can also commit edits; bug/security severity; Autoapprover (beta) with a rubric on intent, code quality and incident risk, Shadow mode; size pill XS to XL based on ACUs; `/devin review`, devinreview.com URL swap, mobile. — [docs, undated](https://docs.devin.ai/work-with-devin/devin-review). The docs page shows enterprise ACU billing; individual pricing not verified.

**OpenAI Codex code review (active)**
- ChatGPT/Codex desktop "Code Review" shows description, changed files, comments, checks, viewed markers, stack links; you ask questions in the PR's chat ("walk me through this PR"); nothing is posted automatically in chat reviews; GitHub generally available, GitLab preview. — [docs, undated](https://learn.chatgpt.com/docs/code-review.md?surface=app)
- On GitHub, `@codex review` flags only P0 and P1 (search). — [docs](https://developers.openai.com/codex/integrations/github.md)
- No built-in ordering or risk label was found on the page read (first 5,000 characters only).

**Anthropic Claude (active)**
- Managed Code Review (Team/Enterprise, GitHub): multi-agent find, verify, rank; severity-ranked inline comments, summary, check run; levels Quick/Standard/Deep; does not build or run code; does not approve or block by itself. — [docs, undated](https://code.claude.com/docs/en/code-review)
- Billed on tokens, no flat price. — [costs docs](https://code.claude.com/docs/en/code-review-costs.md). Third-party report of $15 to $25 average per review (search) — [jonathanai](https://jonathanai.io/blog/claude-code-review)
- Claude Approvals (public beta): `.claude/approvals.yml` sets required human count per path, classifiers can judge risk, Claude may approve where allowed, `seats: 0` allows merge with no human; observe mode. — [docs, undated](https://code.claude.com/docs/en/approvals.md). Design: a repo policy file stating where humans must review is a good pattern to copy or read.
- `/code-review` runs locally on any plan; GitHub Actions for own CI. — [docs](https://code.claude.com/docs/en/code-review)

**Google**
- Consumer Gemini Code Assist on GitHub: deprecated June 18, 2026 and shut down July 17, 2026; enterprise version unaffected. — [Google deprecation page, updated 2026-10-09](https://developers.google.com/gemini-code-assist/docs/deprecations/consumer-code-review)
- Enterprise feature: PR summaries, reviews, `/gemini` questions in comments. — [docs](https://docs.cloud.google.com/gemini/docs/code-review/review-repo-code). New Standard/Enterprise subscriptions stopped Oct 9, 2026 (search) — [release notes](https://docs.cloud.google.com/gemini/docs/codeassist/release-notes)
- Jules: coding agent with a built-in critic that reviews its own changes; it is not a tool for reviewing others' PRs (search). — [Google blog, 2025](https://developers.googleblog.com/en/meet-jules-sharpest-critic-and-most-valuable-ally/)

**Amazon Q Developer (winding down)**
- April 30, 2026 announcement: no new sign-ups from May 15, 2026; IDE plugins and paid subscriptions end April 30, 2027; successor is Kiro. The announcement does not mention GitHub code review. — [AWS blog, 2026-04-30](https://aws.amazon.com/blogs/devops/amazon-q-developer-end-of-support-announcement/)

**GitLab Duo (active)**
- Code Review Flow at a flat 0.25 GitLab credits per review (announced Mar 19, 2026); MR description and review summaries; Duo Chat with MR context (search). — [GitLab blog, 2026-03](https://about.gitlab.com/blog/agentic-code-reviews-with-flat-rate-pricing), [docs](https://docs.gitlab.com/user/project/merge_requests/duo_in_merge_requests/)

**Sentry Seer code review (removed or removal scheduled)**
- Search results quoted Sentry docs saying Seer Code Review was deprecated and removed on Dec 8, 2026. When fetched, the docs pages (dated 2026-12-21) no longer list code review at all, but I did not see the deprecation sentence itself. — [Seer docs](https://docs.sentry.io/product/ai-in-sentry/seer/code-review). Treat as likely discontinued.

**Sourcery, Ellipsis, Bito, CodeAnt**
- Sourcery: active; each review posts a "reviewer's guide" mapping the change set file by file and explaining how to verify it; @sourcery-ai commands. — [docs, undated](https://docs.sourcery.ai/Code-Review/)
- Ellipsis: review is now configuration on its agent platform (search; repositioned July 2026 per secondary sources). — [docs](https://docs.ellipsis.dev/features/code-review)
- Bito: agent README lists "Estimated effort to review" (search); company now leads with a different product (search, secondary). — [repo](https://github.com/gitbito/codereviewagent)
- CodeAnt: severity levels, reproduction steps, impact analysis, chat via @codeant-ai. — [docs, undated](https://docs.codeant.ai/pull_request/features/code_review). About $24/dev/month annual (search, secondary).

**cubic, Macroscope, Baz, Kodus**
- cubic: "Grouped changes" orders named groups (behavior-defining code first, tests and generated files later). — [docs, undated](https://docs.cubic.dev/code-review-platform/intelligent-diff-ordering). AI chat with a guided "tour this PR" that explains each file's role and suggests what to verify. — [docs, undated](https://docs.cubic.dev/code-review-platform/ai-sidebar.md). Design: this is very close to the proposed guide, but hosted and proprietary.
- Macroscope Approvability: agent judges whether a PR needs a human using diff, ownership, blame and author role; verdicts Approved / Would Approve / Needs Human Approval / Skipped; $0.30 per eligibility run; repo rule file. — [docs, undated](https://docs.macroscope.com/approvability)
- Baz: Spec Reviewer checks a change against its ticket and design (search; beta Nov 2025). — [changelog](https://baz.co/changelog)
- Kodus: AGPL-3.0 core with separate enterprise-licensed code; self-host free; Teams $10/dev/month plus tokens (search). — [kodus.io](https://kodus.io/)

**2026 launches and smaller open-source guided reviewers (direct competitors)**
- Guided Review: Apache-2.0, Chrome extension on GitHub PRs plus local CLI, ordered "review units" clustered from hunks, short commentary, BYO key (Anthropic/OpenAI/Grok), submits GitHub reviews, no backend. About 59 stars. No chat shown. — [repo](https://github.com/nshntarora/guidedreview), [site](https://guidedreview.dev/). Design: nearest existing open-source project; it lacks risk rating, effort budget, Q&A, learning and a record.
- Stage: ordered "chapters" with what changed and what to double-check; chat ("Stagent") citing files and lines; risk assessments; free for public repos, $30/user/month private. — [site](https://stagereview.app/). HN launch comments: explains what but not why, worry reviewers only look at highlighted items. — [HN, about April 2026](https://news.ycombinator.com/item?id=47796818). Local MIT CLI with chapters, about 281 stars. — [repo](https://github.com/ReviewStage/stage-cli). Conflict: a third-party post says the hosted service was to shut down July 31, 2026 (search, [pyor.review](https://pyor.review/blog/best-code-review-tools)); the live site shows no notice. Unresolved.
- PR Review Buddy: free extension with sidebar, overview, file-by-file guided review, assistant; framed as "It shouldn't make the decision." Open-source status not stated. — [page](https://prreviewbuddy.com/extension)
- Sherpa (MIT Chrome sidebar with layered explanations; early, search) — [write-up](https://markphelps.me/posts/building-llm-powered-code-review-sidebar/). ThinkReview (AGPL sidebar, findings-focused; search) — [site](https://thinkreview.dev/)

### Inferences
- The unclaimed position is not "guide plus chat" but: open source, BYO model, on the PR page where people already review, with a human-effort budget, and learning and a record built in.
- Hosted review products churn (Gemini consumer, Sentry, Korbit, Amazon Q, possibly Stage hosted). A local, no-backend design is a credible selling point.
- First-party features (Copilot, Linear) will keep absorbing summaries and grouping, so do not compete on bug finding. Ingest existing bot findings and risk scores.

### Gaps
- Qodo and Ellipsis current pricing; Devin individual pricing; Amazon Q GitHub review status; Jules changes after Oct 2026; Graphite changes during 2026 (no 2026 primary changelog found).
- Firecrawl credits ran out during the run, so some pages were read through other fetchers or not at all.

## What is the pull request review feature of Linear?

### Takeaway
Linear has a full review surface (Diffs/Reviews) with guided reviews, an AI Review agent with custom criteria, a four-level risk score with named areas, and policy-based auto-approval. It also publishes an open metadata format that outside tools can use to post a risk score.

### Cited Findings
- Guides organize related changes into sections with purpose and impact, core parts first and lower-signal changes grouped apart; in a Guide tab; available on Basic, Business and Enterprise. — [Linear docs: Reviews](https://linear.app/docs/reviews) (undated); Basic availability Oct 8, 2026 and mobile Nov 5, 2026 — [changelog](https://linear.app/changelog)
- Linear Review agent (changelog Dec 17, 2026) uses the issue, customer requests and past decisions, with plain-language custom criteria. — [changelog, 2026-12](https://linear.app/changelog)
- Pricing: Standard $0.98 per review, Deep (default) $2.60; custom criteria run only on Deep; private repositories only; Business and Enterprise. — [docs: Review agent](https://linear.app/docs/review-agent), [docs: Reviews](https://linear.app/docs/reviews). Design: public open-source repos are not served by Linear Review.
- Also reads REVIEW.md files; findings can be replied to, dismissed, or "Acknowledge and skip"; optional CI blocking. — [docs: Review agent](https://linear.app/docs/review-agent)
- Risk assessment: optional, Low to Very high, default rules plus team instructions (e.g. billing is High). — [docs: Review agent](https://linear.app/docs/review-agent)
- Display: Low / Typical / High / Very high, explanation, reporter, time, up to 8 named areas shown as a tree, highest first; docs say it complements rather than replaces normal review. — [docs: Reviews](https://linear.app/docs/reviews)
- External tools can supply the score via a hidden `linear:extension` HTML comment on a GitHub PR/review (`plugins: riskScore`, level 1 to 4, areas, optional sha); agent attribution uses `onBehalfOf`. — [docs: Reviews](https://linear.app/docs/reviews). Design: the tool can publish its risk rating into Linear with no Linear API.
- Auto-approval: max risk level, instructions for what to leave to a human, only with no open findings, Observe mode. — [docs: Review agent](https://linear.app/docs/review-agent)
- Diff view: `.gitattributes` categories (implementation, test, docs, generated, agent guidance, localization, assets), line counts excluding tests and docs, file-reviewed marks, `linear.review/owner/repo/pull/123` URL swap. — [docs: Reviews](https://linear.app/docs/reviews). Design: honor the same .gitattributes conventions for ordering.
- Findings can be opened and replied to so the agent explains its reasoning. — [docs: Review agent](https://linear.app/docs/review-agent)

### Inferences
- A browser side panel on Linear review pages would sit beside Linear's own Guide and agent; the added value there must be learning, effort budget and the record.

### Gaps
- How Linear computes default risk is not documented. Whether Linear offers free-form chat about the whole PR (as opposed to replying on findings) was not confirmed. No DOM/extension support is documented.

## Which products give a risk or importance rating or an estimated review effort?

### Takeaway
Many rate risk or severity, and several estimate effort or time, but almost all are opaque model judgments with little published method; none found rates what the PR means for this reviewer's learning.

### Cited Findings
| Product | What it shows | Stated basis |
| - | - | - |
| CodeRabbit | Effort 1 to 5; Merge Risk 5 levels; Triage priority, Risk, Human review needed, blast radius | [walkthrough](https://docs.coderabbit.ai/pr-reviews/walkthroughs), [merge risk](https://docs.coderabbit.ai/pr-reviews/merge-risk), [cards](https://docs.coderabbit.ai/triage/cards) |
| Linear | Risk 4 levels with up to 8 areas | [docs](https://linear.app/docs/reviews), team instructions |
| Greptile | Confidence 0 to 5 | severity, count, complexity, pattern fit (search) [docs](https://www.greptile.com/docs/code-review/first-pr-review) |
| Qodo | Time estimate label; Merge Risk | [docs](https://docs.qodo.ai/code-review/pr-summary) |
| PR-Agent | Effort 1 to 5 (search) | [docs](https://docs.qodo.ai/v1/tools/tools-list/review) |
| Copilot | Assessment/approval assessment; Adaptive AI effort by complexity and risk | [changelog](https://blog.github.com/changelog/2026-11-17-copilot-code-review-adaptive-effort-secret-detection-and-more/) |
| Devin | Severity; size pill XS to XL by compute; Autoapprover verdict | [docs](https://docs.devin.ai/work-with-devin/devin-review) |
| Macroscope | Needs-human verdict | diff, ownership, blame, author role [docs](https://docs.macroscope.com/approvability) |
| Claude | Finding severity; Approvals classifiers and seats per path | [approvals](https://code.claude.com/docs/en/approvals.md) |

- Survey (377 respondents, sponsored by CodeRabbit): 68% said reviewers do not consistently know which changes need deeper scrutiny (25% yes, 44% only high-risk flagged, 24% none). — [LeadDev report, 2026-11](https://leaddev.com/wp-content/uploads/2026/11/FINALL-AI-Code-Review-Report-2026.pdf). Note: the report's own headline figure and question wording are slightly inconsistent ("before opening a PR"). Design: triage is a stated need.

### Inferences
- Show the reasons behind a rating (paths, blast radius, reversibility, test coverage, ownership), let the repo override by path, and keep "risk", "importance" and "effort in minutes" as separate values. Let the reviewer correct the rating and record the correction.

### Gaps
- No vendor page found publishes accuracy or calibration data for effort or risk estimates.

## Which products order or group the change, or give a guided walkthrough?

### Takeaway
Ordering and grouping became mainstream in 2026: Linear Guides, CodeRabbit Explain, Devin Guide view, cubic grouped changes and tour, Stage chapters, Sourcery reviewer's guide, and the open-source Guided Review.

### Cited Findings
- CodeRabbit: numbered layers in explanatory order with explicit dependencies. — [docs](https://docs.coderabbit.ai/explain)
- Linear: core sections first, supporting changes grouped; prev/next, reviewed marks. — [docs](https://linear.app/docs/reviews), [changelog](https://linear.app/changelog)
- cubic: schema, API contracts, core logic first; "tour this PR" suggests what to verify per stop. — [docs](https://docs.cubic.dev/code-review-platform/intelligent-diff-ordering), [chat docs](https://docs.cubic.dev/code-review-platform/ai-sidebar.md)
- Devin: grouped across files with explanations; no general ordering rule described. — [docs](https://docs.devin.ai/work-with-devin/devin-review)
- Stage: chapters; users could not adjust splits and asked for chapter-level viewed/comment; a CHAPTERS.md for author control was planned. — [HN](https://news.ycombinator.com/item?id=47796818)
- Guided Review: related implementation and tests clustered, dependencies before call sites; one unit per file without a key. — [repo](https://github.com/nshntarora/guidedreview), [site](https://guidedreview.dev/)
- Copilot and Codex: chat can walk you through on request; no dedicated ordered view found. — [Codex docs](https://learn.chatgpt.com/docs/code-review.md?surface=app)

### Inferences
- Table stakes: dependency-aware order, grouping tests with code, pushing generated files last, progress marks, regeneration on new commits. Differentiators: a prompt per stop that the reviewer answers, editable order, works without a key.

### Gaps
- No controlled study was found in this lane comparing AI ordering with alphabetical order (another lane may cover research).

## Which products have a chat for questions about the pull request, and where does it live?

### Takeaway
Chat is nearly universal and lives in one of two places: PR comment threads (public to the team) or a private side panel in the vendor's own UI.

### Cited Findings
- In PR comments: Greptile [docs](https://www.greptile.com/docs/code-review/first-pr-review), CodeAnt [docs](https://docs.codeant.ai/pull_request/features/code_review), Qodo [docs](https://docs.qodo.ai/code-review), Sourcery [docs](https://docs.sourcery.ai/Code-Review/), PR-Agent /ask [repo](https://github.com/the-pr-agent/pr-agent), Gemini enterprise [docs](https://docs.cloud.google.com/gemini/docs/code-review/review-repo-code).
- Private panel: Copilot Chat on github.com [docs](https://docs.github.com/en/copilot/tutorials/explore-pull-requests); Codex desktop [docs](https://learn.chatgpt.com/docs/code-review.md?surface=app); CodeRabbit Explain [docs](https://docs.coderabbit.ai/explain); Devin Review [docs](https://docs.devin.ai/work-with-devin/devin-review); cubic [docs](https://docs.cubic.dev/code-review-platform/ai-sidebar.md); Graphite [pricing](https://graphite.com/pricing); Stage [site](https://stagereview.app/).
- Linear: reply on a finding to ask for reasoning. — [docs](https://linear.app/docs/review-agent)

### Inferences
- A private panel suits learners (no public "dumb questions"). Answers should cite file and line, and the tool should offer to turn a question into a public review comment only on the user's action.

### Gaps
- Retention of private chat history across sessions was not documented for any product checked.

## Which products have features aimed at learning or mentoring? What happened to them?

### Takeaway
No current mainstream product found has a feature that teaches the human reviewer or checks their understanding. Korbit, which marketed an AI mentor, was acquired in May 2026 by a security company.

### Cited Findings
- Korbit's 2023 Series A post described an "AI Mentor" that reviews and teaches engineers how to fix issues (search; old, 2023). — [Korbit blog](https://www.korbit.ai/post/korbit-closes-11-million-series-a.html)
- May 6, 2026: Boost Security acquired Korbit.ai; the announcement talks about code review and AI-native SAST and does not mention mentoring. — [Boost Security, 2026-05-06](https://boostsecurity.io/blog/announcing-two-acquisitions-and-a-funding-round). Secondary sites say the Korbit service stopped around Sept 2025 (search, unconfirmed).
- Suggests what to verify per file (cubic tour); "what to double-check" per chapter (Stage). These are review aids, not learning tracking. — [cubic](https://docs.cubic.dev/code-review-platform/ai-sidebar.md), [HN](https://news.ycombinator.com/item?id=47796818)
- Quiz-before-merge exists only as individual experiments in repos, including one team that removed its CodeRabbit-based quiz gate in Nov 2026 (search). — [calstar/STAR PR 156](https://github.com/calstar/STAR/pull/156), [VirusPC PR 641](https://github.com/VirusPC/edges-brain-viruspc/pull/641). Design: a mandatory gate may be rejected; make checks optional.
- Survey: of those with an opinion, 42% said substantive feedback from seniors to juniors decreased and 26% increased (36% of all did not know). 26% were very confident they understand AI-written PRs as thoroughly as human-written; 58% understand intent but not every detail; 11% mostly check that it runs. — [LeadDev report, 2026-11, CodeRabbit-sponsored](https://leaddev.com/wp-content/uploads/2026/11/FINALL-AI-Code-Review-Report-2026.pdf)

### Inferences
- Learning-first is the clearest open position. Korbit's exit does not show whether learning sells; its current owner's framing is security.

### Gaps
- Whether Korbit posted its own shutdown notice. Whether any coding tool's "learning mode" applies to PR review was not checked.

## What do users complain about?

### Takeaway
Noise and false positives lead, followed by trust on complex changes, over-reliance and cost; rubber-stamping is a real concern but the evidence is weaker.

### Cited Findings
- Study of CodeRabbit comments: 31,073 review-feedback pairs, 10,191 PRs, 239 repos; 36.4% accepted, 7.3% discussed, 56.3% rejected, mainly false positive, redundant/out of scope, or against developer intent. — [arXiv 2607.03316, 2026-07](https://arxiv.org/abs/2607.03316). Design: do not add another stream of inline comments.
- Survey: 70% worry about false positives/noise, 67% find it hard to trust AI judgment on complex changes, 54% fear over-reliance, 44% cite cost, 23% lack of transparency; 42% say AI review clearly worth it, 15% not. — [LeadDev report, 2026-11](https://leaddev.com/wp-content/uploads/2026/11/FINALL-AI-Code-Review-Report-2026.pdf)
- Longitudinal study: approval rate rose about 14.5 points and inline comments fell 22% as reviewers gained experience with agent PRs; authors cannot establish causality (search). — [arXiv 2606.22721, 2026-06](https://arxiv.org/pdf/2606.22721)
- HN users praise turning off "poems and sequence diagram noise" and complain of comment walls (search, anecdotal). — [HN](https://news.ycombinator.com/item?id=46295395)
- Stage launch thread: AI narrative can mislead, reviewers may look only at highlighted items, no "why" without the original task. — [HN](https://news.ycombinator.com/item?id=47796818). Design: always show what the guide did not cover, require visiting or explicitly skipping every group, pull in the ticket.
- Cost: usage billing per review spread in 2026 (CodeRabbit, Copilot credits, Bugbot, Linear $2.60 Deep, Claude tokens). — [CodeRabbit pricing](https://www.coderabbit.ai/pricing), [Linear docs](https://linear.app/docs/review-agent), [Claude costs](https://code.claude.com/docs/en/code-review-costs.md). Design: BYO key, cache per head SHA, show cost.

### Inferences
- A tool that produces understanding, not findings, avoids most of the noise complaint; its own risk is a confident wrong explanation anchoring the reviewer.

### Gaps
- Independent, neutral comparisons of human-facing features (not bug-catch benchmarks) were not found. A Signal65 false-positive comparison (March 2026) surfaced in search but was not opened or checked for sponsorship.

## What gap remains for a human-centered, learning-first tool?

### Takeaway
Guided order, chat and risk labels are taken; what was not found anywhere is an open tool that budgets the human's effort, makes the human state a judgment before showing the AI's, teaches from the diff, and keeps a personal record of what was understood and shipped.

### Cited Findings
- Nearest open-source product lacks chat, risk and learning features on the pages read. — [Guided Review](https://github.com/nshntarora/guidedreview)
- Nearest hosted equivalents are proprietary: [cubic](https://docs.cubic.dev/code-review-platform/ai-sidebar.md), [CodeRabbit Explain](https://docs.coderabbit.ai/explain), [Linear Guides](https://linear.app/docs/reviews), [Stage](https://stagereview.app/).
- Market direction includes AI approvals and no-human merges (Copilot, Devin, Linear, Claude, Macroscope). — [Copilot](https://blog.github.com/changelog/2026-10-28-copilot-code-review-merge-with-confidence-with-max-and-approvals/), [Claude Approvals](https://code.claude.com/docs/en/approvals.md). Design: the tool should never auto-approve; it helps the human decide.

### Inferences
- MVP differentiators: (1) effort budget with reasons and a per-repo policy file; (2) "predict first" prompts before revealing AI risk notes; (3) hints then explanation; (4) local record per PR (head SHA, groups read or skipped, questions, decisions, concepts to revisit); (5) no backend, BYO model; (6) import bot findings and publish a `linear:extension` risk score.
- A personal record is the piece least likely to be absorbed by vendors' team-level products.

### Gaps
- "Not found" is bounded by this search; a small project with these features could exist. No check of Chrome Web Store listings beyond search results.
