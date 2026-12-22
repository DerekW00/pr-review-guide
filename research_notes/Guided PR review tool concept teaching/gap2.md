# How to ask, and check without an LLM, a short "apply this concept here" question (lane gap2)

Researched 2026-12-22. "Older" marks sources published before 2024. "Abstract only" marks claims read from an abstract, not the full paper. Design notes are the researcher's inferences, not findings of the sources.

## 1. How accurate is self-grading against a model answer, checklist or idea units, and what reduces overconfidence most?

### Takeaway
A model answer reduces overconfidence a lot, and splitting it into idea units reduces it further, but learners stay overconfident. When correct answers can look very different on the surface (as with "apply this concept to this code"), standards help less unless the learner is also made to compare structure.

### Cited Findings
- Older (2009), abstract only. Middle-school students gave full or partial credit to 73% of their commission errors (wrong answers) with no standard, and 44% with the full correct definition shown. Judging idea units first reduced overconfidence further. Recall of definitions, not application. — [Lipko et al., J Exp Psychol Appl](https://doi.org/10.1037/a0017599)
- Older (2011), abstract only. College students' idea-unit judgements reduced overconfidence for commission errors; self-generated idea units also did; students were overconfident even when grading other students' answers. — [Dunlosky, Hartwig, Rawson, Lipko, QJEP](https://doi.org/10.1080/17470218.2010.502239)
- 2024. In "dissimilar-solution tasks" (correct answers share structure but not surface), earlier studies show clearly smaller effects of standards than in recall tasks (where the paper cites d = 0.61 to 1.21 for full answers and 1.11 to 1.90 for idea units). In two experiments (N = 139 and 170, students generating their own examples of concepts), standards raised self-assessment accuracy, and adding support for comparing structural features raised it more. The paper is CC BY-NC. — [Froese & Roelle, Learning and Instruction 94](https://doi.org/10.1016/j.learninstruc.2024.101998)
- 2023 (older). Meta-analysis of 160 articles, 29,352 participants: students overestimate on average (g = 0.206); the relation with expert scores is z = 0.472. Overestimation is smaller with feedback, more self-assessment experience and more content knowledge. Heterogeneity was large and many studies lacked methodological detail. — [León, Panadero, García-Martínez, Educ Psychol Rev](https://link.springer.com/article/10.1007/s10648-023-09819-0)
- 2024, abstract only. N = 118: a rubric improved self-assessment accuracy (less bias) for written abstracts, but did not make learners' later study choices more effective. — [Krebs et al.](https://econtent.hogrefe.com/doi/full/10.1026/0049-8637/a000296)
- 2026, abstract only. In a first-year programming course (203 students), students demonstrated 98.1% of 11,093 tasks they had marked done when examined orally; all overestimates came from 44 students and the last nine (harder) tasks. The design could only catch overestimation. Preprint. — [arXiv 2609.38951](https://arxiv.org/abs/2609.38951)
- 2026. 622 peer code reviews in an intro Java course: support type (none, tests, model solution, checklist) made no significant overall difference to correctness judgements. Students spotted correct code far better than incorrect code; with a model solution the true-negative rate was lowest (.33 for syntax). This is peer assessment, not self-assessment. CC BY 4.0. — [Strickroth, SIGCSE Virtual 2026](https://www.tel.ifi.lmu.de/pubs/2026/sigcse-virt/evaluating-the-effects-of-automated-test-results-model-solutions-and-checklists-on-peer-code-review-a-quantitative-study.pdf)

### Inferences
- Card feedback should be 2 to 4 short required points ("idea units"), each ticked separately, never one "did you get it?" button.
- For each ticked point, ask the learner to select the words in their own answer that state it. This is a cheap, no-LLM version of structural comparison support. It is an extrapolation: the study's support is not identical and nobody tested this exact UI.
- Store the ticks as "self-marked". Never treat them as verified.
- A model solution alone may make people approve code that looks like it. State on the card what would make an answer wrong.

### Gaps
- No study found on self-grading short concept-application answers about code by working engineers.
- No head-to-head comparison of model answer vs checklist vs idea units for application tasks that names a winner.
- The full texts of Lipko 2009 and Dunlosky 2011 were not read.

## 2. Which deterministically checkable formats measure understanding rather than recognition?

### Takeaway
No format has evidence that it measures understanding by itself. Judging each option true/false reveals more than picking one; two-tier items are vulnerable to cueing; questions about code (especially tracing) carry some signal.

### Cited Findings
- 2019 (older). Same wording given as multiple-choice (MC) or multiple-true-false (MTF) to 194 biology students: MTF better identified who held misconceptions, MC correct rates overstated full mastery, and nearly half of correct MC answerers would likely have endorsed a distractor. — [Brassil & Couch, Int J STEM Educ](https://link.springer.com/article/10.1186/s40594-019-0169-0)
- 2001 (older), abstract only. Think-aloud with six students on a two-tier instrument: they used test-taking strategies to choose the reason, and some distractors led them to accept new false ideas. — [Griffard & Wandersee](https://doi.org/10.1080/09500690110038549)
- 2015 (older) review. Two-tier items can give reason-choice clues from tier one, and cannot separate lack of knowledge from misconception or a correct answer from a guess; this motivated three- and four-tier forms (adding confidence). — [Kaltakci-Gurel et al.](https://doi.org/10.12973/eurasia.2015.1369a)
- 2015 (older), abstract only. Whether the reason tier is harder than the answer tier differs by instrument, so it cannot be assumed. — [Fulmer et al.](https://link.springer.com/article/10.1186/s41029-015-0005-x)
- 2023 (older). Multiple-choice questions generated from students' own Python (291 analysed): 27% failed at least one question about code that worked. Failing the "which line can jump to the except block" (tracing) and "purpose of this line" questions went with lower course points; the variable-name question did not. Three questions only, one course; guessing not addressed. — [Lehtinen, Seppälä, Korhonen](https://arxiv.org/html/2306.16267v1)

### Inferences
- Best fit for a deterministic card: (a) "predict what happens when X" tied to a concrete failure; (b) 3 to 4 statements each judged true/false, including one "this concept does not apply here"; (c) one optional free line for the reason, self-marked against idea units. Prefer (b) over single-best MC and over a two-tier reason menu.
- Variable names and syntax questions add little; ask about execution, failure order or purpose.
- A correct key match is evidence of one right choice, not of understanding. Label it that way.
- Hand-written questions on a card cannot follow the PR's code without a model. Without a model the deterministic key can only test the card's own scenario; the question about the learner's diff stays free text plus self-mark.

### Gaps
- No validity evidence found for "mark the risky line", "choose the violated invariant" or "pick between two code variants" as measures of design understanding.
- Parsons problems: the search found evidence about learning to write code, not about judging design concepts, so they were not pursued.

## 3. Misconception studies and inventories that could become card questions

### Takeaway
Good sources exist for concurrency, security, retries and transaction use. None was found for distributed-systems consistency, idempotency, caching or API compatibility, so those cards need incident and bug studies and should not claim "common student misconception".

### Cited Findings
Inventory status
- 2023 (older), abstract as summarised by search. A systematic review counted 33 computing concept inventories, 12 validated. — [Ali et al., ICER 2023](https://icer2023.acm.org/details/icer-2023-papers/29/Taking-Stock-of-Concept-Inventories-in-Computing-Education-A-Systematic-Literature-R) (read through a search summary only; low confidence)
- Older (2014), search summary only. An OS concept inventory exists. — [Webb & Taylor](https://www.cs.oberlin.edu/~ctaylor/pubs/OSCI14.pdf)

Concurrency (question seeds)
- 2021 (older). 137 exam solutions, 61 incorrect, yielded 10 wrong assumptions, including: a stronger memory model than provided, a function never running concurrently with itself, a lock in a function making the whole function exclusive, and that rare failures are acceptable. Critical sections were often too small or split. — [Strömbäck, Mannila, Kamkar](https://doi.org/10.15388/infedu.2021.29)
- 2019 (older). 216 exam answers: most students identified the cause from symptoms, only about half fixed it; many used one lock for several instances or several locks for one. — [Strömbäck et al., ITiCSE](https://dl.acm.org/doi/pdf/10.1145/3291279.3339415)

Transactions
- 2017 (older). In 12 popular e-commerce apps, 22 concurrency vulnerabilities; 5 came from weak default isolation and 17 from wrong transaction scope (including no transaction). — [Acolyer summary of Warszawski & Bailis, ACIDRain](https://blog.acolyer.org/2017/08/07/acidrain-concurrency-related-attacks-on-database-backed-web-applications/) (summary of the paper, not the paper)

Security
- Older (interviews 2016). 26 think-aloud interviews with cybersecurity students: client-side defence thought sufficient, over-generalisation, and conflating authentication with authorization, hashing with encryption, threat with risk. — [Cybersecurity student misconceptions, CATS project](https://par.nsf.gov/servlets/purl/10110275)
- 2020 (older). The CATS inventories use scenario, question and five options, with distractors drawn partly from those interviews; the authors report that building and validating them was far harder than expected. — [Sherman et al.](https://arxiv.org/pdf/2004.05248)

Retries
- 2024. 70 fixed retry bugs in open-source Java distributed applications: whether to retry (wrong policy 17, missing 8), when and how often (no delay 10, no or broken cap 13), how (state not reset 12, job tracking 8, other 2). Of the wrong-policy bugs, 9 retried non-recoverable errors and 8 failed to retry recoverable ones. These are bug causes, not measured misconceptions. — [Stoica et al., SOSP 2024](https://par.nsf.gov/servlets/purl/10634705)

Software design
- 2006 (older). 149 designs by near-graduating students: 21% restated the spec or less, 41% added almost nothing, 29% a first step, 9% partial or complete. Grades did not predict design performance. — [Eckerdal et al., SIGCSE 2006](https://dl.acm.org/doi/pdf/10.1145/1121341.1121468)

### Inferences
- Draft card questions: "Is this critical section too small?"; "Can this handler run concurrently with itself?"; "Is the read-check-write inside one transaction, and does the default isolation level protect it?"; "Which errors here must not be retried?"; "What caps the retries?"; "Does the server enforce this check, or only the client?"; "Is this authentication or authorization?"
- Write your own wording and cite the source. Reuse licenses of the inventory items were not checked, and inventory items are often restricted to protect validity (not verified here), so do not copy them.

### Gaps
- No peer-reviewed misconception study found for distributed-systems consistency, consensus or partial failure; DSLabs ([EuroSys 2019](https://dl.acm.org/doi/10.1145/3302424.3303947)) only reports common Paxos implementation errors anecdotally.
- No study found on misconceptions about idempotency, caching or cache invalidation, expand-and-contract migrations, backward-compatible API changes or least privilege. Only one short search each; absence is not proven.
- No transaction-isolation concept inventory found.

## 4. Several defensible answers, and "when this concept does not apply"

### Takeaway
Health professions use expert-panel scoring (script concordance) for judgement with no single answer; it needs a panel, so a solo open-source tool cannot score that way. Applicability is a distinct thing to learn and test, and it needs varied cases including near-misses.

### Cited Findings
- Older, search summaries only. Script concordance tests show a scenario, ask how new information changes a judgement, and give partial credit by agreement with a reference panel; no single correct answer. No software-engineering application found. — [Construction guidelines](https://pmc.ncbi.nlm.nih.gov/articles/PMC2427021), [review](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6002295/)
- 2012 (older, foundational). "Knowing when" may be harder than knowing what to do. Learners can induce conditions that are too broad or too narrow, and only varied tasks with changed surface details, including ones where the naive rule fails, can detect this. — [Koedinger, Corbett, Perfetti](https://onlinelibrary.wiley.com/doi/10.1111/j.1551-6709.2012.01245.x)
- 2020 (older), abstract only. With feedback, mixing correct and incorrect examples gave the best classification; incorrect or mixed examples gave the best "what is missing / how to fix" performance, especially with explanatory feedback. — [Corral & Carpenter](https://doi.org/10.1177/1747021820909454)
- 2022 (older). Meta-analysis, 44 comparisons, n = 3,869: refutation text beats other conditions, g = 0.41. — [Schroeder & Kucera](https://doi.org/10.1007/s10648-021-09656-z)
- 2020 (older), abstract only. N = 161 medical students: refutation text gave no extra gain over a plain explanation; high-confidence errors were corrected less often (35.8%) than low-confidence ones (61.4%). — [Versteeg et al.](https://doi.org/10.1186/s12909-020-02166-6)

### Inferences
- Each card needs a "does not apply when" section and at least one scenario where the right answer is "not needed here".
- For trade-off questions, do not mark right or wrong. Show two or three defensible positions with the condition that favours each, and record only that the learner chose and gave a reason.
- Feedback for a wrong key: name the tempting belief, say why it fails, give the correct rule. Do not expect a large gain from the refutation wording itself.
- An optional "how sure" control is cheap and could order the weekly review (high-confidence misses first).

### Gaps
- No validated software-design judgement instrument with multiple defensible answers found.

## 5. When do two tasks exercise the same knowledge component, and what does that mean for matching across PRs?

### Takeaway
A knowledge component is inferred from performance on a set of related tasks, and tutoring systems check their task-to-component mapping against performance data. One user with sparse, irregular events gives no such data, so "same concept" is an author's tag, not a measured fact.

### Cited Findings
- 2012 (older, foundational). A knowledge component is "an acquired unit of cognitive function or structure" inferred from performance on related tasks; assessing one with variable conditions needs several varied tasks. — [KLI framework](https://onlinelibrary.wiley.com/doi/10.1111/j.1551-6709.2012.01245.x)
- 2025 to 2026, search summaries only. Work on programming knowledge components validates them by learning-curve fit; one paper notes many human-made components in a public dataset are practised fewer than three times, which hurts curve fitting. — [arXiv 2602.17542](https://arxiv.org/pdf/2602.17542), [arXiv 2502.18632](https://arxiv.org/pdf/2502.18632v3)

### Inferences
- A rule firing on "retry" in two PRs does not mean both need the same skill (cap vs non-retriable error vs idempotency). Tag at a finer grain: concept plus one decision, for example `retry/which-errors`, `retry/cap-and-backoff`, `retry/safe-to-repeat`.
- A rule match should say "this card may apply", and offer "does not apply here" as a first-class answer. Record that answer; it also tells the maintainer a rule is noisy.
- Do not compute mastery probabilities or learning curves from one person's handful of events.
- A repeat on a different file or language is a better test of transfer than the same file again; store enough context (repo, file type, days since last) to show which it was.

### Gaps
- No study found on matching concepts across real code changes at week-to-month irregular intervals.

## 6. Which record states are supported, and which labels are not?

### Takeaway
The record can report events: shown, answered, self-marked, matched a key, asked again later. It cannot report mastery, competence or retention.

### Cited Findings
- Older (year not confirmed). Common mastery thresholds mix how much the learner knows with how certain the estimate is; reading "0.95" as a 95% chance of mastery holds only if knowledge is binary, which is far from true for coarse components. — [Pelánek, Conceptual Issues in Mastery Criteria](https://www.fi.muni.cz/~xpelanek/publications/mastery-modeling.pdf)
- Older (2011). Even with idea units, self-judged correctness is inflated (section 1). — [Dunlosky et al.](https://doi.org/10.1080/17470218.2010.502239)
- 2024. Rubrics improved self-judgement accuracy without improving later study decisions. — [Krebs et al.](https://econtent.hogrefe.com/doi/full/10.1026/0049-8637/a000296)
- 2019 (older). One multiple-choice success overstates mastery (section 2). — [Brassil & Couch](https://link.springer.com/article/10.1186/s40594-019-0169-0)

### Inferences
- Suggested event log, append-only: `card_shown`, `skipped`, `not_applicable` (learner's call), `answered` (free text kept), `key_match` / `key_miss` (with question id), `self_marked` (per idea unit: present / missing / unsure), `asked_again` (days since last, same or different context).
- Derived labels allowed: "seen", "answered", "self-checked", "matched key once", "answered again N days later". Show dates and counts.
- Avoid: "mastered", "learned", "understood", "proficient", "retained", any percentage score or streak of competence, and "applied" (answering a card about code is not applying the concept in work).
- Weekly review line: "You answered 3 questions on transaction scope in 2 PRs; you marked 'lock covers the read' missing once." That claim is fully backed by the record.

### Gaps
- No study found that validates a particular set of state names, or that tests neutral records against mastery labels with professional developers.
