# Verification, lane gap1 (checked 2026-12-22)

## Claims

- **gap1-1 confirmed.** Binary push 37%, configuration push 31%, 2010-2017. https://sre.google/workbook/postmortem-analysis/
- **gap1-2 confirmed.** 92%, 35% and the three patterns match; 198 failures, 48 catastrophic, five systems. https://files.usenix.org/s3fs-public/cdn/osdi14-paper-yuan.pdf
- **gap1-3 confirmed.** About two thirds of 123 upgrade failures; persistent data 60%, network messages 40% (split of the incompatibility group). https://www.cs.purdue.edu/homes/yonglezh/pub/upgrade-sosp21.pdf
- **gap1-4 confirmed.** Retry policy sustains more than 50% of 21 incidents. https://www.usenix.org/publications/loginonline/metastable-failures-wild
- **gap1-5 confirmed.** 70 incidents, 36/33/31%. These are issue-tracker bugs from 8 Java open-source applications. https://bastoica.github.io/files/papers/2024_sosp_wasabi.pdf
- **gap1-6 confirmed.** Report of the 12 June 2025 incident names missing error handling, no feature flag, and missing randomized exponential backoff. https://status.cloud.google.com/incidents/ow5i3PPK96RduMcb1SsW
- **gap1-7 confirmed.** 6,774 agent and 5,044 human merged PRs, about 1.62 times the odds. Preprint, v2 2026-09-24. https://arxiv.org/abs/2609.26847
- **gap1-8 partly_confirmed.** Numbers match, but this is not a study by Semgrep. Corrected: a University of Calgary study (Le et al.) that used the Semgrep scanner found vulnerabilities in 11.5% of 21,454 agentic PRs and 12.8% of 8,103 human PRs, with CWE-754 the most common type in both (75.1% and 57.6%). The human PRs are from June 2021 to June 2022, the agent PRs from 2025. https://ldklab.github.io/assets/papers/fps26-prs.pdf
- **gap1-9 confirmed.** 470 PRs (320 AI-co-authored, 150 assumed human), nearly 2x and about 8x, 2025-12-17. https://www.coderabbit.ai/blog/state-of-ai-vs-human-code-generation-report
- **gap1-10 partly_confirmed.** Counts match, but not all 95 were human-caught. Corrected: of 95 defects in agent-written code (one system built by the authors), traced through later human-directed corrections, 20 were no single source of truth and 20 incomplete change propagation; automated tests caught only 6. Surfacing: running the system 44, user report 23, reading 14, automated test 6, unrecorded 8. APSEC 2026 poster, submitted 2026-12-02. https://arxiv.org/pdf/2612.04234
- **gap1-11 confirmed.** 3.45% vs 7.40% of patches; agent refactor 6.72%, chore 9.35%, feature 2.89%. Python only, "potential" breaking changes by AST heuristic. Published 2026-07-31. https://dl.acm.org/doi/full/10.1145/3793302.3793610
- **gap1-12 confirmed** (secondary summary, which is the cited URL). 112 incidents, 31% / 21% / 13%. https://blog.acolyer.org/2019/06/21/what-bugs-cause-cloud-production-incidents/
- **gap1-13 confirmed.** 91 ad hoc transactions, 8 applications, 53 with issues, 33 developer-confirmed. TODS 2024 extends a SIGMOD 2022 paper with the same figures, so the data is older than the 2024 date. https://dl.acm.org/doi/full/10.1145/3638553 and https://dl.acm.org/doi/10.1145/3514221.3526120
- **gap1-14 confirmed.** Index without CONCURRENTLY, about 1 billion records; CI will block non-compliant PRs. https://blog.railway.com/p/incident-report-oct-28th-2025
- **gap1-15 partly_confirmed.** 11 of 55 (20%) is right. The 37% is narrower than stated. Corrected: in a comparison set of 105 cross-system-labeled issues from the 2014 Cloud Bug Study dataset (six Hadoop-based systems), 39 (37%) were CSI failures. It is not 37% of the open-source cases the paper studied (its own 120 cases are all CSI, drawn from 360 sampled multi-system issues). https://tianyin.github.io/pub/csi-failures.pdf
- **gap1-16 confirmed.** A01 broken access control; A10 mishandling of exceptional conditions is new (one of two new categories). The page now redirects to top10.owasp.org. https://top10.owasp.org/2025/0x00_2025-Introduction/
- **gap1-17 confirmed.** DORA announced in September 2026 it would not run the survey; the 2025 report is the latest of that series. https://leaddev.com/reporting/whats-next-for-dora

## Item corrections

- **SRE Workbook postmortem analysis:** license is not "not found". The page states CC BY-NC-ND 4.0 (copyright 2018 Google). https://sre.google/workbook/postmortem-analysis/
- **danluu/post-mortems:** no license file or license statement in the README (LICENSE, LICENSE.md, LICENSE.txt, COPYING all 404), so treat as all rights reserved. Latest commit 2026-08-31; entries run into 2026, not only 2025. https://github.com/danluu/post-mortems
- **OWASP Top 10:2025:** license is stated, and the two statements conflict. The published site footer says CC BY 3.0 Unported; the repository LICENSE file is CC BY-SA 4.0. URL moved to top10.owasp.org. https://top10.owasp.org/2025/0x00_2025-Introduction/ and https://raw.githubusercontent.com/OWASP/Top10/master/LICENSE

All other rows checked as stated (VOID closure notice confirmed, no date; SRE book CC BY-NC-ND 4.0 and 2nd edition listed; retry paper CC BY-NC-SA 4.0; follow-up fixes CC BY-SA 4.0; reverts paper CC BY 4.0; no license notice found on the metastable article).

## Other things noticed in the notes file

- Question 3, Semgrep bullet: "fewer than 2.2% of comments" follows the abstract, but Table 2 shows 2.2% of vulnerable agentic PRs had any vulnerability discussion. Cite the table.
- The reverts paper is internally inconsistent: its introduction swaps the labels and figures that its abstract gives for the top categories. Verify before quoting on a card.
