# Learning science, AI assistance and skill formation: what a learning-oriented PR review tool should do

Researched 2026-12-22. Sources dated before 2024 are marked [OLDER]. "(snippet)" means the claim comes from a search summary and the page was not opened, so treat it as unverified. Preprints are not peer reviewed unless a venue is named. Firecrawl page scraping ran out of credits during the run, and several PDFs could not be decoded.

## Q1. The 2026 Anthropic study and other controlled studies of AI help and programmer learning (2024-2026)

### Takeaway
Unrestricted answer-giving often raises task performance and lowers unaided understanding; asking conceptual questions, demanding explanations, or following generated code with comprehension questions is associated with keeping it. The effect is not universal: a 2026 meta-analysis found no significant average effect on learning.

### Cited Findings

Anthropic (Shen and Tamkin, arXiv 2601.20245, blog 2026-01-29):
- Randomized trial, 52 engineers who used Python weekly and had not used Trio. Task: 35 minutes building two Trio features, then an unaided quiz. AI group 50% vs 67% by hand (d = 0.738, p = 0.01); largest gap on debugging. Time about 23 vs 25 minutes (p = 0.391, not significant). — [Anthropic](https://www.anthropic.com/research/AI-assistance-coding-skills) (2026-01)
- The blog calls participants "mostly junior", but the paper's balance table has 4 with 1-3 years, 19 with 4-6 and 29 with 7+. — [Paper v2](https://arxiv.org/html/2601.20245v2) vs [Anthropic](https://www.anthropic.com/research/AI-assistance-coding-skills)
- Low-scoring patterns (under 40%): AI delegation (n=4, 39%, 19.5 min); progressive AI reliance (n=4, 35%, 22 min); iterative AI debugging (n=4, 24%, 31 min). — [Anthropic](https://www.anthropic.com/research/AI-assistance-coding-skills)
- High-scoring patterns (65%+): generation-then-comprehension (n=2, 86%, 24 min); hybrid code plus explanation (n=3, 68%, 24 min); conceptual inquiry only (n=7, 65%, 22 min). — [Anthropic](https://www.anthropic.com/research/AI-assistance-coding-skills)
- Authors' limits: small clusters (2-7), pattern links are not causal, about one hour, immediate quiz only, chat sidebar and not an agent (they expect agents may be worse), new-library learning only. — [Paper v2](https://arxiv.org/html/2601.20245v2)

Other controlled studies:
- Meta-analysis, 23 studies (2019-2025): productivity g = 0.33 (CI 0.09 to 0.58); learning g = 0.14 (CI -0.18 to 0.47, not significant). — [arXiv 2605.04779](https://arxiv.org/abs/2605.04779) (2026-05, abstract via paper index)
- 54 students building a website with a code-editing agent or a chatbot: agent helped initial completion and hurt comprehension and later unaided extension; copy-paste prompts and auto-accepted edits went with lower comprehension; users still preferred the agent. No effect sizes in abstract. — [arXiv 2607.26375](https://arxiv.org/abs/2607.26375) (2026-07, in-progress preprint)
- 78 participants, custom Cursor plugin: manual, unrestricted AI, or AI with an "Explanation Gate" (teach-back judged by an LLM before code is integrated). Both AI arms beat manual on function; on a later 30-minute no-AI maintenance task 77% of unrestricted users failed vs 39% of gated users. Single author. — [arXiv 2602.20206](https://arxiv.org/abs/2602.20206) (2026-02, rev. 2026-03)
- 55 analysed CS undergraduates, three C tasks, ChatGPT vs web search: code scores 89% vs 69%; recall 41% vs 53% immediately and 39% vs 52% at 48 h; self-attributed authorship 45% vs 81%. — [arXiv 2609.21194](https://arxiv.org/abs/2609.21194) (2026-09, abstract via paper index)
- 15 CS graduate students, brownfield tasks, Copilot vs none: performance up, comprehension unchanged (p = 0.59); higher-comprehension participants did write-then-view verification loops 4.7x as often (p = 0.001). — [arXiv 2511.02922](https://arxiv.org/abs/2511.02922) (2025-11, abstract via paper index)
- Nearly 1,000 high-school maths students (not programming): practice grades +48% with plain GPT-4 and +127% with a guarded tutor; once removed, plain GPT-4 group scored 17% worse than never-access; the guarded tutor largely removed the harm. — [PNAS record](https://ideas.repec.org/a/nas/journl/v122y2025pe2422633122.html) (2025)
- Undergraduates, proctored essay task (not programming): AI access raised immediate and one-week unaided scores; gains persisted for students using AI as tutor and faded when AI wrote for them. — [arXiv 2607.08849](https://arxiv.org/abs/2607.08849) (2026-07, rev. 2026-10)
- 151 participants (95% professionals): AI-assisted Java code was no harder for others to evolve without AI; first phase was 30.7% faster with AI. Code maintainability and human learning are separate outcomes. — [arXiv 2507.00788](https://arxiv.org/abs/2507.00788) (2025-07, abstract via paper index)
- 16 experienced developers, 246 tasks on their own repos: AI made them 19% slower while they estimated 20% faster. A calibration warning, about early-2025 tools. — [METR, arXiv 2507.09089](https://arxiv.org/abs/2507.09089) (2025-07)

### Inferences
- The unit to measure is unaided understanding, not "review completed".
- Reviewing agent code is the delegation case by default: the reviewer did not generate anything. The tool should add a generation step (predict, explain) and offer conceptual Q&A.
- An AI review that only lists bugs resembles "iterative AI debugging", the lowest-scoring pattern (association only).
- "Ask then explain" after reading is compatible with the high-scoring patterns, so explanations need not be withheld, only sequenced.

### Gaps
- No controlled study found on AI-assisted code review specifically, or on months-long skill outcomes for working engineers.

## Q2. Critical thinking and cognitive offloading with generative AI

### Takeaway
The direction is consistent but the two best-known studies are weak causal evidence: one is a self-report survey, the other a small, disputed preprint.

### Cited Findings
- Lee et al. (CHI 2025): survey of 319 knowledge workers, 936 work examples. Higher confidence in GenAI went with less critical thinking; higher self-confidence with more. Effort shifted to verification, integrating responses and task stewardship. — [Microsoft Research](https://www.microsoft.com/en-us/research/?p=1135061) (2025-04)
- "Your Brain on ChatGPT": EEG essay study, 54 people in sessions 1-3, 18 in session 4; LLM users had the weakest connectivity and lowest ownership; LLM-to-unaided switchers stayed low. People who wrote unaided first and then used an LLM showed higher recall. — [arXiv 2506.08872](https://arxiv.org/abs/2506.08872) (v1 2025-06, v2 2025-12)
- A published comment raises small sample and low power, a participant-count mismatch, unclear multiple-comparison correction and limited reproducibility detail. (snippet) — [arXiv 2601.00856](https://arxiv.org/abs/2601.00856) (2025-12)

### Inferences
- "Attempt first, then AI" has support beyond code (the session-4 crossover), but from n=18.
- Ask the reviewer's own risk call before showing the AI's; show the evidence for AI claims so verification is the easy path.
- Do not quote "cognitive debt" brain findings in the project's README as established.

### Gaps
- No author reply or peer-reviewed resolution of the EEG dispute found. Lee et al. regression coefficients not read (PDF undecodable).

## Q3. Novice programmers with AI tools

### Takeaway
Strong novices accelerate; struggling ones gain an illusion of competence. The tool cannot assume the learner knows when they are lost.

### Cited Findings
- Prather et al. (ICER 2024): 21 lab sessions with observation, interviews, eye tracking. Students who planned first used GenAI to speed up and ignored bad suggestions; strugglers had old metacognitive difficulties compounded plus new ones and ended with an "illusion of competence". — [arXiv 2405.17739](https://arxiv.org/abs/2405.17739) (2024-05)
- 98 ninth-graders (maths): overwhelmingly chose scaffolded support up front, then mostly made instrumental requests with almost no self-monitoring. Work in progress. — [arXiv 2606.08568](https://arxiv.org/abs/2606.08568) (2026-06, abstract via paper index)
- 11,406 students, 200 classes, one GenAI tutor: 10.4% of sessions were shallow copy-paste, and shallow engagers tended to stay shallow. — [arXiv 2602.00447](https://arxiv.org/abs/2602.00447) (2026-01, abstract via paper index)
- 86 Python programmers judging LLM-written assertions: 74% accuracy on correct ones, 49% on incorrect ones, with similar confidence. — [arXiv 2607.08885](https://arxiv.org/abs/2607.08885) (2026-07, abstract via paper index)

### Inferences
- Trigger checks from behaviour (approving fast, no file opened, copy-paste questions), not from the learner asking for help.
- Stated intent to "learn" does not predict behaviour.

### Gaps
- Little on early-career professionals as opposed to students.

## Q4. AI tutors designed for learning and their design rules

### Takeaway
Purpose-built, content-grounded tutors with structured scaffolding can beat strong teaching; a generic "learning mode" or an optional bolt-on assistant does not reliably help.

### Cited Findings
- Kestin et al. (Scientific Reports 2025): randomized crossover, 194 Harvard physics students. AI tutor vs in-class active learning: median post-test 4.5 vs 3.5 from a 2.75 baseline, effect 0.63 SD (0.73-1.3 in quantile regression), median 49 vs 60 minutes; immediate test, two lessons. — [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC12179260/) (2025-06)
- Its design rules: active engagement, manage cognitive load, growth mindset, step-by-step scaffolding (enforced by platform structure because the system prompt alone was unreliable), accuracy via pre-written worked solutions, targeted timely feedback, self-pacing. — [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC12179260/)
- Gemini Guided Learning, two classroom studies of 54 each: higher worksheet scores (g = 0.66) but lower unaided post-test, 16.5 points below Gemini General Mode and 13.0 below instructor-led. Complaints: verbosity, prerequisite mismatch, hard-to-verify diagrams. — [arXiv 2612.22620](https://arxiv.org/abs/2612.22620) (2026-12-14)
- 50 people learning nuclear safety: unrestricted bot out-gained Socratic and adaptive modes on an immediate test (d > 0.80); Socratic users tried the hints then progressively disengaged. — [arXiv 2609.00584](https://arxiv.org/abs/2609.00584) (2026-09, abstract via paper index)
- ChatGPT Study mode (2025-07): custom system instructions for active participation, cognitive load, metacognition, curiosity, actionable feedback; guiding questions, hints, knowledge checks; toggle on or off mid-conversation; OpenAI says behaviour can be inconsistent. — [OpenAI](https://openai.com/index/chatgpt-study-mode/) (2025-07; page as served 2026-12)
- Claude Code "Learning" output style: explains choices and leaves a few lines as TODO(human) only at real design decisions, then waits; "Explanatory" adds Insight blocks only. Saved as a setting, so it persists. — [Claude Code docs](https://code.claude.com/docs/en/output-styles) (read 2026-12)
- CS50 duck: despite instructions not to, still sometimes gives extensive code ("instruction dilution"). (snippet) — [CS50 paper](https://cs.harvard.edu/malan/publications/fp0627-liu.pdf) (2025); a Harvard Gazette piece reportedly says up to a quarter of the time (snippet) — [Gazette](https://news.harvard.edu/gazette/story/2026/09/taming-the-duck-for-starters/) (2026-09)
- Khanmigo: a school trial reportedly found small gains like practice without AI, with nearly all students trying the tutor but rarely engaging substantively. (snippet from a vendor page; verify) — [blits.ai](https://www.blits.ai/ai-use-cases/ai-tutor-for-students)

### Inferences
- Enforce the learning sequence in UI state (reveal gates), not only in the prompt.
- Ground explanations and grading in the diff, repo, tests and PR intent; a tool-generated "expected answer" should cite file and line.
- Keep turns short and matched to the reviewer's prior knowledge.
- Evaluate with a delayed unaided check, never with in-session success.

### Gaps
- No independent outcome trial found for Claude learning modes or ChatGPT Study mode. Gemini result is one two-study preprint.

## Q5. Learning principles with good evidence, each as one interaction

### Takeaway
Retrieval practice and spacing have the strongest evidence, self-explanation is solid-moderate, the rest are narrower. Everything below is transfer: none has been tested on code review.

### Cited Findings
- Dunlosky's techniques re-analysed (242 studies, 1,619 effects): distributed practice d = 0.85, practice testing d = 0.74, self-explanation d = 0.54. [OLDER] — [Donoghue and Hattie](https://www.frontiersin.org/journals/education/articles/10.3389/feduc.2021.581216/full) (2021)
- Classroom quizzing, 222 studies, 48,000+ students: g about 0.50. [OLDER] (snippet) — [Yang et al.](https://link.springer.com/10.1007/s10648-021-09595-9) (2021)
- Self-explanation prompts, 69 effect sizes/studies: g about 0.55. [OLDER] (snippet) — [Bisra et al.](https://link.springer.com/article/10.1007/s10648-018-9434-x) (2018)
- Productive failure (problem solving before instruction), 53 studies, 166 comparisons: g = 0.36 (CI 0.20-0.51), bias-adjusted 0.87 per the abstract summaries; weaker or reversed for young children and domain-general skills. [OLDER] (snippet) — [Sinha and Kapur](https://doi.org/10.3102/00346543211019105) (2021)
- Cognitive apprenticeship: modeling, coaching, scaffolding, fading. A framework, not an effect size. [OLDER] — [Collins, Brown, Holum](https://www.aft.org/node/18441) (1991)
- Deliberate practice explained under 1% of performance variance in professions (26% games, 4% education); definitions disputed. [OLDER] (snippet) — [Macnamara et al.](https://www.psychologicalscience.org/journals/psychological-science/0956797614535810/) (2014)
- Illusion of explanatory depth: people overrate causal understanding until asked to explain; reportedly weak for procedures. [OLDER] (snippet) — [Wikipedia summary of Rozenblit and Keil 2002](https://en.wikipedia.org/wiki/Illusion_of_explanatory_depth)
- Cognitive forcing (N = 199, AI-assisted decisions, not learning): reduced overreliance more than explanations did; the most effective designs were rated worst; high need-for-cognition users gained more. [OLDER] — [Buçinca et al.](https://arxiv.org/abs/2102.09692) (2021)
- Timing: 105 students, an agent deciding when GenAI is available improved post-test and metacognitive accuracy over unrestricted access. — [arXiv 2605.15850](https://arxiv.org/abs/2605.15850) (2026-05, abstract via paper index)

### Inferences: one interaction per principle
| Principle | Interaction |
|---|---|
| Retrieval practice | At the end, with the diff hidden: "What did this PR change and what could break?" then compare. |
| Generation | Reviewer writes a one-line intent summary of a hunk before the AI summary unlocks. |
| Self-explanation | On the riskiest hunk: "Why is this check needed? What if removed?" with feedback citing lines. |
| Prediction before feedback | Show signature and test input; reviewer predicts the output or failing case, then sees the trace. |
| Desirable difficulties | Default hint ladder (nudge, pointer, explanation); answer always one click away. |
| Worked examples with fading | First PRs in an unfamiliar area: fully narrated review; later only prompts; then nothing. |
| Cognitive apprenticeship | "Watch an expert pass" shows the order and questions used, then the reviewer does it while coached. |
| Spaced repetition | 3-7 days later, one transferable question (a concept, not PR trivia) on a new PR. |
| Deliberate practice | Track missed finding types (concurrency, auth, migrations) and target one. |
| Productive failure | Reviewer lists suspected problems before seeing AI findings. |
| Calibration | "How sure are you this is safe? 50/70/90" and later show the hit rate against reverts, fixes, comments. |
| Explanatory depth | Before approving a high-risk PR: "Explain the data path in two sentences." Skippable and recorded as skipped. |

### Gaps
- Expertise-reversal and prediction/pretesting meta-analyses were not retrieved; the fading design rests on cognitive apprenticeship and general theory.
- Effect sizes come mostly from students and factual or classroom material.

## Q6. Program comprehension: how people read code; experts vs novices

### Takeaway
Experts read strategically (hypothesis-driven, using beacons, tracing when unfamiliar); novices read linearly. File order in review tools measurably changes what gets found.

### Cited Findings
- 219,476 PRs from 138 Java projects: earlier files got more comments. Experiment with 106 people: for one of two defect types, odds of finding it were 64% lower when its file was last; no effect for the other. [OLDER] — [Fregnan et al.](https://arxiv.org/abs/2208.04259) (FSE 2022)
- Novices read more linearly; experts follow execution order and relevant parts more. Experts read top-down on familiar code and fall back to tracing/chunking on unfamiliar code. Studies are small, older and partly conflicting. (snippet) — [systematic review, arXiv 2212.07763](https://arxiv.org/pdf/2212.07763) (2022), [eye-tracking study](https://www.se.cs.uni-saarland.de/publications/docs/PSA20.pdf) (2020)
- Guiding novices to beacons rarely helped them comprehend. (snippet) — [ICER 2023](https://dl.acm.org/doi/fullHtml/10.1145/3568813.3600140) [OLDER]
- Understanding the change is the central task in review and tools support it poorly. [OLDER] — [Bacchelli and Bird](https://www.microsoft.com/en-us/research/?p=164195) (ICSE 2013)

### Inferences
- Order by risk and dependency (contract/types, core logic, callers, tests, mechanical last), never alphabetically; state why for each step; mark skippable files.
- For a novice, offer a trace of one concrete input rather than only highlighting "important lines".

### Gaps
- No study found comparing LLM-generated reading orders against defaults for comprehension. Explain-in-plain-English evidence was not retrieved.

## Q7. Code review as a way for juniors to learn; mentoring

### Takeaway
Knowledge transfer is a well-documented outcome of review, mostly from qualitative work; AI review may short-circuit it, which is argued more than measured.

### Cited Findings
- Microsoft: review finds fewer defects than expected and also delivers knowledge transfer, team awareness and alternative solutions. [OLDER] — [Bacchelli and Bird](https://www.microsoft.com/en-us/research/?p=164195) (2013)
- Google case study (12 interviews, 44 survey responses, 9 million changes) covers motivations and practice; the abstract says nothing about education. Claims that Google review began for education should be checked against the full paper (not read). [OLDER] — [Sadowski et al.](https://research.google/pubs/modern-code-review-a-case-study-at-google/) (2018)
- 24 interviews and 2,590 survey responses at one large software company: AI shifts human review toward design and intent; AI-authored PRs raise burden through weak author stewardship and larger volume and size; AI review use did not correlate with less difficulty keeping up; prioritising reviewer attention and pushing burden upstream helped. — [arXiv 2611.18939](https://arxiv.org/abs/2611.18939) (2026-11)
- Practitioner blogs argue that when the senior's correction goes into agent memory, the junior misses the lesson. Opinion only. (snippet) — [Octopus blog](https://octopus-review.ai/blog/code-review-was-mentorship-ai-broke-the-loop) (vendor)

### Inferences
- Keep human comments first-class: surface senior reviewers' comments as learning items and ask the junior to explain them.
- Let juniors review before seeing AI findings; for authors, ask them to explain their own agent-written change (stewardship).

### Gaps
- No controlled study of mentoring practices in review or of junior skill growth through review with AI.

## Q8. Friction, adoption and what makes learning features stick

### Takeaway
Friction helps learning but people route around it, and optional assistants get low or shallow use. Make the learning step short, targeted at risk, on by default, and honestly skippable.

### Cited Findings
- 885 students, programming AI TA with a button that disables guardrails: 50% used it on at least one of three problems, 14% on all three; low performers and near-deadline work used it more; reasons included stuck, time pressure, weak self-regulation, curiosity. — [Kapoor et al.](https://arxiv.org/abs/2504.11146) (2025-04)
- University of Maryland trial (2,379 students, 30 instructors, fall 2025): only about 15% used the course AI assistant, mostly asking for answers; offered students had lower grades and interacted less with course material and office hours. Reported size differs: 0.11 GPA points ([Hechinger](https://hechingerreport.org/proof-points-ai-tutor-results/), 2026-10) vs 0.37 SD in same-course comparisons (snippet, [working paper 26-1598](https://edworkingpapers.com/sites/default/files/ai26-1598.pdf), unreadable to me).
- Real-world educational chatbot chats (9,490 chats, nine datasets): students often bypass scaffolding to pursue their own goals. — [arXiv 2606.15766](https://arxiv.org/abs/2606.15766) (2026-06, abstract via paper index)
- 431 students: brief instruction raised learning-oriented prompting by 8 to 51 points, persisting six weeks, larger with more engaging instruction. — [arXiv 2602.16033](https://arxiv.org/abs/2602.16033) (2026-02, abstract via paper index)
- Defaults: meta-analysis of 58 studies, d = 0.68, very heterogeneous, not about learning tools. [OLDER] (snippet) — [Jachimowicz et al.](https://ideas.repec.org/a/cup/bpubpo/v3y2019i02p159-186_00.html) (2019)

### Inferences
- "Professional" tool users have deadlines, so expect bypass. Budget about one exercise per PR, scaled to risk, none on trivial PRs.
- Provide "just answer" without penalty; record it as assisted, privately.
- Offer a first-run choice of intensity with a light learning mode preselected.
- Never block merge with a quiz by default. A team-level gate could be an opt-in policy.

### Gaps
- No public data on how many users keep Study or Learning modes on, and no habit-formation evidence specific to developer tools.

## Q9. Early-career job market and the skills juniors must build

### Takeaway
Young workers in AI-exposed jobs are falling behind, mainly through less hiring; experts stress comprehension, verification, debugging and judgment.

### Cited Findings
- "Canaries in the Coal Mine" (Brynjolfsson, Chandar, Chen; revised 2026-08-12; ADP payroll to June 2026): ages 22-25 in AI-exposed occupations are 19% below where they would be had they matched less-exposed peers; experienced workers show no comparable gap; mainly reduced hiring; no economy-wide displacement; descriptive, not causal. — [Stanford Digital Economy Lab](https://digitaleconomy.stanford.edu/publication/canaries-in-the-coal-mine-six-facts-about-the-recent-employment-effects-of-artificial-intelligence/) (2026-08)
- The often-quoted "nearly 20%" drop for software developers aged 22-25 is from 2025 versions and measured from the late-2022 peak; no 2026 developer-only figure found. (snippet) — [2025 version](https://digitaleconomy.stanford.edu/app/uploads/2025/12/CanariesintheCoalMine_Nov25.pdf)
- The gap attenuates when controlling for education and some trends predate generative AI. — [Stanford DEL](https://digitaleconomy.stanford.edu/publication/canaries-in-the-coal-mine-six-facts-about-the-recent-employment-effects-of-artificial-intelligence/)
- Addy Osmani on "comprehension debt": keep a system-level mental model, review diffs for implicit decisions, judge whether refactors change behaviour, keep debugging and code-reading skill, define intent before generation. Expert opinion. — [addyosmani.com](https://addyosmani.com/blog/comprehension-debt/) (2026-03)

### Inferences
- Skill areas to track in the learner record: intent vs implementation, system impact, hidden decisions, failure modes and debugging, test adequacy.
- A per-PR record of "explained / traced / skipped / relied on AI" makes comprehension debt visible; keep it local and owned by the engineer so it is not a surveillance metric.
- Human-owned decisions: approve or block, risk acceptance, architecture and product trade-offs.

### Gaps
- No rigorous evidence on which junior skills predict outcomes in 2026; skills lists are opinion.
