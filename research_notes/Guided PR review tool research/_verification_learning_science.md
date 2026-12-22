# Verification: learning_science lane

Checked 2026-12-22. 15 confirmed, 2 partly confirmed (3 and 13), 0 refuted, 0 unverifiable.

## Claims

- **learning_science-1: confirmed.** 52 engineers, 50% vs 67%, d=0.738, p=0.01, largest gap on debugging, time difference not significant (p=0.391). Caveat: the blog says "mostly junior", but the paper's balance table has 29 of 52 with 7+ years. https://www.anthropic.com/research/AI-assistance-coding-skills and https://arxiv.org/html/2601.20245v2
- **learning_science-2: confirmed.** Pattern names, n values and thresholds match; clusters are n=2 to 7 and associational. https://arxiv.org/html/2601.20245v2
- **learning_science-3: partly confirmed.** Corrected: 50% of 885 used See Solution on at least one problem and 14% on all three; lower performers used it more, and their activity bunched in the last day before the deadline. Use of the button was independent of when students started the lab (chi-square(7)=5.92, p=0.55), so "those near deadlines used it more" is not supported. One graded lab, correlational. https://arxiv.org/pdf/2504.11146 (section 4.1.2)
- **learning_science-4: confirmed.** 54 per study (not per arm), g=0.66 in both, post-test -16.5 and -13.0 points. Caveat: not randomized (intact cohorts), one graduate course, immediate test only. https://arxiv.org/html/2612.22620
- **learning_science-5: confirmed.** 26 per arm; 20/26 (77%) vs 10/26 (39%) failed. Caveats: single-author preprint; no pairwise test reported; the manual arm succeeded more often (69%) than the gated arm (62%); the reported chi-square 13.8 recomputes to about 12.7 from the paper's own counts (still significant). https://arxiv.org/html/2602.20206
- **learning_science-6: confirmed.** 219,476 PRs, 106 participants, 64% lower odds for one of two defects. 2022, older. https://arxiv.org/abs/2208.04259
- **learning_science-7: confirmed.** 48%, 127%, -17% (GPT Base). The PNAS correction of 2025-08-20 fixed only an author affiliation. https://www.pnas.org/doi/10.1073/pnas.2422633122 and https://www.pnas.org/doi/10.1073/pnas.2518204122
- **learning_science-8: confirmed.** 194 students, medians 4.5 vs 3.5, 0.63, median 49 vs an assumed 60 minutes. Immediate test, two lessons. https://pmc.ncbi.nlm.nih.gov/articles/PMC12179260/
- **learning_science-9: confirmed.** About 15% used it, mostly for answers; lower grades and less course engagement. The Hechinger article is dated 2026-11-02 (not October). The working paper (version October 2026, instructor-level randomization, 2,379 students) reports -0.37 SD grades among sections of the same course. https://hechingerreport.org/proof-points-ai-tutor-results/ and https://edworkingpapers.com/sites/default/files/ai26-1598.pdf
- **learning_science-10: confirmed.** 242 studies; d=0.85, 0.74, 0.54. Caveats: nothing after 2014, mostly surface or factual outcomes tested soon after. https://www.frontiersin.org/journals/education/articles/10.3389/feduc.2021.581216/full
- **learning_science-11: confirmed.** 199 analysed; nutrition decision task, not code and not learning. 2021, older. https://arxiv.org/abs/2102.09692
- **learning_science-12: confirmed.** https://arxiv.org/abs/2405.17739
- **learning_science-13: partly confirmed.** Corrected: compared with a chatbot (no no-AI arm), the agent raised initial completion and lowered comprehension (p<0.002, d>0.80), but accuracy on the later extension task did not differ significantly ("no less able to extend", appendix A.6). That task barred the agent but all users had the chatbot, so it was not unaided. Low-effort behaviours, including auto-accepting edits, went with lower comprehension. The abstract's "do not prepare users to extend their code" reads stronger than the results. https://arxiv.org/html/2607.26375
- **learning_science-14: confirmed.** https://www.microsoft.com/en-us/research/?p=1135061
- **learning_science-15: confirmed.** The paper says "AI-assisted authoring" raised burden; all self-report. "Prioritising reviewer attention" is in the abstract's top strategy groups, but the top three surveyed single strategies are author self-review (27%), author intent context (26%) and documentation (19%); PR-prioritising tools scored 8%. https://arxiv.org/html/2611.18939
- **learning_science-16: confirmed.** Revision of 2026-08-12, 19%, mainly reduced hiring, descriptive. Newer monthly dashboard (November 2026 data, a different measure): ages 22-25 in high-exposure jobs down 4.2% year over year. https://digitaleconomy.stanford.edu/publication/canaries-in-the-coal-mine-six-facts-about-the-recent-employment-effects-of-artificial-intelligence/ and https://www.adpresearch.com/research/canaries-dashboard-employment-in-ai-exposed-occupations-shrank-2
- **learning_science-17: confirmed.** Learning also adds the same Insight blocks as Explanatory. https://code.claude.com/docs/en/output-styles

## Tool corrections

None (no tool rows supplied).

## Fixes needed in learning_science.md

- Q1, arXiv 2607.26375 line: drop "and later unaided extension".
- Q8, Maryland line: the working paper is readable and gives -0.37 SD; the Hechinger date is 2026-11-02.
