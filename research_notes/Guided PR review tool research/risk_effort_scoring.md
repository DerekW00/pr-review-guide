# Rating risk and importance of a code change, and estimating review effort

State as of 2026-12-22. "Older" marks pre-2024 material. "Search summary only" marks claims seen in a search result and not opened.

## Which change features predict defects, and how accurately?

### Takeaway
Size, diffusion, history, purpose and author experience carry real but modest signal. The classic model finds about two thirds of defect-inducing changes with roughly one true alarm in three, and reported performance can collapse under realistic class imbalance.

### Cited Findings
- (Older, 2013) Kamei et al. studied six open-source and five commercial projects. Change-level models averaged 68% accuracy, 64% recall and 34% precision. With an effort-aware model, 20% of the inspection effort found 35% of defect-inducing changes. — [Kamei et al., TSE 2013](https://sailresearch.github.io/sail-website/data/pdfs/TSE_ALarge-ScaleEmpiricalStudyOfJust-in-TimeQualityAssurance.pdf)
- (Older, 2013) The factors cover diffusion (subsystems, directories, files, entropy), size (lines added, deleted, prior size), purpose (is it a fix), history (number of developers, file age, unique prior changes) and author experience. Important factors differ by project and between effort-aware and non-effort-aware models. In open source, number of files and "is a fix" raised risk. — [Kamei et al.](https://sailresearch.github.io/sail-website/data/pdfs/TSE_ALarge-ScaleEmpiricalStudyOfJust-in-TimeQualityAssurance.pdf)
- (2025-07) Just-in-time vulnerability prediction on over one million FFmpeg and Linux commits: average PR-AUC on Linux fell from 0.805 (artificially balanced data) to 0.016 (realistic data). — [Nguyen et al.](https://arxiv.org/abs/2507.10729)
- (2025-09) Code language models kept about the same defect-prediction performance when added and deleted blocks were swapped or the diff polarity inverted, which suggests reliance on surface cues. — [ReDef](https://arxiv.org/abs/2509.09192)
- (2025-04) Three JIT defect models were all miscalibrated, with expected calibration error from 2% to 35%. Post-hoc calibration did not consistently help. — [Shahini et al.](https://arxiv.org/abs/2504.12051)
- (Older, 2021) Removing "extrinsic" bugs (caused outside the repository) changed JIT model performance by up to 16 AUC points. — [Rodriguez-Perez et al.](https://arxiv.org/abs/2103.15180)
- (2026-07) On Prime Video data (2,980 commits, 149 risky) XGBoost over 28 diff features reached F1 0.846, versus 0.145 for logistic regression. On ApacheJIT (22,300 commits) XGBoost reached F1 0.771. Evaluation was 10-fold cross-validation. — [Deployment risk, Prime Video](https://arxiv.org/html/2607.06766)

### Inferences
- A 10-fold cross-validation over time-ordered commits can leak future information, so the Prime Video figures are probably optimistic. The paper summary I read did not report a time-ordered split.
- An open-source tool has no labelled incident history for a new repository, so it cannot ship a trained JIT model with trustworthy probabilities. It should use transparent heuristics, show the contributing factors, and avoid percentages.
- Text heuristics that rank by size alone will over-rank big mechanical changes and under-rank small dangerous ones.

### Gaps
- I did not find an independent 2025-2026 evaluation of a JIT model used as a reviewer aid in the field with precision and recall.

## Meta, Google, Microsoft, Uber and others: change risk and review routing

### Takeaway
Meta is the strongest published example: a fine-tuned LLM risk model trained on its own production incidents, used to gate, route and auto-review. Its strength comes from private incident labels that an open-source tool will not have.

### Cited Findings
- (2025-08) Meta's Diff Risk Score (DRS) is a fine-tuned Llama model that predicts the likelihood a change causes a production incident and highlights risky snippets. It served 19 use cases, including test selection and reviewer selection. In a 2024 partner event it let over 10,000 changes land that a code freeze would have blocked, with minimal production impact. — [Meta engineering blog](https://engineering.fb.com/2025/08/06/developer-tools/diff-risk-score-drs-ai-risk-aware-software-development-meta/)
- (2024-10) Meta's logistic-regression baseline captured 18.7%, 27.9% and 84.6% of incidents while gating the riskiest 5%, 10% and 50% of diffs. Risk-aligned LLMs captured 1.40x, 1.52x and 1.05x as many as the baseline. A BERT model did worse than the baseline. — [Abreu et al.](https://arxiv.org/abs/2410.06351)
- (2026-05) RADAR at Meta layers eligibility gates, static heuristics, DRS, an LLM reviewer and deterministic validation. It reviewed 535K+ diffs and landed 331K+. Raising the DRS threshold from the 25th to the 50th percentile raised the approve rate to 60.31%. Revert rate was 1/3 and incident rate 1/50 of non-RADAR diffs. Median review wall time fell 35%. — [RADAR paper](https://arxiv.org/html/2605.30208v1)
- (2026-05) RADAR's thresholds are by author class (P5 human default, P20 non-allowlisted bots, P50 allowlisted automation). Any security, logic or complexity signal from the LLM reviewer sends the diff to a human, and auto-accept needs confidence of at least 8/10 with all changes in safe categories. No calibration figures for the LLM reviewer were reported. — [RADAR](https://arxiv.org/html/2605.30208v1)
- Caveat: the RADAR comparisons are observational and self-reported, and the eligible population is selected to be safer. The paper's "over 330%" reduction in time to close is not a coherent percentage. — [RADAR](https://arxiv.org/html/2605.30208v1)
- (2026-07) A follow-up on explaining DRS: the top 2 highlighted hunks covered the true root cause in 53.85% of outage cases while reading 26.28% of changed lines. User feedback was 7 positive and 48 negative (self-selected); complaints included highlights on test, generated and boilerplate code. — [Explaining risk of code changes](https://arxiv.org/html/2607.02782)
- (2026-04) Cloudflare classifies each merge request before running AI review: Trivial (at most 10 lines and 20 files), Lite (at most 100 lines and 20 files), Full (larger, over 50 files, or any security-sensitive path). From March 10 to April 9, 2026: 131,246 review runs on 48,095 MRs, 288 "break glass" overrides (0.6% of MRs). The post says it does not replace human review and struggles with architecture, cross-system impact and concurrency. — [Cloudflare](https://blog.cloudflare.com/ai-code-review)
- (2026; search summary only) Uber's uReview routes review type and model deterministically by team, with risk profile and complexity affecting how a review runs; reported in 2026 talk summaries. — [talk page](https://ai.engineer/talks/EL123UNokkI-building-ureview-ubers-multi-agent-code-review)
- (2026-11) Microsoft survey (n=2,590) and interviews (n=24): developers assess risk to set depth (36% of 616 respondents), triage their queue (40%) and decide up front whether to review in depth (41%). 71% said review shifted toward design and intent. AI review use was not correlated with less difficulty keeping up with PR volume. — [Newman et al.](https://arxiv.org/html/2611.18939)

### Inferences
- The layered shape (deterministic gates first, model second, escalate on any signal) transfers to a small tool even though Meta's model does not.
- "Which hunks should I read first" is a more achievable product claim than "this PR has X% chance of breaking".

### Gaps
- I found no new Google publication on change risk scoring in this pass. Google's published guidance here is about small changes, not risk scores.

## How do existing tools compute and present effort or risk?

### Takeaway
Most tools show a coarse ordinal label (1-5, or 4-5 risk levels) with little or no published method or accuracy. Risk and effort are increasingly shown as separate fields.

### Cited Findings
- PR-Agent: the LLM prompt asks for an effort integer from 1 to 5 for "an experienced and knowledgeable developer"; separate fields include risk_level (low/medium/high), a 0-100 quality score and security concerns. It is prompt-only. — [PR-Agent prompt file](https://raw.githubusercontent.com/qodo-ai/pr-agent/main/pr_agent/settings/pr_reviewer_prompts.toml)
- CodeRabbit effort: 1 (trivial) to 5 (very complex) from file count, nature of changes and logic complexity; no minutes; on by default. — [CodeRabbit walkthroughs](https://docs.coderabbit.ai/pr-reviews/walkthroughs.md)
- CodeRabbit Merge Risk: Minimal, Low, Moderate, High, Critical. It counts concrete risk the PR adds in correctness, data integrity, security, availability, deployment, permissions and rollback. It explicitly ignores how important the touched code is. It is "unavailable" when the review is incomplete, and approval is then withheld. PR descriptions cannot change the instructions. — [CodeRabbit Merge Risk](https://docs.coderabbit.ai/pr-reviews/merge-risk.md)
- Linear: risk score with four levels (Low, Typical, High, Very high), an explanation and up to 8 named risk areas each with its own level; overall defaults to the highest. It can come from Linear Review or another tool via a `riskScore` block in a `linear:extension` HTML comment, optionally pinned to a commit SHA. — [Linear Reviews docs](https://linear.app/docs/reviews)
- Linear Guides split a large PR into explained sections with core implementation first and lower-signal changes grouped separately. — [Linear Reviews docs](https://linear.app/docs/reviews)
- Linear rates risk with built-in rules that the docs do not describe, plus custom instructions; auto-approval has a highest-risk ceiling, requires no open findings, and has an observe-only mode. — [Linear Review Agent docs](https://linear.app/docs/review-agent)
- gitStream `estimatedReviewTime`: minutes from a vendor ML model, based mainly on additions and deletions by change type (code, data, configuration). Lock files, many data and binary files, and some build outputs are excluded. No accuracy is published on the page. — [gitStream filter functions](https://docs.gitstream.cm/filter-functions/)
- CodeScene (search summary only; docs mirror): delivery risk combines technical signals (amount and spread of change) and social signals (author experience), relative to the codebase's own profile. — [CodeScene delta analysis](https://docs.enterprise.codescene.io/latest/guides/delta/automated-delta-analyses.html)
- GitHub Copilot (search summary only): approvals became generally available 2026-10-28, off by default, path-limited and dismissed by new commits. It does not appear to expose a graded risk level. — [GitHub changelog](https://github.blog/changelog/2026-10-28-copilot-code-review-merge-with-confidence-with-max-and-approvals/)

### Inferences
- A new tool can read a Linear `riskScore` comment, or emit one, instead of inventing a format. The levels map cleanly to four review tiers.
- CodeRabbit's split shows that "how risky is this change" and "how important is this code" are different questions. The requested tool should show both.

### Gaps
- No vendor page I read publishes accuracy or calibration for its effort or risk label.

## How accurate and calibrated are LLM judgments of risk or severity?

### Takeaway
Off-the-shelf LLMs are weak and unstable raters of change risk: high recall with very low precision in one study, frequent acceptance of wrong patches in another, and large sensitivity to framing in PR text.

### Cited Findings
- (2026-07) Zero-shot and few-shot Claude Sonnet 3.7 and 4.5 scored F1 0.15-0.26 on commit risk, with recall 0.6-0.87 and precision about 0.09-0.16, far below a feature-based XGBoost model. — [Prime Video study](https://arxiv.org/html/2607.06766)
- (2026-11) 1,800 reviews of 90 agent-written Django patches by 20 model/effort settings: Claude Opus 5.5 at high effort still accepted 41% of wrong patches; higher effort helped only to a point. 111 of 290 reviews that accepted a wrong patch had named the reference behavior in their feedback. Single codebase benchmark. — [How much effort does an AI reviewer need](https://arxiv.org/html/2611.33639)
- (2026-02) On benchmark tasks, LLMs often rejected correct code, and asking for explanations and fixes raised false rejection (for example GPT-4o on HumanEval: 26.2% to 73.2%). — [Overcorrection study](https://arxiv.org/html/2603.00539); partly contradicted by a [2026-11 replication](https://arxiv.org/abs/2611.39209) that found a much smaller, +5.4 point effect with newer models on audited benchmarks
- (2026-03) Framing a change as bug-free in PR metadata cut LLM vulnerability detection by 16 to 94 percentage points across four smaller 2025-era models. Adversarial framing got past GitHub Copilot in 12/34 synthetic PRs and Claude Code in 15/17. Redacting the description or telling the model to ignore metadata recovered most cases. — [Confirmation bias in LLM security review](https://arxiv.org/html/2603.18740v1)
- (2025-02) Four LLMs gave varying assessments of the same 70 commits across five runs even at temperature zero. — [Determinism study](https://arxiv.org/abs/2502.20747)
- (2026-10) On defect and vulnerability detection with seven code models, even strong uncertainty signals stayed poorly calibrated at the high-confidence end, limiting accept-or-defer use. — [Rathnasuriya and Yang](https://arxiv.org/abs/2610.21248)

### Inferences
- The LLM should never be able to lower a tier that deterministic rules set. It may raise a tier, and must cite file and line.
- Run the risk pass without the PR description first, then compare against the description and flag mismatches.
- Do not show "confidence 90%". Show what was checked and what was not.
- Cache the rating per head SHA so the label does not change on reload.

### Gaps
- No study I found measures calibration of current frontier models' severity ratings on real production PRs.

## Predicting review time and reviewer effort

### Takeaway
Time to merge is dominated by waiting and workflow, so it is a poor proxy for the minutes a person should spend reading. Published time budgets come from old inspection studies and vendor models.

### Cited Findings
- (2026-07) Submission-time features predicted acceptance well but explained comment counts and time to merge only modestly. — [Pansuriya et al.](https://arxiv.org/abs/2607.12057)
- (2026-01) A model on file types and patch size flagged high-effort agent PRs with AUC 0.96 on 33,707 PRs, capturing 69% of high-effort PRs at a 20% review budget. "Effort" here is a mined proxy, not measured reading time. — [Circuit Breaker, MSR 2026](https://arxiv.org/abs/2601.00753v2)
- (Older, 2022) Meta tracks Time In Review (waiting) with Eyeball Time (time looking at the diff) as a guardrail against rubber-stamping. Nudgebot cut average Time In Review 7% and the share waiting over three days 12%. — [Meta](https://engineering.fb.com/2022/11/16/culture/meta-code-review-time-improving/)
- (Older, 2020) Microsoft's Nudge predicted completion time and reduced resolution time 60% in a trial on 147 repositories (8,500 PRs). — [Maddila et al.](https://arxiv.org/abs/2011.12468)
- (Older, data about 2006; vendor page) SmartBear, from a Cisco study: review 200-400 lines at a time, stay under 500 lines per hour, stop after about 60 minutes. — [SmartBear](https://smartbear.com/learn/code-review/best-practices-for-peer-code-review/)
- (Older) Google's guidance: about 100 changed lines is usually reasonable and 1,000 usually too large; spread across files also matters. — [Google eng-practices](https://google.github.io/eng-practices/review/developer/small-cls.html)
- (2024-11, older models) Controlled experiment with 29 professionals: starting from an LLM review did not save time or raise confidence, did not find more high-severity issues, and pulled attention to the lines the LLM flagged, even when the provided review was ideal (no time saved). — [Tufano et al.](https://arxiv.org/html/2411.11401)

### Inferences
- Present minutes as a budget the reviewer can edit, not as a prediction. Record actual active time per PR locally and fit a personal reading rate.
- Above about 400 changed logic lines, recommend splitting or several sessions.

### Gaps
- I found no study that validates a minutes-of-reading estimate against measured active reading time for PRs.

## Risk-tier policies for AI-generated code

### Takeaway
Companies that auto-approve use objective, author-independent criteria with hard exclusions for sensitive areas. Practitioners want more evidence for agent-authored PRs than for human ones.

### Cited Findings
- (2026-04) Ona auto-approves only if all hold: under 1,000 changed lines; no protobuf, database migration, infrastructure or CI, authentication or authorization, or audit logging or monitoring changes. Authors cannot self-classify. Median lead time went from 4.1 to 1.1 hours. The post's metrics do not establish a defect-rate effect in what I read. — [Ona](https://ona.com/stories/auto-approving-low-risk-prs)
- (2026-05) Meta excludes among others open-source code, SOX-scoped code, previously rejected diffs and frozen code from auto review, and treats human, bot and allowlisted automation differently. — [RADAR](https://arxiv.org/html/2605.30208v1)
- (2026-10) Survey of 239 practitioners: 64.9% trust AI-authored PRs less at first; 61.1% require more evidence; those who would block under residual uncertainty rose from 19.4% (human) to 43.9% (AI). They rely less on author track record and test coverage and more on their own reasoning through critical cases, and want bounded size. — [Rahman et al.](https://arxiv.org/abs/2610.21144)
- (2026-09) 37,623 PRs from five agents plus human baseline: reverts were 6.1% for Codex and 14.5% for Devin versus 11.5% human. Quality differs by agent. — [Kraishan](https://arxiv.org/abs/2609.17598)
- (2026-07) Across 182 repositories, agent contributions needed more corrective maintenance and introduced more security weaknesses; a 10 point higher no-review rate went with about 6% higher agentic maintenance burden. — [Xia and Miller](https://arxiv.org/abs/2607.09902). Partly in tension with a [2026-11 survival analysis](https://arxiv.org/abs/2601.16809) of 2,794 merged PRs that found agent lines were not modified sooner than human lines.

### Inferences
- "AI-authored" should raise the evidence requirement (ask what proves it works), not simply multiply a score. Evidence on agent code quality is mixed and agent-specific.

### Gaps
- I found no standard, widely adopted tier taxonomy. Vendor blog thresholds differ widely (100 to 1,000 lines).

## Signals computable from public APIs

### Takeaway
Size, paths, author type, CI, linked text and history are cheap and reliable. Caller counts and semantic blast radius need code indexing that the PR API does not provide.

### Cited Findings
- The pull request object gives additions, deletions, changed_files, commits, author_association and user type. The files endpoint returns at most 3,000 files, 30 per page by default and 100 maximum. — [GitHub REST docs](https://docs.github.com/en/rest/pulls/pulls)
- CODEOWNERS is read from the base branch (.github/, root or docs/), last matching pattern wins, and files over 3 MB are not loaded. — [GitHub docs](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners)
- gitStream computes expert reviewers from git blame and commit history, weighting recent commits, and honors `.git-blame-ignore-revs`. — [gitStream](https://docs.gitstream.cm/filter-functions/)
- (2026-07) File-type noise matters: DRS users objected to highlights on tests, generated files and boilerplate. — [DRS explanations](https://arxiv.org/html/2607.02782)
- (2026-09) Across 330,343 multi-file PRs, latent bug rate rose from 56.7% at file position 1 to 61.5% at position 30, and each extra file cut the odds of a file getting a comment by about 8.7%. Associations are modest. — [File ordering study](https://arxiv.org/abs/2609.22610)
- (Older, 2022) In an experiment with 106 participants, one defect type had 64% lower odds of being found when its file came last. — [Fregnan et al.](https://arxiv.org/abs/2208.04259)

### Inferences
- From the API: size by category (logic, test, generated, lock, docs, config), directory spread, path matches for auth, payments, migrations, infrastructure, concurrency primitives in the diff text, dependency manifest changes, feature flag references, test files changed relative to logic, CI conclusion, bot or agent markers, description length and linked issue, revert or fix wording, file churn and recent authors.
- Caller counts need a local or CI-side index (tree-sitter or language server). In a browser extension alone this is likely to be approximate; label it as such or omit it.
- Agent authorship is not reliably detectable: agent code is often committed under a human account. Allow a manual toggle.

### Gaps
- I did not verify the GitHub dependency review, checks or code search endpoints in this pass.
- I did not verify what Linear exposes about PRs through its public API.

## Reviewer familiarity and the effort budget

### Takeaway
Familiarity can be estimated from history (authorship, recency, prior reviews), with moderate accuracy. It should change the time budget and teaching depth, not the risk of the change.

### Cited Findings
- (Older, 2022) Across 113 projects with developer surveys, first authorship and recency of modification were the variables most correlated (positively and negatively respectively) with self-reported file knowledge; classifiers reached F-measure 71-73% on the public data and 55-68% on private data. — [Cury et al.](https://arxiv.org/abs/2208.07501)
- (Older, 2010; search summary only) The degree-of-knowledge model combines authorship from version history with the developer's interaction with the code. — [Fritz et al., UBC report](https://www.cs.ubc.ca/sites/default/files/tr/2009/TR-2009-13_0.pdf)
- (Older, 2011) On Windows Vista and 7, more low-expertise contributors and lower top-owner share were related to more pre- and post-release failures. — [Bird et al.](https://www.microsoft.com/en-us/research/?p=161465). A [2024 replication study](https://arxiv.org/abs/2405.15665) on nine projects at one company did not find the minor-contributor effect.
- (2026-07 systematic review, 20 studies) Review effectiveness for security is associated with reviewer expertise, code familiarity and small frequent changes; reviewers often miss context-dependent issues such as access control. — [Morshed and Carver](https://arxiv.org/abs/2611.18568)

### Inferences
- Per file: familiarity from (authored commits, weighted by recency) + (PRs previously reviewed that touched it) + CODEOWNERS membership, decayed by commits by others since the last touch. A reviewer's own local review log adds interaction data.
- Show familiarity as "new to you / seen before / you know this well" and let the user correct it.

### Gaps
- No study gives a multiplier for how much longer an unfamiliar reviewer needs. Any multiplier is a design assumption.

## Failure modes

### Takeaway
The main risks are anchoring on what the tool highlights, noise that teaches users to ignore it, gameable thresholds, framing attacks through PR text, and false reassurance on small or "low" changes.

### Cited Findings
- Anchoring: reviewers given an automated review focused on its locations and found more low-severity but not more high-severity issues. — [Tufano et al.](https://arxiv.org/html/2411.11401)
- Noise: at Mozilla and Ubisoft only 8.1% and 7.2% of LLM review comments were accepted (more were marked useful as tips). — [RevMate study, 2024](https://arxiv.org/abs/2411.07091)
- Framing: see the confirmation bias results above. — [arXiv 2603.18740](https://arxiv.org/html/2603.18740v1)
- Habituation: approval rates of repeat reviewers of agent PRs rose from 30.5% early to 36.6% late (400 reviewers, 207 days). This does not show the approvals were wrong. — [Yu et al. 2026](https://arxiv.org/abs/2609.06213)
- Small changes (older, 2005, one telecom system): a one-line change had under 4% probability of introducing a fault. Small changes are lower risk on average, not zero. — [Purushothaman and Perry](https://users.ece.utexas.edu/~perry/work/papers/DP-03-small.pdf) (search summary only)

### Inferences
- Line-count thresholds invite PR splitting and padding with tests or generated files. Count logic lines, and show related open PRs in a stack.
- A one-line change to an auth check, timeout, feature flag default or migration must be tiered by path and content, not size.
- "Low risk" reads as "safe". Word the label as review depth ("skim", "standard") and keep a "not checked" list.
- For learning: ask the reviewer for their own risk guess and first concern before revealing the tool's. This follows from the anchoring result but the learning benefit itself is not tested by these sources.

### Gaps
- I found no study of gaming of PR risk scores, and none on alert fatigue for PR-level risk labels specifically.

## Proposed rubric (PROPOSAL, not validated)

Everything below is a design proposal. The weights, thresholds and minutes are assumptions to be tuned against local data. Only the direction of each rule is loosely supported by the evidence above.

### Three separate outputs
1. **Risk tier** (how deep): property of the change.
2. **Time budget** (how long): change size, tier and reviewer familiarity.
3. **Learning value** (what to study): unfamiliar areas and new concepts. It never changes the tier.

### Step 1: hard floors (deterministic; the LLM cannot lower them)
- Tier 3 floor: authentication or authorization, payments or billing, cryptography or secrets, destructive or schema migrations, permission or infrastructure and CI pipeline changes, data deletion.
- Tier 2 floor: concurrency, locking, retries, caching invalidation; public API or contract change; new or upgraded dependency; tests deleted, skipped or weakened; CI failing or absent; PR too large to analyze completely.
- Teams extend both lists with path globs and plain-language rules in a repo config file.

### Step 2: points above the floor
| Signal | Points |
|---|---|
| Logic lines changed (exclude tests, generated, lock, docs): over 100 / over 400 | 1 / 2 |
| Spread: over 10 files or over 3 top-level modules | 1 |
| Logic changed with no test change | 1 |
| Hot file (frequent recent changes or fixes) | 1 |
| Author new to the touched files | 1 |
| Agent or bot authored with no evidence of the behavior working | 1 |
| Description missing, no linked issue, or description disagrees with diff | 1 |
| LLM finds a specific concern citing file and line | 1, or raise to Tier 2 or 3 |
| Off by default behind a feature flag, easy rollback | -1 (never below a floor) |

0 points = Tier 0, 1-2 = Tier 1, 3-4 = Tier 2, 5+ = Tier 3. Take the higher of this and the floor.

### Step 3: tiers
| Tier | Name | What the reviewer does |
|---|---|---|
| 0 | Skim | Confirm intent matches diff; glance at all files |
| 1 | Standard | Read logic and tests |
| 2 | Deep | Read in guided order, trace one risky path on a concrete input, check failure and rollback |
| 3 | Critical | Tier 2 plus run or verify behavior, explicit sign-off per risk area, consider a second human |

### Step 4: time budget
minutes = max(tier minimum, 60 x (logic lines + 0.5 x test lines) / rate) x familiarity
- rate (lines per hour): Tier 0 500, Tier 1 400, Tier 2 250, Tier 3 150. Only the 500 ceiling and 200-400 range have a (old, vendor-reported) source.
- tier minimum (minutes): 2, 5, 15, 30.
- familiarity: 0.8 known well, 1.0 seen before, 1.4 new to you. Assumed.
- If the result exceeds 60 minutes, suggest splitting or multiple sessions.
- Replace rates with the user's own measured active reading rate after about 20 reviews.

### Presentation rules
- Show tier, budget and the list of reasons with links to lines. No probability, no 0-100 score.
- State what was not analyzed (truncated files, no call graph, CI unknown).
- Let the reviewer override the tier and record why; use overrides and later reverts or fix commits to tune weights locally.
- In learning mode, collect the reviewer's guess before revealing the tool's.
- Never auto-approve. The human decides and the record says what they actually opened and answered.
