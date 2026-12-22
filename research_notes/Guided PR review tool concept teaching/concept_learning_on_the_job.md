# Learning system design and engineering practice on the job, through real changes and code review (state as of December 2026)

## 1. What must early-career engineers learn to supervise coding agents, and how?

### Takeaway
Practitioners converge on system-level judgment (design trade-offs, failure modes, verification, operations, intent) and on doing deliberate "reps" (hypothesize, predict, explain) that agents otherwise remove. This is opinion; the one controlled test found (Shen and Tamkin) supports "engage with concepts" over "delegate", but only immediately after a single task.

### Cited Findings
- RCT, 52 mostly junior software engineers learning an unfamiliar Python async library: AI-assisted group scored 50% on a follow-up quiz against 67% for hand-coding (Cohen's d 0.738, p=0.01); about 2 minutes faster, not significant; largest gap on debugging. Participants who asked conceptual questions or asked for explanations scored 65% or more, delegators under 40% (small, self-selected clusters, not causal). Immediate quiz only; chat sidebar, not an agent. arXiv v1 2026-01-28, revised 2026-11-23 to fix numerical issues. [Source](https://arxiv.org/abs/2601.20245), [Source](https://www.anthropic.com/research/AI-assistance-coding-skills) (2026-01-29)
- Opinion, Russinovich and Hanselman (Microsoft), CACM, posted 2026-03-05 (April 2026 issue): early-career engineers need direct exposure to debugging, design trade-offs and build systems; propose preceptorships (3:1 to 5:1, a year or more) and an assistant mode that coaches Socratically before generating code and quizzes on key concepts and decisions. [Source](https://cacm.acm.org/opinion/redefining-the-software-engineering-profession-for-ai/)
- Opinion, Addy Osmani, 2026-08-31: build reps deliberately (form a hypothesis before prompting, ask why, read diffs, predict what fails); practice deciding, specifying, steering, verifying; a finished task is not necessarily learning. [Source](https://addyosmani.com/blog/agentic-skill-decay/)
- Opinion, Kent Beck, 2025-12-12: manage juniors for learning, not production; after a task ask what else was possible, the trade-offs, missing tests, the performance envelope. [Source](https://newsletter.kentbeck.com/p/the-bet-on-juniors-just-got-better)
- Opinion, Craig Soules, ACM Queue, 2026-08-05: work moves to behavioral specification, challenge and oversight, and the work that used to build that judgment is being removed. [Source](https://queue.acm.org/doi/10.1145/3834784)
- Experience report, Ed Solovey (Boston University, Digits internship), ACM Queue: new graduates given senior-level agent tooling produced output that outran understanding; the fix was a phased on-ramp. Page date not captured. [Source](https://queue.acm.org/doi/fullHtml/10.1145/3831359)
- Opinion, search excerpt only: Shahzad Bhatti, 2026-06-16, lists specs, design sense, a two-pass review (correctness and security, then design), and latency, consistency, partial failure, blast radius, idempotency. [Source](https://weblog.plexobject.com/archives/7756)
- Opinion, search excerpts only: Charity Majors, 2026-03-18 and 2026-06-15, operations and observability are where understanding is built. [Source](https://www.honeycomb.io/blog/production-is-where-the-rigor-goes), [Source](https://charity.wtf/p/ai-demands-more-engineering-discipline)

### Inferences
- Tool interaction: before the card opens, ask for a prediction ("what happens if this handler runs twice?"), then show the card against that answer. Do not offer a "just explain it" path as the default.
- The tool's review depth and hunk order already mimic the "preceptor points at what matters" role; the concept card is the externalized teachable moment. It does not replace a person.

### Gaps
- No expert-consensus or experimental study of which of these practices actually produces supervision skill.
- Effects of agentic (not chat) tools on skill formation were not found measured.

## 2. Does code review transfer knowledge and teach?

### Takeaway
Developers report that review spreads knowledge, and explanatory feedback is reported to help; measured skill gain is essentially absent, and one large proxy study found none. AI-era survey data from Microsoft suggests review is now seen as less valuable for learning.

### Cited Findings
- Older (2013). Bacchelli and Bird, Microsoft, observations, interviews, surveys, comment classification: knowledge transfer is a reported benefit and understanding the change is the central challenge. [Source](https://zenodo.org/records/1401198/files/paper.pdf) Search excerpts of the body: only 12 of 570 classified comments were specifically about knowledge transfer, and the authors note no hard evidence of how often it happens.
- Older (2018), search excerpt only. Sadowski et al., Google, 12 interviews, 44 survey answers, 9M changes: first-year developers get over twice as many comments per change; the educational payoff is the authors' hypothesis, confounded by unfamiliarity. [Source](https://dl.acm.org/doi/10.1145/3183519.3183525)
- FSE 2024 (abstract and introduction read). Google, 14 interviews and 324 survey responses: 12 patterns and 15 anti-patterns; explanatory rationale, sample solutions backed by standards and a constructive tone are reported to help learning; shallow critique hinders. Self-report. [Source](https://dl.acm.org/doi/10.1145/3660764)
- Older (2020), abstract. Caulo et al., 32,062 reviewed PRs, 728 developers: no positive effect of being reviewed on later contribution quality was captured; proxies were acceptance and sentiment, and the authors point to design limits. [Source](https://doi.org/10.1145/3387904.3389270)
- Search excerpts only: studies of information spread through review measure exposure or an upper bound, not learning. [Source](https://link.springer.com/article/10.1007/s10664-024-10442-y) (2024-10), [Source](https://www.diva-portal.org/smash/get/diva2:1993897/FULLTEXT01.pdf)
- Newman, Bird, Butler, Murphy-Hill (Microsoft), 2026-11-13, 24 interviews and 2,590 survey responses: 71% against 14% agree review shifted to higher-level concerns; 50% against 28% agree it is now less valuable for learning new coding approaches; 49% against 26% more often see authors unable to explain a change. Self-report, one company. Search excerpt: 62% against 19% see less mentorship. The paper's text and table disagree on one item (design discussed in advance), so it is not cited. [Source](https://arxiv.org/html/2611.18939)
- Same paper: 79% of respondents who use AI in review use it to understand the PR. [Source](https://arxiv.org/html/2611.18939)
- 2026-07 preprint: a causal theory built from 3,100 coded blog and Reddit documents holds that AI does not fix the sign of its effect on review; team expertise and process do. It is practitioner discourse, not measurement. [Source](https://arxiv.org/abs/2607.07980)

### Inferences
- The tool should not claim "review teaches". It can claim it creates an occasion for explanation and later application, and should measure that itself.
- With no human reviewer explaining anything, the card must carry what the FSE 2024 study found useful: why, a concrete alternative, and a standard or reference link.

### Gaps
- No controlled study found showing reviewing code (as opposed to being reviewed) improves design or architecture skill.

## 3. Which learning principles hold for concepts and transfer?

### Takeaway
Comparing cases, expertise-adapted assistance, and retrieval with elaboration have the best evidence; almost none was tested on software engineers learning architecture. Effects shrink with delay or depend on moderators.

### Cited Findings
- Comparison of cases. Older (2013) meta-analysis, 57 experiments, 336 tests, d=0.50 [0.44, 0.56]; better when learners look for similarities and get the principle after comparing. Mostly students. [Source](https://lrdc.pitt.edu/sites/default/files/assets/Nokes/alfieri_et_al.%2C_2013.pdf)
- Older (2004), 124 full-time management consultants: comparing two cases, against reading them separately, gave 59% against 33% use of the principle in a later negotiation task (p<.05). Adult professionals, not programmers. [Source](https://groups.psych.northwestern.edu/gentner/papers/GentnerLoewensteinThompson04.pdf)
- Expertise reversal, 2025 meta-analysis (abstract), 60 studies, 5,924 participants: low prior knowledge gains from high assistance (d=0.505); high prior knowledge does better with low assistance (d=-0.428). Not programmer-specific. [Source](https://doi.org/10.1016/j.learninstruc.2025.102142)
- Self-explanation. Older (2017) review (abstract), mathematics: small to moderate immediate gains, limited evidence for delayed retention or classrooms, better with scaffolding. [Source](https://link.springer.com/article/10.1007/s11858-017-0834-z) Search excerpts: 2018 meta g=0.55 [Source](https://link.springer.com/article/10.1007/s10648-018-9434-x); 2023 math worked-example meta g=0.48, with self-explanation prompts moderating negatively, which conflicts [Source](https://link.springer.com/article/10.1007/s10648-023-09745-1).
- Fading worked examples. Older, search excerpts, students: fading plus principle prompts aided near and far transfer (2003) [Source](https://asu.elsevierpure.com/en/publications/transitioning-from-studying-examples-to-solving-problems-effects-/); fading alone helped near but not far transfer (2000) [Source](https://create.alt.ed.nyu.edu/courses/2175/reading/renkl%20et%20al%202000.pdf).
- Productive failure / problem solving first (2021, abstract and intro), 53 studies, 166 comparisons: g=0.36 [0.20, 0.51], 0.37 to 0.58 with high fidelity; instruction-first was favored for young learners and domain-general skills. Students. [Source](https://journals.sagepub.com/doi/full/10.3102/00346543211019105)
- Retrieval and transfer. Older (2018, accepted manuscript abstract), 122 experiments, about 10,400 participants: d=0.40 [0.31, 0.50]; weak for transfer to worked-example problems; depends strongly on elaborated retrieval, response congruency and initial success; publication-bias corrections often leave no transfer without them. [Source](https://sc-pan.github.io/pdf/PR_2018W.pdf)
- Elaborative interrogation d=0.56 and distributed practice 0.85, mostly surface outcomes (2021, search excerpt). [Source](https://www.frontiersin.org/journals/education/articles/10.3389/feduc.2021.581216/pdf)
- Concept maps g=0.58 (142 effect sizes); constructing 0.72 against studying 0.43 (search excerpt). [Source](https://link.springer.com/article/10.1007/s10648-017-9403-9)
- Interleaving g=0.42 overall, not significant for expository texts (2019, search excerpt). [Source](https://doi.org/10.1037/bul0000209)
- Spacing at work: 10,514 employees, factual training, best gap grows with the retention interval (2019, search excerpt). [Source](https://doi.org/10.3758/s13428-018-1184-7)

### Inferences
One interaction per principle:
- Comparison: when a concept recurs, show the earlier hunk beside the new one, ask "what do these share?", then state the principle.
- Expertise reversal: full card on first encounter; question only, card collapsed, after a demonstrated application; user can always collapse.
- Self-explanation: a structured prompt tied to the hunk ("what breaks if this is retried?"), not "explain this".
- Fading: first card shows the concept mapped onto the code; second asks the user to find the line that implements it; third asks for the missing safeguard.
- Productive failure: take a guess first, then build the card's correction on that guess.
- Retrieval: ask for application in a new change, with explanatory feedback, not recall of the definition.
- Spacing: rely on natural recurrence plus a weekly review; do not promise an optimal schedule.
- Interleaving: mix concepts in the weekly review; low priority.
- Concept map: if any, let the user draw links between logged concepts; low priority.

### Gaps
- None of these principles was found tested on professional software engineers learning system design or architecture.
- Elaborative interrogation and concept maps lack good transfer evidence for this setting.

## 4. Point of need, microlearning, and why nudges get ignored

### Takeaway
Developer evidence says timing matters: suggestions at workflow boundaries are engaged far more than mid-task. Whether flow-of-work explanations build lasting skill is not established.

### Cited Findings
- IUI 2026 (abstract), 15 professional developers, 5 days, 229 proactive code-quality suggestions: 52% engagement post-commit; 62% dismissal mid-task. Engagement, not learning; small sample. [Source](https://dl.acm.org/doi/full/10.1145/3742413.3789148)
- CHI 2025 (search excerpt): 53.3% of 398 proactive interventions engaged; task boundaries best; frequent affirmations ignored. [Source](https://dl.acm.org/doi/full/10.1145/3706598.3713357)
- Older, search excerpts: IDE recommendation studies report forgetting, low trust and poor early suggestions as reasons for ignoring. [Source](https://doi.org/10.1109/access.2020.2967840) (2020), [Source](https://doi.org/10.14288/1.0339868) (2017)
- Microlearning review, 40 studies, reports positive but heterogeneous results, mostly in education (search excerpt). [Source](https://www.cell.com/heliyon/fulltext/S2405-8440(24)17444-0)
- 2025 workplace e-learning transfer review: 23 of 31 documents relied on self-report, 7 had objective measures (search excerpt). [Source](https://doi.org/10.1016/j.ssaho.2025.101407)

### Inferences
- Show the card at a review stop (a boundary the user chose), at most about one per PR, with a quiet skip. Make the first cards accurate and specific to the code, since a poor start teaches dismissal.
- Log skips; do not nag.

### Gaps
- No study found separating "helped finish the current review" from "learned for next time" for point-of-need cards in software work.

## 5. How architecture and design knowledge is acquired in practice; junior growth with AI

### Takeaway
Engineers learn architecture by doing tasks, asking colleagues, reading code and history, and studying incidents, with rationale the hardest part to get. 2026 interview studies describe juniors caught between over-reliance and avoidance.

### Cited Findings
All items in this section are search excerpts, not opened.
- Older (2010), 18 newcomers: architecture learned by exploration, questions and experiments more than upfront overviews. [Source](https://cs.mcgill.ca/~martin/papers/icse2010.pdf)
- EMSE 2026, 17 professionals: people explaining and receiving architecture explanations want decision rationale, system context and fit to prior knowledge. [Source](https://dl.acm.org/doi/10.1007/s10664-025-10782-3)
- Survey of 257 developers in Brazil: tasks, colleagues and reading code or architecture artifacts most used; less experienced rely more on guided support and AI. Date unknown. [Source](https://sol.sbc.org.br/index.php/sbes/article/download/47194/46950/)
- Older (2019), 12 engineers: post-incident artifacts update mental models. [Source](https://queue.acm.org/doi/10.1145/3380774.3380780) ICSE 2026 interviews (10 plus 5) find learning from failures informal and ad hoc. [Source](https://one-ro.literatumonline.com/doi/10.1145/3744916.3773149)
- CHI 2026, 10 juniors and 10 seniors with agentic AI: juniors struggle between over-reliance and avoidance; seniors apply habits formed before AI. [Source](https://dl.acm.org/doi/10.1145/3772318.3791642)
- 2026-07 interviews, 13 juniors: they use AI for what they can verify, report shallower learning, and now ask seniors about conventions, business rules and architecture. [Source](https://arxiv.org/html/2607.24606v1)

### Inferences
- A card teaches the general pattern; it cannot supply why this system chose it. Link to the repo's ADR, commit history or incident note when present, and say "rationale not recorded" when not.

### Gaps
- No evidence found on ADRs or design review as measured learning tools.

## 6. Risks of AI-written explanations

### Takeaway
LLM explanations are often incomplete or wrong on system-specific design and rationale, and fluent delivery can inflate felt understanding. Curated sourced cards as the default are the safer design.

### Cited Findings
- ICSA 2025 (abstract), 14 engineers judged GPT answers about HDFS architecture: moderate recall and lower precision, weakest on quality-attribute solutions and design rationale. One system, older models. [Source](https://doi.org/10.1109/icsa65012.2025.00012) Search excerpt: a follow-up with seven models also found low precision. [Source](https://doi.org/10.1007/978-3-032-02138-0_7)
- TOSEM 2026 (search excerpt): generated design rationale had precision about 0.27 against expert lists, yet most extra arguments were judged helpful and 1.6 to 3.2% potentially misleading, so "low precision" is not all error. [Source](https://dl.acm.org/doi/full/10.1145/3785010)
- 2025-10 preprint (abstract), 102 university students: the same explanation delivered by chatbot, against plain text, produced more overestimated understanding and less accurate self-explanations. General topics, not code. [Source](https://doi.org/10.31234/osf.io/8psgf_v1)
- Older model (2023, search excerpt), 30 explanations of buggy CS1 code from GPT-3.5: half contained an incorrect statement. [Source](https://doi.org/10.1145/3627217.3627233)
- Multiple-choice architecture knowledge is high for frontier models (about 91 to 99%), which does not measure system-specific rationale (search excerpts). [Source](https://arxiv.org/abs/2606.29520), [Source](https://arxiv.org/html/2604.05755)
- Search excerpt, n=160: incorrect explanations spread misinformation. [Source](https://arxiv.org/pdf/2409.12809) (2024)

### Inferences
- Model text should only point from a curated card to named lines, be labeled as model-written, be checkable by clicking through, and never assert intent. Allow "this does not apply".
- A chat-like presentation of the card is not needed and may inflate confidence; show a static card and ask the user to produce the explanation.

### Gaps
- No accuracy measurement found for LLM explanations of design concepts applied to a specific diff with 2026 frontier models.
- No overload study specific to concept cards.

## 7. What to learn first; recurring concepts in ladders

### Takeaway
No ranked consensus was found. Published ladders repeat design trade-offs, system health, safe production change, incident response and operational impact, mostly as behaviors rather than concept lists.

### Cited Findings
- GitLab Infrastructure Intermediate (updated 2026-12-04): on-call, runbooks, safe production change, availability and performance impact, design options, incident and change reviews, defining outcome and constraints before delegating to agents. [Source](https://handbook.gitlab.com/handbook/engineering/careers/matrix/infrastructure/intermediate/)
- Redgate Mid-Level Software Engineer (undated): design trade-offs, system health, reducing complexity, considering the wider system. [Source](https://progression.red-gate.com/docs/engineering/software-engineer-mid.html)
- Dropbox IC3 Reliability Engineer (undated, older framework). The page excerpt read shows general ownership behaviors; a search excerpt mentions failure domains and distributed-system failure modes. [Source](https://dropbox.github.io/dbx-career-framework/ic3_reliability_engineer.html)
- Search excerpts: Etsy competencies [Source](https://etsy.github.io/Etsy-Engineering-Career-Ladder/competencies.html), Envoy engineering bands [Source](https://github.com/envoy/Engineering/blob/master/engineering_bands.md), Pyn vendor template for Engineer II (data model, caching, metrics, logs, traces, staged rollout) [Source](https://www.pynhq.com/guide/career-ladders/engineering/).

### Inferences
- A defensible first card set, ordered by what the risk rules actually hit: interface contracts and backward compatibility; data modeling and expand-and-contract migrations; idempotency, retries and partial failure; safe rollout and flags; observability; least privilege; caching and invalidation; concurrency. This order is a judgment, not evidence. Frequency in the user's own PRs is a better ordering than any ladder.

### Gaps
- No study ranks concepts by learning value or prerequisite order for junior to mid-level engineers.
- Licenses of ladder pages were not checked.
