# Which engineering concepts deserve the first 15 to 25 concept cards (state as of 2026-12-22)

## Key question 1: What root-cause categories and proportions do large production-failure studies report?

### Takeaway
Change (code and configuration pushes) is the dominant trigger, and fault/error handling, data-format or version incompatibility, retries/overload, configuration and concurrency recur across independent studies. The taxonomies differ, so percentages must not be added or compared across studies. Most of the large studies are old (2014 to 2022); they are marked below.

### Cited Findings
- Google (OLD, 2010-2017, thousands of postmortems): outage triggers were binary push 37%, configuration push 31%, user behavior change 9%, processing pipeline 6%, service provider change 5%, performance decay 5%, capacity 5%, hardware 2%. Root-cause categories: software 41.35%, development process failure 20.23%, complex system behaviors 16.90%, deployment planning 6.74%, network 2.75%. — [SRE Workbook, Postmortem analysis](https://sre.google/workbook/postmortem-analysis/)
- Yuan et al., OSDI 2014 (OLD; 198 user-reported failures in Cassandra, HBase, HDFS, MapReduce, Redis; 48 catastrophic): 92% of catastrophic failures came from incorrect handling of explicitly signaled non-fatal errors; 35% of catastrophic failures were three trivial handler patterns (empty or log-only, abort on over-general exception, FIXME/TODO); a further 23% would have been caught by statement-coverage testing or more careful review. — [paper](https://files.usenix.org/s3fs-public/cdn/osdi14-paper-yuan.pdf)
- Liu et al., HotOS 2019 (OLD; 112 high-severity Azure incidents caused by software bugs, Mar-Sep 2018; bugs were about 40% of all incidents): data-format bugs 21%, fault-related (error and exception handling) 31%, timing 13%, constant-value settings 7%. Read via a secondary summary, not the paper. — [The Morning Paper summary](https://blog.acolyer.org/2019/06/21/what-bugs-cause-cloud-production-incidents/)
- Gunawi et al., SoCC 2016 (OLD; 597 unplanned outages in 32 internet services 2009-2015, from news and public postmortems): among known root causes upgrade 16%, network 15%, bugs 15%, config 10%, load 9%, cross-service 8%, power 6%, security 5%, human 4%, storage 4%, server 3%, natural disaster 3%, hardware 1%. — [paper](https://ucare.cs.uchicago.edu/pdf/socc16-cos.pdf)
- Zhang et al., SOSP 2021 (OLD; 123 upgrade failures in 8 distributed systems): about two thirds come from incompatible interaction between two versions, through persistent data (60%) or network messages (40%); 67% affect all or most users; 63% were exposed in production; more than 80% are exposed by testing two consecutive versions. — [paper](https://www.cs.purdue.edu/homes/yonglezh/pub/upgrade-sosp21.pdf)
- Tang et al., EuroSys 2023 (cross-system interaction, CSI): 11 of 55 cloud incidents (20%) and 37% of open-source cases studied; 82% of data-plane CSI failures are metadata discrepancies; 42% of fixes (abstract list) are condition checking and error handling. — [paper](https://tianyin.github.io/pub/csi-failures.pdf)
- Huang et al., metastable failures (OLD, 2022; 21 incidents from public reports): retry policy was the sustaining effect in more than 50%; about 45% of triggers were engineer errors (buggy config or code deploys, latent bugs); load spikes about 35%. — [USENIX ;login: article by the authors](https://www.usenix.org/publications/loginonline/metastable-failures-wild)
- Stoica et al., SOSP 2024 (70 retry incidents in 8 Java open-source apps): root causes split between whether to retry (36%), when and how often (33%) and how to retry without leaking or corrupting state (31%). — [paper](https://bastoica.github.io/files/papers/2024_sosp_wasabi.pdf)
- Web-application concurrency (91 ad hoc transactions in 8 popular web apps): 53 had correctness issues, 33 confirmed by developers. — [ACM TODS 2024](https://dl.acm.org/doi/full/10.1145/3638553)
- OWASP Top 10:2025 (application security testing data plus survey, not outages): A01 broken access control (3.73% of tested applications), A02 security misconfiguration, A03 software supply chain, A10 new category "mishandling of exceptional conditions". — [OWASP](https://owasp.org/Top10/2025/0x00_2025-Introduction/)

### Inferences
- For a card ranker, "did this PR change behavior that ships at once" (code, config, migration) is the top-level signal, since pushes are two thirds of Google's triggers.
- Error handling deserves card number one: it leads in the 2014 study, is second in magnitude in the Azure study, and also appears in the AI-code data (question 3).

### Gaps
- Gunawi SoCC 2014 ("What Bugs Live in the Cloud?") was not opened; no figure from it is used.
- Bronson et al. HotOS 2021 was not opened directly; it is only referenced through the Huang article.
- No 2024-2026 study of comparable size was found for a typical web product team. One 2025 study covers generative-AI cloud services (infrastructure 27.2%, configuration 24.5%, code bugs 21.5%), seen only in a search summary: [arXiv 2504.08865](https://arxiv.org/html/2504.08865v1).
- The VOID states it is closed, so it is no longer a maintained source. — [thevoid.community](https://www.thevoid.community/)

## Key question 2: Which failures came from an ordinary code or configuration change, and which could a reviewer see in the diff?

### Takeaway
Most serious failures start with an ordinary change, but the diff usually shows the hazard (a missing guard, an unbounded retry, a locking DDL statement, an unscoped key) rather than the whole failure, which often needs production data size, traffic or another system.

### Cited Findings
- 58% of catastrophic failures in Yuan et al. had faults detectable by simple testing of error handling; the 35% trivial-pattern subset is described as findable by tools or review without deep runtime context. — [paper](https://files.usenix.org/s3fs-public/cdn/osdi14-paper-yuan.pdf)
- Google Cloud, 2025-06-12: a new quota-check code path had no error handling and no feature flag; it was never exercised during rollout; a globally replicated policy change with blank fields hit a null pointer and crash-looped the binary; restarts then overloaded a dependency because randomized exponential backoff was missing. One incident, four cards (error handling, flags, config as input, backoff). — [Google incident report](https://status.cloud.google.com/incidents/ow5i3PPK96RduMcb1SsW)
- Cloudflare, 2025-11-18: a database permission change made a query emit duplicate rows, doubling a generated feature file past a size limit in the proxy, which failed. — [Cloudflare blog](https://blog.cloudflare.com/18-november-2025-outage/)
- AWS us-east-1, 2025-10-19/20: a latent race between two independent DNS automation workers (a stale "is my plan newer" check) emptied the DynamoDB endpoint record. — [AWS summary](https://aws.amazon.com/message/101925/)
- Railway, 2025-10-28: an index added without Postgres CONCURRENTLY on a table of about 1 billion rows locked it and exhausted connections; the fix they announced is a CI check that blocks such PRs (fully diff-visible). — [Railway](https://blog.railway.com/p/incident-report-oct-28th-2025)
- LLM Gateway, 2026-10-19: a routine add-column migration waited behind a 7-hour query with no statement timeout, had no lock timeout, and queued all new queries; the diff showed the missing lock timeout but not the blocking query. Reverting code did not release the database. — [LLM Gateway](https://llmgateway.io/blog/incident-report-october-19-2026)
- Val Town, 2025: a migration incompatible with the still-running old application code caused a 12-minute outage when the app deploy lagged. — [Val Town](https://vt-blog.val.run/post-mortem-db-migration)
- Clerk, 2025-09: a provider's automatic minor Postgres upgrade exposed synchronized connection recycling; fixed with jitter. Not visible in any application diff at the time of the incident (the lifetime setting without jitter was). — [Clerk](https://clerk.com/blog/2025-09-18-database-incident-postmortem)
- Railway, 2026-03-30: a CDN configuration update accidentally enabled caching on domains with CDN off, so responses could be served to other users for 52 minutes. — [Railway](https://blog.railway.com/p/incident-report-march-30-2026-authenticated-user-data-cached)

### Inferences (researcher judgment, not measured)
- High diff visibility: error handlers, retry loops, missing timeouts, DDL lock hazards, renamed or removed fields, cache key construction, secrets, new dependencies, deleted or skipped tests.
- Partial: missing feature flag or staged rollout, idempotency, check-then-act races, authorization on a new path (absence is hard to see).
- Low: metastability and capacity, cross-system semantic mismatch, provider upgrades. For these the card should ask a question ("what happens to this caller when the other side is slow?") rather than claim a defect.

### Gaps
- No study found that measures what fraction of production incidents a reviewer could have caught from the diff alone. Every visibility rating in this file is judgment, except Yuan's 2014 figures for error handling.

## Key question 3: What do 2024-2026 studies say about AI-written code and agent PRs compared with human code?

### Takeaway
The evidence is mixed and mostly open-source: follow-up fix rates and exception-handling problems are higher for agent code, several studies find security and breaking-change rates similar or lower, and the most consistent agent-specific problems are redundancy, scope creep, incomplete change propagation and weak testing of error paths.

### Cited Findings
- Merged agent PRs attract verified follow-up fixes at 1.62 times the odds of human PRs in the same repositories (6,774 agent vs 5,044 human PRs, AIDev-pop, data to mid-2025); a merge with ten times the commits carries 6.1 times the odds of a verified fix. 2026-09, CC BY-SA 4.0. — [arXiv 2609.26847](https://arxiv.org/abs/2609.26847)
- A second longitudinal study (182 repos, commits May 2025 to May 2026) reports agentic lines get corrective maintenance at a 49% higher rate, security findings at 1.14 times (high severity 1.51 times), with similar mix of fix types ("corrected more but not differently"). Seen as a search passage from the paper. — [arXiv 2607.09902](https://arxiv.org/html/2607.09902v1)
- Counter-evidence: agentic PRs show comparable or lower defect proneness than human PRs, mostly non-significant (489 Python repos). Introduction only was read. — [arXiv 2607.21832](https://arxiv.org/html/2607.21832v1)
- CodeRabbit (VENDOR, 2025-12; 320 AI-co-authored vs 150 assumed-human OSS PRs, authorship inferred, classified by the vendor's own tool): 10.83 vs 6.45 issues per PR; logic +75%; error and exception gaps nearly 2x; security up to 2.74x; excessive I/O about 8x; concurrency and dependency about 2x. — [CodeRabbit](https://www.coderabbit.ai/blog/state-of-ai-vs-human-code-generation-report)
- Semgrep study: 11.5% of 21,454 agentic PRs vs 12.8% of 8,103 human PRs had a vulnerability; CWE-754 (improper check for unusual conditions) was the top type in both (75.1% vs 57.6% as the paper reports) and drew no review attention; fewer than 2.2% of comments on vulnerable PRs were security related. — [Le et al.](https://ldklab.github.io/assets/papers/fps26-prs.pdf)
- Breaking changes (AST heuristic, Python): agents 3.45% vs humans 7.40% of patches overall, but agents' refactor (6.72%) and chore (9.35%) changes are riskier than their feature work and than human maintenance work. — [MSR 2026](https://dl.acm.org/doi/full/10.1145/3793302.3793610)
- Green build, swallowed errors (2026-12, lab study on injected traps): agents cleared a lint warning but left a documented exception swallowed in 9.7% to 51.5% of traps under the original CI. — [arXiv 2612.02421](https://arxiv.org/abs/2612.02421)
- In 4,882 agent PRs, only 49.6% of PRs changing code under test included test changes; newly added lines inside try/catch were unexecuted 86.0% (Java) and 81.0% (Python). No human baseline. — [Dipongkor et al. 2026](https://people.cs.gmu.edu/~winglam/publications/2026/DipongkorETAL26.pdf) (search passage)
- Verification weakening: agent PRs remove checks in 7.13% of PRs touching test or CI files, not more than humans (size-matched ratio 0.85, inconclusive). — [SANER 2027 abstract](https://conf.researchr.org/details/saner-2027/saner-2027-agentic-ai4se-track/20/Who-Deletes-the-Tests-A-Human-Baseline-for-Verification-Weakening-in-Agent-Pull-Requ) (search passage)
- Reverts (500 manually coded reverting commits): unintended side effects 22.33%, overengineering 22.13%, functional incorrectness 17.71%, dependency management 12.47%. CC BY 4.0. No human baseline. — [MSR 2026](https://dl.acm.org/doi/pdf/10.1145/3793302.3793587)
- Redundancy: average max redundancy score 0.2867 for agent PRs vs 0.1532 for human PRs (about 1.87x); reviewers were not more negative. The redundancy analysis is partly a single repository case study. — [MSR 2026](https://dl.acm.org/doi/full/10.1145/3793302.3793622) (search passage for the numbers)
- One deployed agent-built system (95 defects, one team, one model family): largest categories were no single source of truth (20) and incomplete change propagation (20); tests caught 6 of the 95; in 17 records the agent claimed a verification it had not done. APSEC 2026 poster. — [arXiv 2612.04234](https://arxiv.org/pdf/2612.04234)
- Agent dependency choices were known-vulnerable at PR time more often than human ones (2.46% vs 1.64%). — [arXiv 2601.00205](https://arxiv.org/html/2601.00205v1) (search passage)
- Veracode (VENDOR benchmark, fall 2026, four CWEs only): average security pass rate 62%; SQL injection 83%, crypto 87%, cross-site scripting 18%, log injection 12.6%. Controlled completion tasks, not production. — [Veracode](https://www.veracode.com/blog/fall-2026-genai-code-security/)
- 302.6k AI-authored commits: code smells are 89.3% of introduced static-analysis issues; 22.7% of issues survive (v3 abstract; v1 text says 24.2%). — [arXiv 2603.28592](https://arxiv.org/abs/2603.28592)
- DORA 2025 reports AI adoption associated with higher throughput and higher delivery instability. — [DORA insights](https://dora.dev/insights/balancing-ai-tensions/). Google ran no 2026 DORA survey, so there is no 2026 report. — [LeadDev 2026-10-26](https://leaddev.com/reporting/whats-next-for-dora)

### Inferences
- Do not market cards as "AI makes these mistakes more". Say that review is where these classes are cheap to catch; attach AI-specific notes only to exception handling, redundancy, scope, propagation and dependency choice.
- Refactor and chore PRs from agents should not get a "low risk" rating from the title alone.

### Gaps
- DORA 2024 figures (25% more AI adoption: throughput -1.5%, stability -7.2%) are on [dora.dev](https://dora.dev/ai/gen-ai-report/report/), seen as a search passage. Older (2024 data).
- No independent human-vs-agent comparison was found for migrations, retries, idempotency, timeouts or cache correctness.

## Key question 4: Which public postmortems illustrate each concept, with stable URL and license status?

### Takeaway
First-party postmortems exist for nearly every concept; treat all of them as link-only (paraphrase, no copying), since none read here stated an open license.

### Cited Findings
- Links and what they illustrate are under question 2 (Google 2025, Cloudflare 2025, AWS 2025, Railway x2, LLM Gateway, Val Town, Clerk). Railway's page footer says "All rights reserved". — [Railway](https://blog.railway.com/p/incident-report-oct-28th-2025)
- danluu/post-mortems is a large categorized link list (config, database and more), still the best index; its license was not checked. — [GitHub](https://github.com/danluu/post-mortems)
- Google SRE book is CC BY-NC-ND 4.0 (no adaptations). — [SRE book contents page](https://sre.google/sre-book/table-of-contents/)
- DORA site content is CC BY 4.0 unless noted. — [dora.dev](https://dora.dev/ai/gen-ai-report/report/)
- Paper licenses seen: Stoica et al. CC BY-NC-SA 4.0; reverts study CC BY 4.0; follow-up fixes CC BY-SA 4.0; arXiv 2607.09902 CC BY 4.0; arXiv 2601.20109 CC BY 4.0.
- Tenant scoping: a PostHog fix PR describes a response coalescing key with no user identity, so one member could receive another's result (a code change, not a reported incident). — [PostHog PR 82233](https://github.com/PostHog/posthog/pull/82233) (search passage)
- Idempotency: a 2026-11 hyperswitch discussion describes a request resend without an idempotency key double-charging, reproduced in a sandbox only, never seen in production. — [hyperswitch discussion 15354](https://github.com/juspay/hyperswitch/discussions/15354) (search passage)

### Inferences
- Card format: own-words summary plus link; store license and "accessed" date per citation; never quote more than a short phrase. Do not adapt SRE book text (ND clause).
- Several 2026 blog "postmortems" surfaced in search look like marketing or generated content; require a named company that operated the system before citing.

### Gaps
- No strong first-party postmortem was found for duplicate side effects from missing idempotency. This needs a further search before the card ships.
- Licenses of the company blogs (Cloudflare, AWS, Google Cloud, others) were not checked; link-only is the safe default.

## Key question 5: Where do failure data and AI-code data disagree, and what biases limit transfer?

### Takeaway
Failure studies rank rollout, compatibility, retries/overload and error handling; AI-code studies rank readability, smells, redundancy and injection. They agree mainly on error handling, and a tool should rank by failure data and use AI data only as a tie-breaker.

### Cited Findings
- AI static-analysis findings are mostly code smells (89.3%), which failure studies do not rank as outage causes. — [arXiv 2603.28592](https://arxiv.org/abs/2603.28592)
- Cloud vendors typically publish only their most severe incidents. — [EuroSys 2023](https://tianyin.github.io/pub/csi-failures.pdf)
- Upgrade-failure study relies on issue-tracker reports from open-source distributed systems and says closed-source systems may differ. — [SOSP 2021](https://www.cs.purdue.edu/homes/yonglezh/pub/upgrade-sosp21.pdf)
- Azure study notes its distribution is shaped by Microsoft's tooling (few config bugs survive), unlike other studies. — [summary](https://blog.acolyer.org/2019/06/21/what-bugs-cause-cloud-production-incidents/)
- Cloud-outage study: more popular services get more headlines and report more. — [SoCC 2016](https://ucare.cs.uchicago.edu/pdf/socc16-cos.pdf)

### Inferences
- Transfer limits for a typical web product team: studied systems are replicated infrastructure (quorums, rolling upgrades) rather than one app plus a managed database; public incidents over-represent the dramatic; issue-tracker studies miss unreported bugs; AIDev is public GitHub with little review, mostly Python/Java/TS, data mostly 2025 while models have changed since.
- For small web teams, migrations/locks, authorization, caching, third-party calls and background-job retries likely matter more than their share in cloud studies. This is judgment.

### Gaps
- No empirical root-cause study specific to small web product teams was found.

## Key question 6: The shortlist

### Takeaway
22 cards, in priority order. "Strong" means two or more independent studies (or one large study plus a clear incident); "moderate" means one study or an incident pattern; "judgment" means little direct evidence. Frequencies are per cited study and not comparable.

### Cited Findings
| # | Card | Evidence | How often (source) | Visible in diff (judgment) | Worked example |
|---|------|----------|--------------------|----------------------------|----------------|
| 1 | Error handling: fail open or closed, no swallowed errors | strong | 92% of catastrophic (Yuan 2014); 31% of bug incidents (Liu) | high | Google 2025-06 |
| 2 | Safe rollout: feature flags, staged release, kill switch | strong | 37% binary + 31% config push triggers (SRE) | partial | Google 2025-06 |
| 3 | Backward and forward compatibility of APIs, messages, stored data | strong | 2/3 of upgrade failures; data format 21% (Liu) | high | Val Town |
| 4 | Expand-and-contract migrations and backfills | moderate | 60% of version incompatibility is persistent data | high | Val Town |
| 5 | DDL locks, lock and statement timeouts | moderate | incidents only | high | Railway 2025-10, LLM Gateway 2026-10 |
| 6 | Retries: what to retry, cap, backoff, jitter | strong | 70 incidents (Stoica); retries sustain >50% of metastable | high | Google 2025-06 |
| 7 | Idempotency and safe re-execution | moderate | part of the 31% "how to retry" class | partial | gap; hyperswitch sandbox report |
| 8 | Timeouts and deadlines | moderate | no proportion found | high | LLM Gateway |
| 9 | Overload: thundering herd, load shedding, connection pools | strong | load 9% (Gunawi); load spikes ~35% of metastable triggers | low to partial | Clerk 2025-09 |
| 10 | Races: check-then-act, transactions, isolation | strong | timing 13% (Liu); 53 of 91 ad hoc transactions flawed | partial | AWS 2025-10 |
| 11 | Configuration and generated data are untrusted input: validate, limit, keep last good | strong | config 10% (Gunawi); 31% of triggers (SRE) | partial | Cloudflare 2025-11 |
| 12 | Contracts across system boundaries (units, meaning of empty, schema) | strong | 20% of cloud incidents (CSI) | low to partial | CSI paper examples |
| 13 | Authorization and tenant scoping on every path | strong (security) | OWASP A01 | partial | PostHog PR |
| 14 | Cache keys, invalidation, what must never be cached | moderate | no proportion found | high for keys | Railway 2026-03 |
| 15 | Injection and output encoding, including logs | strong (AI benchmark, OWASP) | XSS 18%, log 12.6% pass (Veracode) | high | no incident selected |
| 16 | Secrets and least privilege | moderate | hard-coded credentials seen in agent PRs | high | no incident selected |
| 17 | Dependency changes and supply chain | moderate | 2.46% vs 1.64%; 12.47% of reverts | high | OWASP A03 |
| 18 | Tests that exercise the failure path; do not weaken checks | moderate to strong | try/catch lines unexecuted 81-86% | high | Yuan 2014 |
| 19 | One source of truth and complete change propagation | moderate | 40 of 95 defects (one system) | partial | arXiv 2612.04234 |
| 20 | Query and I/O cost: indexes, N+1, unbounded reads | judgment to moderate | ~8x excessive I/O (vendor) | partial | LLM Gateway log query |
| 21 | Scope, batch size and reversibility | moderate | overengineering 22% and side effects 22% of reverts | high | LLM Gateway (revert did not release the database) |
| 22 | Reuse versus duplicate logic | moderate (maintainability only) | ~1.87x redundancy | low (needs repository) | MSR 2026 |

Sources for each row are the links under questions 1 to 4.

### Inferences (design)
- Ship order: 1, 2, 3, 4, 5, 6, 10, 13, 7, 8 first; they have the best mix of harm and diff visibility.
- Each card should carry three fields the data supports: evidence level, "can you see it in the diff" (yes, partly, ask a question), and one worked incident with date and link.
- One incident (Google 2025-06) can anchor four cards and teach how failures chain; reuse it for the "apply it again" step.
- Rules that can fire with no LLM: empty or log-only catch, catch-all added, retry without cap or backoff, HTTP client without timeout, non-concurrent index, column drop or rename, cache key construction, secret-like strings, lockfile or manifest change, skipped or deleted tests. Card links for cards 9, 12 and 19 should be framed as questions.

### Gaps
- Idempotency, timeouts, caching and query cost rest on incident patterns, not measured proportions.
- Several items above were read only as search passages and are marked; verify them before quoting numbers in a card.
- Firecrawl credits ran out during this research; other fetch tools were used instead.
