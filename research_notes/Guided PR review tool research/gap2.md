# How to assess and record what an engineer understood (lane gap2)

State as of 2026-12-22. "Older" marks sources from before 2024. "[snippet]" marks claims taken from a search result and not from a page I opened.

## 1. How accurate and consistent are LLMs at grading short explanations of code, and where do they fail?

### Takeaway
On intro-Python "explain in plain English" (EiPE) items, a GPT-4 binary grader reaches about 87% accuracy (kappa 0.73), and roughly one in seven wrong answers still passes. This is for tiny functions, per-question examples and students; I found no validation on real code changes, professional engineers or current models.

### Cited Findings
- Fowler et al., ACM TiiS, November 2025: 3,064 student answers to 17 EiPE questions in intro Python; ground truth is team-reconciled human grading. — [TiiS paper](https://vtechworks.lib.vt.edu/server/api/core/bitstreams/c1402cb1-fe4f-45d8-97ed-96dd98f765ef/content) (2025-11)
- Binary accuracy / kappa against that ground truth: OpenAI-embedding SVM 88.9% / 0.771; GPT-4 few-shot (5 pass and 5 fail examples per question) 86.6% / 0.725; code-generation grading 82.7% / 0.654; GPT-3.5 few-shot 75.0% / 0.455. The authors call most graders comparable to an average teaching assistant. — [same](https://vtechworks.lib.vt.edu/server/api/core/bitstreams/c1402cb1-fe4f-45d8-97ed-96dd98f765ef/content)
- GPT-4 grader errors: 51 false passes and 32 false fails; it was lenient toward incomplete and line-by-line answers. Code-generation grading: 82 false passes, 25 false fails. — [same](https://vtechworks.lib.vt.edu/server/api/core/bitstreams/c1402cb1-fe4f-45d8-97ed-96dd98f765ef/content)
- My calculation from the paper's test split (248 correct, 372 incorrect answers): false-pass rate about 14% for GPT-4 few-shot and 22% for code-generation grading; false-fail rate about 13% for GPT-4.
- Splitting the grade into dimensions: correctness 88.4% (kappa 0.764), high-levelness 92.6% (0.734), unambiguity only 77.2% (0.426). Requiring all three labels to match gave 66.1%. — [same](https://vtechworks.lib.vt.edu/server/api/core/bitstreams/c1402cb1-fe4f-45d8-97ed-96dd98f765ef/content)
- Humans also disagree: the three human raters all agreed 91% of the time on correctness and 70% on unambiguity; several shared grader "errors" were borderline answers that other instructors could score differently. — [same](https://vtechworks.lib.vt.edu/server/api/core/bitstreams/c1402cb1-fe4f-45d8-97ed-96dd98f765ef/content)
- In a pilot (182 students), students liked the code-generation grader best (58% liked it); the authors note this may be because it was more lenient. — [same](https://vtechworks.lib.vt.edu/server/api/core/bitstreams/c1402cb1-fe4f-45d8-97ed-96dd98f765ef/content)
- Older: Smith and Zilles (arXiv, 2023-11), 6,380 answers to 42 questions, code-generation grading with GPT-4: kappa 0.57–0.58 against trained TAs; most disagreement was leniency, especially on low-level descriptions of short code. — [arXiv 2311.14903](https://arxiv.org/pdf/2311.14903)
- Li et al. (arXiv 2606.03090, June 2026) report that rubric-based LLM graders remain highly vulnerable to prompt injection placed in the answer (I read the abstract and introduction only). — [arXiv](https://arxiv.org/abs/2606.03090)

### Inferences
- A pass from an LLM judge is weak evidence. Record it as "answer matched the rubric", with model and prompt version, never "understands X".
- The tool has no per-question labelled examples, because questions are generated per PR. Expect worse than the 87% above. This is an untested extrapolation.
- Ground the judge in checkable facts (the actual diff lines, a test run, an executed input) where possible, and grade correctness separately from wording quality.
- Code under review is untrusted input to the judge too (comments can carry instructions). Since the learner gains nothing by injecting their own private record, the bigger risk is author-controlled diff text.
- Let the user contest a grade and override it; keep the raw answer locally so a later model or a human can re-grade.

### Gaps
- I found no run-to-run consistency figure for a direct LLM grader on code explanations. (The 2023 study compared code-generation voting schemes only.)
- No validation on frontier 2025–2026 models, non-Python code, multi-file diffs or professionals found.

## 2. Which question formats measure comprehension in a minute or two, and can they be generated from a change?

### Takeaway
Behavior questions (predict output for an input) have the best, though small, evidence; syntax questions are poor. Template generation from a learner's own code works for simple constructs, but I found no published validity evaluation of LLM questions generated from a diff.

### Cited Findings
- Arvan et al. (arXiv 2605.23008, May 2026): 14 proxies, 8 Java snippets, 44 students, ground truth from 5 senior engineers. Kendall tau with expert difficulty ranking: output-prediction time 0.86, correct output-prediction time 0.79, function-summary time 0.71, syntax accuracy −0.37. Input-output questions and time measures were most reliable. Bug finding and tracing were not tested. — [arXiv](https://arxiv.org/html/2605.23008v1)
- Caveat: that study ranks how hard snippets are across people. It does not show that one person's single answer measures that person's understanding.
- Older: Lehtinen et al. (ITiCSE 2023) generated multiple-choice "questions about learners' code" by static analysis from 291 students' own working programs; 27% failed at least one of up to three simple questions. Success: variable names 86%, exception jump 85%, purpose of a line 95–97%. Wrong answers on the last two went with lower course points. — [arXiv 2306.16267](https://arxiv.org/html/2306.16267)
- Lehtinen, Koutcheme, Hellas (2024): GPT-3.5 and GPT-4 answering such questions about their own code made errors like those of novices. — [arXiv 2404.11734](https://arxiv.org/abs/2404.11734)
- [snippet] Open-source generators exist: qlcpy (Python) and qlcjs (JavaScript). — [qlcpy](https://github.com/teemulehtinen/qlcpy), [qlcjs](https://github.com/teemulehtinen/qlcjs)
- [snippet] Products and prototypes already quiz on PR diffs (for example a Bitbucket/Jira app that has the model write questions and grades deterministically). I saw no published question-quality data. — [know-your-diff](https://github.com/crjstobal/know-your-diff), [PR quiz Show HN](https://news.ycombinator.com/item?id=44726672)

### Inferences
- Default question: "for this input or event, what happens now, and what happened before?" It maps to the change and part of it can be checked by execution.
- Multiple choice grades deterministically and avoids the LLM-judge false-pass problem, but allows guessing and depends on an LLM-written answer key and distractors. Verify keys by execution where possible.
- Keep free-text "why/purpose" answers for learning feedback more than for scoring.
- One question per PR cannot support a skill estimate. Store events, not scores.
- A wrong answer may mean a bad question. Give a "question is wrong" button.

### Gaps
- No validated 1–2 minute instrument for change comprehension by professionals.
- No evidence on fault-location questions as a short measure, and no measured defect rate for LLM-generated questions or keys on diffs.

## 3. arXiv 2602.20206: the teach-back gate

### Takeaway
A blocking modal made novices explain AI-written code until GPT-4o scored it at least 3 of 5; the gated group repaired a later bug far more often than unrestricted AI users. The judge itself was never validated with agreement statistics.

### Cited Findings
All from [arXiv 2602.20206 v2](https://arxiv.org/html/2602.20206) (v1 2026-02-22, v2 2026-03-31; single author; says it is for Learning @ Scale, June 2026).
- Design: VS Code/Cursor extension; AI-origin insertions of 2+ lines or 50+ characters blocked Apply until the judge passed; save and direct-edit bypasses were reverted.
- Judge: GPT-4o, temperature 0.1, chosen to differ from the generator (Claude 3.5 Sonnet). SOLO rubric 1–5, pass at 3 ("relational"); below that, 2–3 Socratic questions without the answer. Prompt told it to ignore instructions in the code or explanation.
- Validation: the rubric was "calibrated with the help of an expert learning designer" following a prior method. No kappa, correlation or error rates are reported.
- Sample: N=78 novices (26 per arm), one 2-hour React session.
- Gate data: 412 attempts, 172 encounters, mean 2.4 attempts; 62% of rejected attempts were tautological.
- Repair without AI right after: manual 18/26 (69%), unrestricted 6/26 (23%), gated 16/26 (62%).
- Cost: gated group 64.6 min vs 48.2 min unrestricted. 72% of gated participants first called it annoying; the paper names a participant with "tautological" answers who failed.
- Telemetry stored lengths, scores and outcomes, never explanation or code text; local only.
- Stated threats: Hawthorne effect; novices only; repair as a proxy for understanding; one controlled task, no long-term follow-up. It also says friction alone, not explanation, cannot be fully ruled out as the cause.
- The Threats to Validity section does not discuss judge reliability. (An automated summary of the page claimed it did; the text does not.)
- Related professional-developer evidence: Shen and Tamkin's randomized study (arXiv 2601.20245, Jan 2026, v3 Nov 2026) found AI use impaired conceptual understanding, code reading and debugging when learning a new library, with no significant average speed gain; engaged interaction patterns preserved learning. — [arXiv](https://arxiv.org/abs/2601.20245)

### Inferences
- The result supports "make the person explain, then give hints", not "the LLM score is accurate".
- For experienced reviewers, a hard gate is untested and likely to be gamed or removed. Make questions optional and skippable; never block merge by default.

### Gaps
- No replication, no delayed test, no experienced-developer test of the gate found.

## 4. Open learner models and confidence calibration

### Takeaway
Showing learners their confidence next to their actual performance can improve self-monitoring, especially for weaker learners, but the evidence is small and student-only. Harms are poorly studied, not shown to be absent.

### Cited Findings
- Older: Al-Shanfari et al. (UMUAI, 2020): showing alignment between self-rated confidence and the system's estimate improved knowledge monitoring and performance, particularly for low achievers. The analysis I saw has about 30 students (F(1,26)), multiple-choice Java questions; the authors list small sample and narrow domain as limits. — [Springer](https://link.springer.com/article/10.1007/s11257-019-09253-4) (2020-01)
- Older: Bull and Kay give the reasons to open a learner model as prompting metacognition, self-regulation and reflection (as cited in the paper above). — [same](https://link.springer.com/article/10.1007/s11257-019-09253-4)
- [snippet] A research agenda says the OLM literature reports no negative side effects but still lacks a thorough review of effects on achievement and motivation, and warns that negative results may go unpublished. — [IJAIED agenda](https://link.springer.com/article/10.1007/s40593-020-00212-4) (2020)
- [snippet] A 2026 study reports that adding uncertainty to skill-meter style visualisations lowered users' interpretation performance. — [Springer chapter](https://link.springer.com/chapter/10.1007/978-3-032-29770-9_14) (2026)
- [snippet] A Frontiers systematic review (January 2026) associates inspectable models with monitoring, negotiable ones with calibration, editable ones with autonomy. — [Frontiers PDF](https://public-pages-files-2025.frontiersin.org/journals/education/articles/10.3389/feduc.2025.1760183/pdf)

### Inferences
- Ask for confidence before revealing the answer, then show "you said sure, the check disagreed". That is a fact about one event, not a grade of the person.
- Show the evidence behind each entry (question, answer, verdict, date) and let the user edit, dispute or delete it.
- Avoid skill meters, percentages and "mastered" badges: a handful of LLM-graded answers cannot support them.

### Gaps
- No OLM or calibration study with professional engineers found.

## 5. Harm from developer metrics and monitoring; privacy defaults

### Takeaway
Credible sources warn against using activity data to judge individuals, and monitoring on average slightly raises stress with no performance gain. A private, local, user-owned record with no manager view is the defensible default.

### Cited Findings
- Older: SPACE (Forsgren, Storey et al., ACM Queue, 2021): activity metrics "should never be used in isolation either to reward or to penalize developers"; it also warns that even PR or review counts are error-prone. — [ACM Queue](https://queue.acm.org/detail.cfm?id=3454124) (2021-03)
- DORA's metrics guide (2026-01) applies its metrics to an application or service, and lists goal-setting on metrics (Goodhart) and competing between teams as pitfalls. — [DORA](https://dora.dev/guides/dora-metrics/)
- Siegel, König, Lazar (2022, older), meta-analysis of 70 samples: electronic monitoring slightly lowers job satisfaction (r=−.10), slightly raises stress (r=.11), no relation to performance (r=−.01), small rise in counterproductive behavior (r=.09). Not developer-specific. — [CHB Reports](https://scidok.sulb.uni-saarland.de/bitstream/20.500.11880/34042/1/1-s2.0-S2451958822000616-main.pdf)
- [snippet] UK ICO guidance on monitoring workers (October 2023, older): monitoring must be necessary and proportionate, workers normally told in advance, least intrusive means; covert monitoring only in exceptional cases. The ICO page returned 403 to me. — [ICO](https://ico.org.uk/about-the-ico/media-centre/news-and-blogs/2023/10/ico-publishes-guidance-to-ensure-lawful-monitoring-in-the-workplace)
- Older: Ink & Switch local-first essay (2019): local copy is primary; ideals include privacy by default and user ownership and control; recommends easy export to standard formats such as JSON; developers should make clear when data leaves the device. — [Ink & Switch](https://www.inkandswitch.com/essay/local-first/)
- The teach-back study kept only lengths, scores and outcomes, locally. — [arXiv 2602.20206](https://arxiv.org/html/2602.20206)

### Inferences
Recommended defaults (design judgment, informed by the above):
- Local storage only; no account, server or telemetry by default.
- Plain, documented export (JSON and/or Markdown); one-click delete of one entry or everything.
- No manager, team or aggregate view, no leaderboard, no streaks, no PR check or comment that exposes results. Open source means forks can add these, so keep the core schema free of scores and rankings.
- State plainly that answering sends code and the answer to the chosen LLM provider; "local-first" does not cover that call. Support a local model or the user's own key.
- On a work machine the employer may still access local files and code-handling rules apply; do not promise secrecy.

### Gaps
- No study of harm specific to developer learning records. No DORA statement specific to individual monitoring found on the page I opened.

## 6. Minimal follow-up schedule

### Takeaway
Spacing is well supported for facts; for professionals the closest trial shows a short-term behavior gain that did not last. A single follow-up after a few days to a few weeks is a reasonable default, not a validated schedule for code concepts.

### Cited Findings
- Older: Cepeda et al. (2008), 1,350+ people learning facts: the best review gap was about 20% of the retention interval for delays of a few weeks, falling to about 5% at one year. — [paper page](https://www.yorku.ca/ncepeda/publications/CVRWP2008.html)
- Older: McEvoy et al. (JAMA Netw Open, July 2022), randomized crossover, 354 clinicians, 4-week spaced retrieval app: short-term improvement in some prescribing (odds ratio 2.56, 95% CI 0.80–8.21 for fluids), no change for opioid prescribing, gains not sustained after 8–12 weeks. 70% of questions were opened. — [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC9327570/). Note: the abstract calls the fluid effect significant (interaction P=.002) while the quoted odds-ratio interval crosses 1.
- [snippet] No peer-reviewed test of spaced repetition for learning a codebase or AI-written code surfaced; developer FSRS tools found are product announcements. — [Engram announcement](https://www.earezki.com/ai-news/2026-07-13-engram-launches-as-evidence-based-learning-engine-for-developers/) (2026-07)

### Inferences
- If the goal is to remember for about a month, 20% of that is about 6 days. One resurfacing at roughly 3–10 days, ideally when a later PR touches the same concept, is defensible. This is extrapolated from fact learning.
- Ask a new variation, not the same question, so the follow-up is not recall of the earlier PR.
- FSRS fits schedulers with many repeated reviews of the same card; with one or two events per concept a fixed interval is simpler. I did not verify FSRS documentation (the old wiki page has moved).

### Gaps
- No evidence from software engineers on any follow-up interval.

### What the tool should record, claim and avoid claiming (synthesis for all questions; design judgment)
- Record: concept tag, PR reference, question and format, the user's answer, confidence before feedback, verdict plus how it was decided (executed check, answer key, LLM judge with model/prompt version), hints or assistance used, dispute flag, follow-up date. Record "shipped/reviewed" as a separate fact from "answered correctly".
- Claim: "On this date you explained or predicted this, with or without help."
- Avoid claiming: mastery, skill level, readiness to approve, PR safety, comparison with others, or that a passed question means the whole change was understood.
