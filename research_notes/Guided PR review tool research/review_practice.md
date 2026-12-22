# Human code review practice: guidance and evidence (state as of December 2026)

Labels: **[OG]** official guide, **[ES]** empirical study, **[EO]** expert opinion, **[VD]** vendor data. "Older" marks pre-2024 sources.

## What do the main industry guides say about what to look for and how to navigate a change?

### Takeaway
Google's guide gives a three-step path (decide whether the change should exist, review the main logic for design problems first, then the rest), a list of dimensions led by design, and an approval bar of "improves code health", not perfection. It is older but still the most concrete public reviewer guide.

### Cited Findings
- [OG, older, undated living page] Navigation: (1) read the description and ask if the change should exist at all; (2) review first the files with the most logical change and send major design comments at once; (3) review the rest in a logical order, skipping none; reading tests first can help show intent. — [Google, Navigating a CL](https://google.github.io/eng-practices/review/reviewer/navigate.html). Design: the guided order should have these three phases, with an explicit "stop here, the design is wrong" exit after phase 2.
- [OG, older] Check design, functionality (edge cases, concurrency, user-facing behavior), complexity and over-engineering, tests (would they fail if the code broke), naming, comments, style, consistency, documentation, and surrounding context; also note good things. — [Google, What to look for](https://google.github.io/eng-practices/review/reviewer/looking-for.html). Design: use as the default lens set, shown per hunk or per phase.
- [OG, older] Review every human-written line assigned to you; generated code and data can be scanned; say which parts you reviewed if only part; bring in a qualified reviewer for security, privacy or concurrency. — [same](https://google.github.io/eng-practices/review/reviewer/looking-for.html). Design: track and state coverage; classify generated files; flag specialist areas.
- [OG, older] Approve once a change clearly improves overall code health, even if imperfect; prefix optional or educational points with "Nit:". — [Google, Standard of code review](https://google.github.io/eng-practices/review/reviewer/standard.html). Design: separate blocking from learning comments.
- [OG, 2020 book, older] Three approvals (peer LGTM for correctness and comprehension, owner, readability), often held by one person; changes generally about 200 lines at most; feedback within 24 working hours; code is a liability. — [Software Engineering at Google, ch. 9](https://abseil.io/resources/swe-book/html/ch09.html). Design: "correct and comprehensible", "fits here" and "idiomatic" are separate questions a tool can ask separately.
- [OG, older] 100 lines is usually reasonable, 1000 usually too large; file spread counts too (200 lines over 50 files is usually too large); reviewers may reject for size alone; a change should be self-contained and include tests. — [Google, Small CLs](https://google.github.io/eng-practices/review/developer/small-cls.html). Design: effort and "ask to split" must use file count and number of concerns, not only lines.
- [OG, older] Respond within one business day; do not interrupt focused work; for a change too large to review soon, ask for a split or at least comment on design. — [Google, Speed of code reviews](https://google.github.io/eng-practices/review/reviewer/speed.html).
- [ES, 2025] Think-aloud study (10 participants, 34 reviews): an orientation phase (context, rationale) then an analytical phase (understand, assess, plan the rest), resembling recognition-primed decision-making. — [Heander et al., arXiv 2507.09637 / EMSE](https://arxiv.org/abs/2507.09637). Design: an explicit orientation screen before any code.
- [ES, 2025] 10 experienced reviewers, 25 reviews: context building first, then reading, testing and discussion; strategies are opportunistic; reviewers compare the implementation with their expected and ideal solution. — [Code Review Comprehension, arXiv 2503.21455](https://arxiv.org/abs/2503.21455). Design: guided order should be a default that the reviewer can leave; prompt "how would you have done this?" before showing the diff.

### Inferences
- A good flow is: intent, expected approach (reviewer's guess), core logic, dependents, tests and periphery, verdict.

### Gaps
- Microsoft, and other company guides, were not read directly in this pass.

## What does research say about the best order to read files and hunks?

### Takeaway
The best-supported principle is grouping related change parts and supplying information before it is needed. The measured effect of ordering on defect finding is not reliably established.

### Cited Findings
- [ES, 2017, older] Mixed methods (12 interviews, survey of 201, 292 logged review sessions, literature): an optimal order is mainly an optimal grouping by relatedness. Six principles: group related parts; provide information before it is needed; on conflict prefer grouping; treat tightly related parts as chunks; ideally show closely related parts on screen together; use rules the reviewer understands and make the grouping explicit. — [Baum, Schneider, Bacchelli, ICSME 2017](https://tobiasbaum.github.io/rp/optimalordering.pdf). Design: these are directly implementable; show why each group and step is there.
- [ES, 2017, older] Reviewers often follow the tool's next file although they consider that order suboptimal; the authors say the problem is more pronounced for less knowledgeable reviewers. They also propose removing clearly unimportant parts from scope rather than ranking by importance. — [same](https://tobiasbaum.github.io/rp/optimalordering.pdf). Design: the default order has real power, especially over juniors; collapse noise.
- [ES, 2019, older] Experiment with 50 mostly professional developers: working memory is moderately associated with finding delocalized defects only; small changes are reviewed significantly more effectively; no reliable conclusion that ordering changes efficiency. — [Baum, Schneider, Bacchelli, EMSE 2019](https://tobiasbaum.github.io/rp/memoryCodeOrderAndReview.pdf). Design: do not claim ordering is proven to find more bugs; put cross-file relationships side by side.
- [ES, 2025] 23,241 GitHub PRs from 100 Java and Python repos, order inferred from comment order: 44.6% non-alphabetical; among reported strategies, 20.6% largest-diff-first, 17.6% by similarity to title and description, 29% of PRs with both production and test files test-first. — [Bouraffa et al., arXiv 2506.10654](https://arxiv.org/abs/2506.10654). Design: no single order; offer a few named strategies.
- [ES, 2019, older] A model that skipped parts unlikely to draw remarks would skip about 25% of change parts while missing about 1% of remarks, mostly via simple syntactic rules; some developers objected. — [Baum et al., arXiv 1812.09510](https://arxiv.org/abs/1812.09510). Design: simple transparent rules for skimmable hunks go a long way; let the user expand them.

### Inferences
- "Core first" (Google) and "information before needed" (Baum) can conflict; a dependency-aware order inside concern groups reconciles them.

### Gaps
- No controlled study was found of LLM-generated reading order or walkthroughs versus file order.

## Is there a file-position bias in review tools?

### Takeaway
Yes. Files shown later get fewer comments, and in an experiment one defect type was much less likely to be found when its file was last.

### Cited Findings
- [ES, 2022, older] 219,476 PRs from 138 Java projects: files shown earlier received more comments, controlling for confounds. Experiment with 106 participants: for one of two seeded defects, 64% lower odds of detection when its file was last rather than first; the other defect was unaffected. — [Fregnan et al., ESEC/FSE 2022](https://arxiv.org/abs/2208.04259). Design: put risky files first; do not let alphabetical order decide; track unviewed hunks. Note that the 64% is odds, not probability, and applies to one defect type.

### Inferences
- Any order, including an AI-chosen one, will transfer its bias to what it places late, so a wrong risk ranking can actively hide defects.

### Gaps
- No replication of the effect size on current GitHub UI or with AI-assisted review was found.

## Does reviewing tests first help? Do checklists or strategies help novices?

### Takeaway
Test-first moves attention rather than adding it. Checklists help somewhat, depending on task, without a strong link to performance. AI findings anchor where reviewers look, and delegating to AI harms learning unless the person engages to understand.

### Cited Findings
- [ES, 2019, older] 93 developers, over 150 reviews, plus interviews and survey of 103: test-driven review found the same share of production defects, more test defects, fewer production maintainability issues; most developers prefer production code first. — [Spadini et al., ICSE 2019](https://repository.tudelft.nl/record/uuid:b275d9ed-47b7-432a-8d22-4e1456a9ff7c). Design: offer test-first as an option (e.g. when test quality is the concern), not the default.
- [ES, 2022, older] 70 participants, mostly novice reviewers; ad hoc vs checklist vs guided checklist. Guided checklist helped more on a simple review, plain checklist on a complex one; no strong relationship between guidance and performance; higher cognitive load went with better performance. — [Gonçalves et al., EMSE 2022](https://link.springer.com/article/10.1007/s10664-022-10123-8). Design: guidance should not remove the effort; keep prompts short and specific.
- [ES, 2024 preprint] 29 expert reviewers: starting from an LLM review concentrated attention on flagged locations; more low-severity issues found, no more high-severity; no time saved, no added confidence. — [Tufano et al., arXiv 2411.11401](https://arxiv.org/abs/2411.11401v3). Design: let the reviewer form a view before showing AI findings; never present AI findings as coverage.
- [ES, 2026] Randomized experiments on learning a new library (main study 52 participants): AI users scored significantly lower on the quiz (Cohen's d about 0.74) with no significant time saving; patterns built on conceptual questions or asking for explanations preserved learning, delegation did not (pattern subgroups are small and not causal). Coding task, not review. — [Shen and Tamkin, arXiv 2601.20245](https://arxiv.org/abs/2601.20245); full results at [HTML v3](https://arxiv.org/html/2601.20245v3). Design: Q&A should favor concepts and ask the user to explain or predict first.
- [ES, 2026] 69 participants writing code with and without AI: AI much raised task completeness but answers about one's own code dropped 12.5%. Writing, not review. — [Martin-Lopez et al., TSE 2026](https://doi.org/10.1109/tse.2026.3679627). Design: a record of what the author can explain is worth keeping.

### Inferences
- "Question first, answer second" is consistent with the anchoring and skill-formation results, but has not been tested in PR review.

### Gaps
- No study was found on junior engineers' learning from LLM-guided code review.

## What limits on size, duration and inspection rate does the evidence support?

### Takeaway
Small is better is robust; the exact numbers (200 to 400 lines, under 300 to 500 LOC per hour, under 60 to 90 minutes) come mainly from one 2006 vendor study and are heuristics.

### Cited Findings
- [VD/ES, 2006, older] SmartBear's Cisco study: 10 months, 2,500 reviews, 3.2M LOC, 50 developers. Its conclusions: under 200 LOC, not over 400; under 300 LOC/hour best, under 500 still good; total under 60 minutes, not over 90; authors who annotate before review have far fewer defects (correlational; authors presume self-review). — [Code Review at Cisco Systems](https://static0.smartbear.co/support/media/resources/cc/book/code-review-cisco-case-study.pdf). Design: use as soft budgets, labelled as heuristics.
- [VD, 2006] Weaknesses: the publisher sells a review tool; reviews over 1500 LOC/hour, over 2000 LOC or under 30 seconds were discarded; the 60-minute fatigue point is taken from earlier literature; "defects" are tool-logged. — [same](https://static0.smartbear.co/support/media/resources/cc/book/code-review-cisco-case-study.pdf).
- [ES, 2019, older] Review effectiveness is significantly higher for small changes (experiment). — [Baum et al.](https://tobiasbaum.github.io/rp/memoryCodeOrderAndReview.pdf)
- [ES, 2015, older] At Microsoft (1.5M comments, five projects) the more files in a change, the lower the share of useful comments; reviewers' useful share rises sharply in their first year. — [Bosu, Greiler, Bird, MSR 2015](https://www.microsoft.com/en-us/research/publication/characteristics-of-useful-code-reviews-an-empirical-study-at-microsoft/). Design: file count is a risk/effort input; newcomers to a codebase need context help.
- [ES, 2018, older] Google (9M reviews): median change 24 lines, over 35% one file, about 90% under 10 files, median full review latency under 4 hours, under 25% have more than one reviewer. — [Sadowski et al., ICSE-SEIP 2018](https://sback.it/publications/icse2018seip.pdf)
- [VD, 2026] LinearB (2026 benchmarks, page dated Nov 2026): AI-assisted PRs 2.6x larger than unassisted; agentic PRs wait 17.6 h vs 3.4 h for pickup at p75; 30-day merge rate 32.7% vs 84.4%. Sample size not on the page. — [LinearB](https://linearb.io/resources/ai-code-review-bottleneck). Design: large AI PRs are the common hard case; support splitting into chapters and sessions.

### Inferences
- A time estimate can be shown as LOC (excluding generated and moved code) divided by a 300 to 500 LOC/hour ceiling, adjusted up for risk; split into sessions above 60 minutes. This calibration is not validated.

### Gaps
- No modern independent replication of the rate and duration thresholds was found.
- Secondary sources report LinearB size percentiles that I did not verify in the original report.

## What do reviews find in practice, and what is the biggest obstacle?

### Takeaway
Reviews mostly yield maintainability improvements and knowledge transfer, fewer defects than expected; the main obstacle is understanding the change and why it was made.

### Cited Findings
- [ES, 2013, older] Microsoft: finding defects is the top motivation, but defect comments were only the fourth of nine categories (78, 14%); other benefits are knowledge transfer, awareness, alternative solutions; change understanding is the key aspect and main challenge, and tools meet few of those needs. — [Bacchelli and Bird, ICSE 2013](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/ICSE202013-codereview.pdf). Design: the orientation step (why, what) is the highest-value feature.
- [ES, 2009, older] About 75% of defects found in review affect evolvability, not visible function (388 industrial and 371 student defects). Read via search summary only. — [Mäntylä and Lassenius](https://mmantyla.github.io/wiki/What+Types+of+Defects+Are+Really+Discovered+in+Code+Reviews%253F.html)
- [EO with data, 2015, older] Reviews often do not find functionality issues that should block submission; effective review needs specific skills; social aspects matter. — [Czerwonka, Greiler, Tilford](https://www.microsoft.com/en-us/research/publication/code-reviews-do-not-find-bugs-how-the-current-code-review-best-practice-slows-us-down/). Design: do not sell review as a substitute for tests; prompt running or testing for behavior.
- [ES, 2018, older] Google introduced review mainly for understandability and maintainability; developers expect education, norms, gatekeeping and accident prevention. — [Sadowski et al.](https://sback.it/publications/icse2018seip.pdf)
- [ES, 2018, older] 900 comments from three OSS projects show seven information needs, e.g. knowing the uses of changed methods and variables. — [Pascarella et al., CSCW 2018](https://repository.tudelft.nl/record/uuid:f80c7da6-6215-4a89-b20d-d98a1a02c350). Design: one-click "who calls this" and rationale lookup.
- [ES, 2026] AIDev data: 61.38% of 33,596 AI-generated PRs had no recorded review; in same-repo comparison, human-only review was 8.08% (AI) vs 25.21% (human), and agent steering was 25.92% vs 1.63% of human comments. Recorded review activity is not evidence of human evaluation. — [arXiv 2605.02273, EASE 2026](https://arxiv.org/html/2605.02273v1). Design: record what the human actually examined and understood, separately from bot activity and approval.
- [EO, July 2026] Greiler names two failure modes: review "surrender" (cannot keep up, superficial or skipped) and "exploitation" (authors shift verification onto reviewers); recommends author-side evidence of what was understood, chosen and verified, and keeping independent verification, accountable sign-off, risk detection and shared understanding. She proposes a SCOPE model of proportional escalation. — [Greiler](https://michaelagreiler.com/codereview-surrender-exploitation/). Design: an author mode that produces that evidence; a record that supports sign-off.

### Inferences
- For AI-written PRs there may be no author who understands the code, so the knowledge-transfer value depends on the reviewer building that understanding.

### Gaps
- The names of Pascarella's seven needs were not extracted. SCOPE's levels were not read.

## What triage models and comment conventions exist?

### Takeaway
Ship / Show / Ask is a simple author-side depth model; Conventional Comments gives parseable intent and blocking status. Neither was found to have outcome evidence.

### Cited Findings
- [EO, 2021, older] Ship (merge to mainline without review), Show (open a PR, merge without waiting, review after), Ask (wait for discussion); the author chooses; relies on CI and feature flags. — [Rouan Wilsenach, martinfowler.com](https://martinfowler.com/articles/ship-show-ask.html). Design: map the tool's risk rating to suggested depth (skim after merge / standard / deep), with the human deciding.
- [EO, older, living spec] Format `label [decorations]: subject`; labels include praise, nitpick, suggestion, issue, todo, question, thought, chore, note; decorations blocking, non-blocking, if-minor. — [Conventional Comments](https://conventionalcomments.org/). Design: draft comments in this format; make the human pick blocking status.

### Inferences
- Importance (how much it matters) and effort (how long to understand) should be two separate ratings: a one-line permission change is high risk and low volume.

### Gaps
- No validated public scoring model for review depth from change features was found in this pass.
