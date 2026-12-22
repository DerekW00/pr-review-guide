# Code review practice in the AI-agent era (state as of December 2026)

## What is the bottleneck, and what data supports that?

### Takeaway
Named practitioners and several datasets agree that review and verification, not writing, is now the constraint. The data is mostly vendor telemetry or surveys, the numbers do not agree with each other, and none is a controlled experiment on review.

### Cited Findings
- [Jul 2026 or later] GitHub Octoverse (28 Oct 2026): by September 2026 over 40% of pull requests started with an agent's first draft (17% in March), about 110 million that month. 87% of agent-started PRs changed multiple files against 79% of others. 90% merged within two weeks against about 86%. "Agent-started" counts only detected agents. The report does not measure review quality. — [GitHub Blog](https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/). Design: a large share of PRs on GitHub are agent drafts, so multi-file reading order matters; detect authorship but do not rely on it.
- [Jul 2026+] Sonar 2027 State of Code (12 Nov 2026; 1,026 developers and managers; Sonar sells verification tools): 76% generate AI code faster than they can verify it; 53% spend more time reviewing than creating (18% before AI); 39% completely agree AI code is always checked before commit; 94% do not fully trust it; 23% have well-defined AI-specific guidelines or checks. — [Sonar press release](https://www.sonarsource.com/company/press-releases/sonar-releases-2027-developer-survey-report/). Design: review time budgets are a real user need; most teams have no written policy, so ship sensible default risk rules.
- [Jul 2026+] Stack Overflow Developer Survey (6 Oct 2026; 30,000+ respondents, 169 countries): nearly half trust AI output when they can verify it; 6.6% would trust it for important decisions; 78.7% say source attribution is important. — [Stack Overflow](https://stackoverflow.co/company/press/archive/stack-overflow-annual-developer-survey-ai-trust-conditional/). Design: every explanation and answer should cite file and line.
- [Jul 2026+] Faros AI "Speed Trap" (blog 18 Sep 2026, updated 10 Dec; telemetry, 22,000 developers, 4,000 teams; vendor): merges with no review up 76.3% (the earlier 2026 report said 31.3%); monthly incidents up 125.4%; time in QA up 300.6%; PR size up 71.8%; incidents per PR up only 14.5% (earlier report: 242.7%). Associations with high AI adoption, not causal. — [Faros](https://www.faros.ai/blog/ai-speed-trap-takeaways)
- [First half 2026] Faros AI Engineering Report 2026 (blog 21 May 2026): median time in PR review up 441.5%, time to first review up 156.6%, PR size up 51.3%, files per PR up 59.7%, bugs per PR up 54%. — [Faros](https://www.faros.ai/blog/ai-code-quality-senior-engineer-review-burden)
- [Jul 2026+] LinearB (page 10 Nov 2026; 2026 benchmarks, about 8.1M PRs; vendor): agentic PRs wait 5.3x longer for a reviewer (P75 17.6 h against 3.4 h); 32.7% of AI PRs merge within 30 days against 84.4% of unassisted; AI-assisted PRs are 2.6x larger. — [LinearB](https://linearb.io/resources/ai-code-review-bottleneck). This conflicts sharply in spirit with Octoverse's 90% two-week merge rate for agent-started PRs; populations and definitions differ.
- [Jul 2026+] Longitudinal study of one company with a "2x" AI mandate (arXiv 2 Jul 2026; 802 developers, 196,212 PRs, Jan 2024 to Apr 2026): per-developer PRs 21.2 to 44.3 per month; PRs with any human review 89% to 68%; AI review coverage about 19% to 84%; per-reviewer load about doubled. Merge rate flat and revert rate slightly down (authors call these coarse short-horizon proxies). Not randomized. — [arXiv 2607.01904](https://arxiv.org/html/2607.01904v1)
- [Older/first half] DORA (10 Mar 2026): names a "verification tax", time saved writing is re-spent checking output; 2025 DORA found 30% of developers have little or no trust in AI code. — [dora.dev](https://dora.dev/insights/balancing-ai-tensions/). I found no 2026 annual DORA report; a model-based ROI report (v2026.1) exists. — [DORA errata](https://dora.dev/ai/roi/errata/)
- [First half 2026] METR (24 Feb 2026): the early-2025 RCT found tasks took 19% longer with AI; the late-2025 rerun estimated -18% time (CI -38% to +9%) for returning developers and -4% (CI -15% to +9%) for new ones. METR calls this very weak evidence because of selection effects. It does not measure review. — [METR](https://metr.org/blog/2026-02-24-uplift-update/)
- [Jun 2026, search snippet only] GitClear (623M changed lines, 2023 to 2026): block duplication up 81%, refactoring down 70%, two-week churn up 15%. — [GitClear](https://gitclear.com/the_ai_code_quality_maintainability_gap)

### Inferences
- Do not quote a single headline number in product copy; cite direction ("review load is up") and source.
- The tool's value is to direct scarce attention, not to add more comments.

### Gaps
- CodeRabbit's report (Dec 2025, 470 PRs, about 1.7x more issues in AI code) was only seen as cited by Faros and Osmani, not read at source.
- Original Faros report PDFs and GitClear report were not opened.
- Firecrawl credits ran out mid-research, so later sources were read through WebSearch/WebFetch only.

## Which parts must humans do, and which can go to AI or automation?

### Takeaway
Consensus: machines take bug hunting, style, tests and much line reading; humans keep the decision to build, risky paths, architecture, judging evidence, and accountability.

### Cited Findings
- [Jul 2026+] Anthropic Claude Code team (Addy Osmani, Morgan Westlee Lunt, Qing Wang, 15 Oct 2026): humans keep deciding whether to build (direction, taste, scope), risky code (billing, auto-updater, CI workflows), architecture others will copy, reading evidence (test output, commands, screenshots, reviewer findings) and owning outcomes. "You land it, you own it." — [claude.dev](https://claude.dev/blog/solving-code-review-at-anthropic/). Design: these five are a ready-made checklist for the "your judgment needed" panel.
- [First half 2026] Addy Osmani (15 Jun 2026): humans keep accountability, whether it should be built, high-blast-radius gates and unstated requirements; AI reviews are "sensors, not verdicts". He cites a 146-PR, four-tool study where 93.4% of flagged locations were caught by only one tool. — [addyosmani.com](https://addyosmani.com/blog/agentic-code-review/). Design: treat any one AI reviewer's silence as weak evidence; never show "no issues" as "safe".
- [Jul 2026+] David Poll, who leads GitHub's PR/code review team, says the question is not whether to read but whether attention goes where it is useful (quoted in Ankit Jain, 21 Nov 2026). — [The New Stack](https://thenewstack.io/ai-agent-code-review/). Design: this is the product thesis: route attention.
- [Jul 2026+] Charity Majors (podcast 12 Aug 2026): code review is overrated; humans are better at deciding what to build than reading for bugs; shipping unread code is "when, not if", with trust from tests, evals and conformance testing. — [Pragmatic Engineer](https://newsletter.pragmaticengineer.com/p/stop-being-skeptical-about-ai-for)
- [Older, Sep 2025] Sean Goedecke: the best review is structural (does this belong in the codebase, can existing systems be reused); rubber-stamp reviewers over-trust agents. — [seangoedecke.com](https://www.seangoedecke.com/ai-agents-and-code-review/). Design: the guide should ask "should this exist / what existing code does this duplicate" before line detail.
- [LLVM policy, page shows updated 22 Dec 2026] LLVM requires contributors to review AI output before asking maintainers, be able to answer questions about it, disclose AI use, write PR descriptions themselves; automated tools may not post comments without human review. — [llvm.org](https://llvm.org/docs/AIToolPolicy.html). Design: never auto-post AI text to a PR; every posted comment should be written or explicitly approved by the human. This matters for adoption by open-source projects.

### Inferences
- Human-only items (intent fit, scope, architecture, accept-risk, merge) should be explicit fields the user fills, not text the model generates.

### Gaps
- No controlled study found comparing defect escape for human-only, AI-only and combined review.

## What review workflows are recommended?

### Takeaway
Risk tiers set by the change, AI first pass, evidence in the PR, small or stacked PRs, and containment (flags, rollback) are the most repeated recommendations. Reviewing intent or specs instead of every line is rising but less settled.

### Cited Findings
- [Jul 2026+] Anthropic's layers (15 Oct 2026): agent verifies and a fresh-context subagent reviews before the PR; parallel AI finders with verifier agents, findings tagged Important/Nit/Pre-existing; separate security pass; required CI; risk-based human approval set by a classifier; merge queue, flags, gradual release; detection and rollback. Tiers: Low (docs, copy, internal, additive behind a flag) 0 human approvals; Medium (ordinary product changes, caching, auto-updater, system prompts) 1; High and always-two paths 2. An agent approval never counts as a person's; the person directing the agent counts as a required reviewer; approval covers one commit. Reported June to September 2026: merged PRs more than doubled and revert share fell over 40% (self-reported, many changes at once). — [claude.dev](https://claude.dev/blog/solving-code-review-at-anthropic/). Design: rate the change, not the author; invalidate the user's "reviewed" marks when new commits arrive.
- [Jul 2026+] InfoQ on reaction (29 Oct 2026): about 59% of flagged findings were in pre-existing code; one PR ran 50+ review-fix rounds; the team lacks circuit breakers. A commenter asked whether agent instruction files fall in the low tier; unanswered. — [InfoQ](https://www.infoq.com/news/2026/10/anthropic-code-review/). Design: treat CLAUDE.md/AGENTS.md/prompt/CI edits as risky even though they look like docs.
- [First half 2026] Meta RADAR (arXiv 28 May 2026): 535K diffs reviewed, 331K landed; eligibility gates, static heuristics, ML Diff Risk Score, LLM review with confidence of at least 8/10, deterministic validation. Reverts about 1/3 and incidents about 1/50 of non-RADAR diffs (observational, lower-risk diffs are selected in). Blocklisted paths, SOX-scoped and open-source diffs are excluded. — [arXiv 2605.30208](https://arxiv.org/html/2605.30208v1). Design: deterministic path/pattern rules should set a floor that the LLM score cannot lower.
- [Feb 2026] OpenAI "harness engineering" (11 Feb 2026): in an all-agent-written internal product, humans may review PRs but are not required to; agent-to-agent review does most of it; merge gates are minimal. — [OpenAI](https://openai.com/index/harness-engineering/)
- [Feb 2026] Stripe (19 Feb 2026): over 1,300 merged PRs a week are entirely agent-produced and every one is human-reviewed. — [Stripe](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents-part-2)
- [Jun 2026] Osmani: match depth to blast radius; refuse review until the PR states purpose, is not an unexplained huge diff and shows test output; read test changes before code because agents may rewrite assertions; watch for weakened CI gates; keep a decision log with goals and rejected alternatives. — [addyosmani.com](https://addyosmani.com/blog/agentic-code-review/). Design: default reading order: intent, test/CI changes, risky core, callers, then mechanical files.
- [Undated guide, 2026] Simon Willison: do not file PRs with code you have not reviewed; keep them small; give the goal; validate agent-written descriptions; include evidence of manual testing, screenshots or video. — [simonwillison.net](https://simonwillison.net/guides/agentic-engineering-patterns/anti-patterns/). Design: offer an author mode that checks these before requesting review, and flag missing evidence in reviewer mode.
- [Jul 2026+] Ankit Jain (CEO of Aviator, a vendor; 21 Nov 2026): reviewer reads intent and scope, acceptance criteria with evidence from a verifier with no authoring context, and decisions made; the merger still owns it. — [The New Stack](https://thenewstack.io/ai-agent-code-review/). Design: show intent, evidence and decisions above the diff.
- [Jul 2026+] Geoffrey Litt (2 Jul 2026): replace the alphabetical raw diff with a "literate diff": background, intuition, then changes in logical order with prose and snippets. — [geoffreylitt.com](https://www.geoffreylitt.com/2026/07/02/understanding-is-the-new-bottleneck). Design: direct support for guided reading order.
- [Jul 2026+] GitHub stacked PRs became generally available 6 Oct 2026 (public preview 30 Jul). — [GitHub changelog](https://github.blog/changelog/2026-10-06-stacked-pull-requests-generally-available/). Design: handle stacks (review context across layers, keep progress across rebases).
- [Mar 2026] DORA: move AI feedback to the author earlier, keep changes small, use context-aware agents before human review, reconsider what review is for. — [dora.dev](https://dora.dev/insights/balancing-ai-tensions/)

### Inferences
- Risk and effort rating should be explainable (which rule or signal fired), overridable, and calibrated from the repo's reverts.
- "Skim" or "skip" recommendations need a deterministic floor for auth, billing, migrations, CI, deleted/skipped tests, agent instruction files.

### Gaps
- No primary 2026 review-process post found for Google, Uber, Shopify (review practice), Vercel, Sourcegraph or Graphite. Cursor's was not researched in depth.
- No evidence found on the best file reading order for defect detection in AI-era PRs.

## What do experts say about accountability and comprehension?

### Takeaway
Accountability stays with the human who merges or directs the agent; whether that human must have read every line is disputed. "Comprehension debt" and "cognitive debt" are the common terms, and there is early experimental evidence that delegating to AI hurts learning while questioning it does not.

### Cited Findings
- [Mar 2026, secondary] "Comprehension debt" (Osmani, 14 Mar 2026): the growing gap between code that exists and code any person understands; review used to spread knowledge. — [O'Reilly Radar](https://oreillyradar.substack.com/p/comprehension-debt-the-hidden-cost) (seen via search snippet). "Cognitive debt" is attributed to Margaret-Anne Storey in the same coverage.
- [Jan 2026] Anthropic RCT (29 Jan 2026; 52 mostly junior engineers learning an unfamiliar library): AI group quiz about 50% against 67% for hand-coding, largest gap in debugging; speed gain not significant. Higher-scoring patterns (65%+): generate then ask to understand; ask for code with explanation; ask only conceptual questions (small subgroups, n=2, 3, 7; associations only). Delegation and iterative AI debugging scored under 40%. — [Anthropic](https://www.anthropic.com/research/AI-assistance-coding-skills). A later write-up says a revised version reports 15.4% lower, unverified — [Sulat](https://news.sulat.com/2026/11/30/osmani-critical-thinking-agents/). Design: the strongest evidence for learning features: prompt conceptual questions and self-explanation, do not just deliver verdicts.
- [Jul 2026+] Litt: will not send code, or finish reviewing others', until passing about five questions on it; the quiz is a "speed regulator"; understanding is needed to participate, not only to verify. Personal practice, not a study. — [geoffreylitt.com](https://www.geoffreylitt.com/2026/07/02/understanding-is-the-new-bottleneck). Design: optional end-of-review quiz scaled to risk, with results in the record.
- [Jul 2026+] Addy Osmani (14 Jul 2026), early-career advice: build judgment on purpose; review agent code closely; keep a log of one sentence per agent mistake and look for patterns; do some work the hard way; calibrate agent autonomy by cost of failure. — [addyosmani.com](https://addyosmani.com/blog/earning-judgment/). Design: per-user log of missed or caught issue types.
- [Jul 2026+] Addy Osmani (3 Nov 2026, seen via a summary): form a hypothesis before asking, define "verified" before seeing results; "You may offload the work and much of the auditing, but not the accountability." — [Sulat](https://news.sulat.com/2026/11/30/osmani-critical-thinking-agents/). Design: ask the user's prediction of risk before revealing the model's.
- [Jul 2026+] LeadDev (16 Dec 2026): juniors who route every question and review comment through an agent can look productive while building less judgment; advice includes asking for several options, working out why the senior's expectation differed, and keeping asking colleagues about business context and past decisions. In a cited study of 131 developers, most still went to colleagues for business logic (65%). — [LeadDev](https://leaddev.com/software-quality/junior-engineers-are-shipping-without-learning). Design: the tool should say when a question needs a teammate, not the model, and help draft it.
- [Jul 2026+] Armin Ronacher (13 Jul 2026): agents remove the friction (reading others' code, asking, coordinating) that kept a team's shared understanding; the failure is silent. — [lucumr.pocoo.org](https://lucumr.pocoo.org/2026/7/13/the-tower-keeps-rising/)
- [Jul 2026+] Anthropic team: nobody keeps a complete mental model of Claude Code and they do not think anyone needs to; they ask for explainers of a slice on demand. — [InfoQ](https://www.infoq.com/news/2026/10/anthropic-code-review/); directly contested by HN commenters in the same article.
- [Jul 2026+] Comprehension audits proposal (arXiv, Oct 2026): responsible people must explain contributions to auditors; in open-source AI projects human review commentary per line fell as code output rose (figures not read). — [arXiv 2610.10064](https://arxiv.org/abs/2610.10064)
- [Jul 2026+] Newcomer study (arXiv, Dec 2026; 266,584 newcomers, 718 repos): human response to first PRs fell 74.8% to 64.3% while overall response held near 88%; human responses associated with 1.90x follow-on PRs, AI-only responses showed no such association. Correlational. — [arXiv 2612.28893](https://arxiv.org/abs/2612.28893). Design: for reviewers of newcomers, help the human respond; do not replace the response.
- Other terms: "vibe coding" and "slop" are used for unreviewed generation; Jain describes an "AI slop registry" of recurring mistakes turned into checks. — [The New Stack](https://thenewstack.io/ai-agent-code-review/)

### Inferences
- Record "what I understood" in the user's own words, tied to a commit SHA, with what was skipped and why. That is an honest comprehension ledger; a checkbox is not.

### Gaps
- No study found testing whether quizzes or guided review improve learning or defect detection in PR review specifically.

## What about rubber-stamping, automation bias and fatigue?

### Takeaway
Unreviewed and shallow-reviewed merges are rising in the data; direct experimental evidence on automation bias in PR review was not found.

### Cited Findings
- [Jul 2026+] Single-company study: substantive human review (with a human-written comment) fell from about 39% to about 21% of PRs while silent approvals stayed near 50%. — [arXiv 2607.01904](https://arxiv.org/html/2607.01904v1). Design: do not count an approval as evidence of understanding; measure the user's own engagement.
- [May 2026] AIDev study (EASE 2026): most AI-authored PRs received no review; when reviewed, agents dominated and humans often appeared as steering agents. — [arXiv 2605.02273](https://arxiv.org/abs/2605.02273)
- [Jan 2026] Open-source study: about 80% of AI-co-authored PRs from non-owners merged without explicit review. — [arXiv 2601.13754](https://arxiv.org/abs/2601.13754) (abstract seen in search results only)
- [Sep 2026] Faros: unreviewed merges up 76.3%, attributed mainly to capacity limits. — [Faros](https://www.faros.ai/blog/ai-speed-trap-takeaways)
- [Jun 2026] Osmani: zero-review merges rose because reviewers could not keep pace; mature teams were hit as hard. — [addyosmani.com](https://addyosmani.com/blog/agentic-code-review/)
- [Jul 2026+] Anthropic measures reviewer noise by author responses (fixed, wrong, intentional, ignored), catalogues incidents as daily evals, caps review rounds and suppresses repeats; 65% to 78% one-round passes (15 Oct 2026). — [claude.dev](https://claude.dev/blog/solving-code-review-at-anthropic/). Design: show few, verified findings; let users mark them wrong; do not repeat.

### Inferences
- Anti-anchoring order: user reads intent and risky hunk and states a view first, then sees AI findings. This is a design inference from the Anthropic study and Osmani's advice, not tested in PR review.
- Long sessions should be chunked by the recommended time budget; show what is left.

### Gaps
- No 2026 controlled experiment found on anchoring by AI review comments or on reviewer fatigue with agent PRs.

## Where do experts disagree?

### Takeaway
The split is about how much code a human reads, not whether a human is accountable. Positions track blast radius, test strength and team size.

### Cited Findings
- "Stop reading": Robert Martin says he does not see 95% of code his agents write and supervises at structure level (Nov 2026) — [The New Stack](https://thenewstack.io/ai-agent-code-review/); Ben Shoemaker, no line-by-line review for most product code (12 Feb 2026) — [benshoemaker.us](https://benshoemaker.us/writing/in-defense-of-not-reading-the-code/) (snippet); Majors calls unread shipping inevitable — [Pragmatic Engineer](https://newsletter.pragmaticengineer.com/p/stop-being-skeptical-about-ai-for).
- Nuance from Majors (27 Jul 2026): not telling anyone to drop review or ship unread code today; lines of code are a poor review artifact; review architecture and intent. — [O'Reilly Radar](https://www.oreilly.com/radar/ai-demands-more-engineering-discipline-not-less/)
- "Keep understanding": Litt, Ronacher, Willison (links above).
- Middle: Anthropic moves most reading to machines and keeps humans by risk tier ([claude.dev](https://claude.dev/blog/solving-code-review-at-anthropic/)); Stripe reviews every agent PR ([Stripe](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents-part-2)) while OpenAI's experiment made human review optional ([OpenAI](https://openai.com/index/harness-engineering/)).
- Ray Myers, as summarized by Jain: people who say they do not read code usually still read something (tests, design, high-stakes parts). — [The New Stack](https://thenewstack.io/ai-agent-code-review/)
- Audit reality: a commenter says their SOC 2 reviewer requires a second human on every production change. — [InfoQ](https://www.infoq.com/news/2026/10/anthropic-code-review/)

### Inferences
- The tool should not take a side globally. Let repo policy set the depth per tier, and offer a "learning mode" that reads more than the risk alone would require, since a junior's learning value is a separate axis from merge risk.

### Gaps
- Views of Kent Beck, Birgitta Boeckeler, Mitchell Hashimoto, Thorsten Ball, Steve Yegge and Will Larson on review were not read at primary source; do not attribute review positions to them from this file.
