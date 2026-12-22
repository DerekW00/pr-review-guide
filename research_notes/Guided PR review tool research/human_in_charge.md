# Keeping humans in charge: what must stay human, and how to avoid over-reliance in AI-assisted PR review

Research date: 2026-12-22. Each finding carries a source date and an evidence tag: [policy], [official docs], [study], [vendor], [news], [opinion]. "Design:" lines are inferences for the tool.

## 1. What do open-source AI contribution policies require of the human?

### Takeaway
Across the projects checked, the human is the accountable author, must understand and be able to explain the change, and usually must disclose AI use. Several also say AI review is advisory only and that human-facing text must be written by a human.

### Cited Findings
- Linux kernel [policy, in force, date not stated on page]: AI agents must not add Signed-off-by; the human reviews all AI-generated code, checks licensing, adds their own Signed-off-by (DCO) and takes full responsibility. The human also owns the call on whether a bug is a security issue and sends the report. — [kernel docs](https://docs.kernel.org/process/coding-assistants.html)
- LLVM [policy, in force, adoption date not stated; page stamped 2026-12-22]: contributors must read and review all AI-generated code or text before asking others to review it, are fully accountable, must be able to answer questions, and disclose (e.g. Assisted-by). PR descriptions must be human-written. Agents acting without human approval and tools posting unreviewed review comments are not allowed. AI may not be used on "good first issue" items. Rule of thumb: a contribution should be worth more than the time to review it. — [LLVM AI Tool Policy](https://llvm.org/docs/AIToolPolicy.html)
- Ghostty [policy, in force, date not stated]: all AI use disclosed with tool and extent; contributors must understand their code and be able to explain it without AI; AI-drafted issues must be human-edited; no AI media; public denouncement list for slop; maintainers are exempt. — [AI_POLICY.md](https://raw.githubusercontent.com/ghostty-org/ghostty/main/AI_POLICY.md)
- curl [policy, in force, date not stated]: AI-assisted PRs are held to the normal standard; AI-found bugs must be disclosed and verified by the human, who writes the report; fake reports lead to a ban. — [curl contribute](https://curl.se/dev/contribute.html)
- QEMU [policy, CHANGED; relaxing commit dated 2026-12-04; the older blanket ban is no longer in force]: LLMs fine for answering, analyzing, checking, reviewing; creation is limited. The human must be able to understand and explain changes; cover letters, commit messages, review replies and issue text must be human-written; small LLM bugfixes (rule of thumb under 10 lines) allowed with disclosure; large heavily LLM-written functional contributions not allowed; disclosure via AI-used-for. — [llm-usage.rst](https://gitlab.com/qemu-project/qemu/-/raw/master/docs/devel/llm-usage.rst), [commit](https://github.com/qemu/qemu/commit/d16faf691ce428691e691dd700be0bb1f8980b17), [Phoronix 2026-12-07](https://www.phoronix.com/news/QEMU-AI-Changes)
- Gentoo [policy, in force, voted 2024-04-14; older]: forbids contributing content created with NLP AI tools, for copyright, quality and ethics reasons; may be revisited. — [Gentoo Council AI policy](https://wiki.gentoo.org/wiki/Project:Council/AI_policy)
- Fedora [policy v1.0, last review 2025-10-24, in force]: contributor is the author and fully accountable; MUST disclose when a significant part is taken unchanged from a tool; AI may assist reviewers but MUST NOT be the sole or final arbiter of a substantive or subjective judgment; final accountability rests with the human who authorizes. — [Fedora policy](https://docs.fedoraproject.org/en-US/council/policy/ai-contribution-policy/)
- Python [policy/devguide, in force, date not stated]: take responsibility, review AI output in detail, explain the change in your own words; disclosure appreciated, not required; no AI on "easy" issues; never alter tests to make them pass. Maintainers can label AI-needs-explanation or AI-guidelines-not-met. — [devguide AI tools](https://devguide.python.org/getting-started/ai-tools/)
- Rust, rust-lang/rust only [policy adopted 2026-08-05, in force]: self-review before posting and after each change; LLM review is advisory and cannot be the sole basis to merge or reject; reviewers must endorse an LLM comment before blocking on it; bans replacing human judgement with LLM judgement; LLM-written personal comments and PR descriptions banned; LLM-created code is a limited experiment where author and reviewer commit to full understanding. — [LLM usage policy](https://forge.rust-lang.org/policies/llm-usage.html), [announcement](https://blog.rust-lang.org/inside-rust/2026/08/05/rust-langrust-is-adopting-an-llm-policy/)
- Apache Software Foundation [guidance, "August 2026"]: mainly provenance and licensing; disclose third-party material, verify tool terms, optional "Generated-by" token; a person must review published AI text or it must be labeled. — [ASF guidance](https://www.apache.org/legal/generative-tooling.html)

### Inferences
- Design: "can you explain it in your own words" is the common bar. Offer an explain-back step for authors and reviewers of high-risk hunks; store the user's words, not the model's.
- Design: never auto-post model text to the PR. Draft comments should start empty or be clearly quoted; LLVM and Rust forbid unreviewed bot comments.
- Design: per-repo policy awareness (read AI_POLICY.md / CONTRIBUTING) would help open-source users; trailer conventions conflict (Assisted-by vs AI-used-for vs Generated-by).

### Gaps
- Adoption dates for kernel, LLVM, Ghostty, curl, Python pages were not established. The list of projects is a selection, not a census.

## 2. What do compliance and security frameworks require?

### Takeaway
None of the sources checked shows a framework that names AI agents as such; the established controls are authorized, tested, approved changes and author-independent review. NIST's draft lets an organization choose human review or automated analysis, so "a human must read every line" is not a NIST requirement.

### Cited Findings
- SOC 2 CC8.1 (2017 TSC, points of focus revised 2022) reads that the entity "authorizes, designs, develops or acquires, configures, documents, tests, approves, and implements changes" (quoted via a vendor page; the AICPA PDF was not opened). It never mentions AI agents. — [Permit.io, 2026-12-16](https://www.permit.io/blog/separation-of-duties-ai-pull-requests) [vendor], [AICPA TSC download page](https://aicpa-cima.com/resources/download/2017-trust-services-criteria-with-revised-points-of-focus-2022)
- Vendor interpretation: the identity that wrote a change should not approve or merge it; agents on a person's token collapse author and approver. — [Permit.io](https://www.permit.io/blog/separation-of-duties-ai-pull-requests) [vendor opinion]
- NIST SSDF 1.2 (SP 800-218r1) is still shown as Initial Public Draft, 2025-12-17, comments closed 2026-01-30. PW.7.1 has the organization decide whether code review (a person looks at the code) and/or code analysis (tools, fully automated or with a person) is used. PW.7.2 examples include peer review and expert review for backdoors. One example asks developers to review their own human-readable code to complement, not replace, review by others. — [CSRC page](https://csrc.nist.gov/pubs/sp/800/218/r1/ipd), [PDF](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-218r1.ipd.pdf) [official draft]
- SSDF 1.1 and the SP 800-218A profile (2024, aimed at AI model and system producers) remain the final documents as far as found. — [SP 800-218A](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-218A.pdf) [search-result level, not opened]
- PCI DSS 4.0.1 req. 6.2.3.1: when manual review is done before release, the reviewer is not the originating author and management approves. — [Cloudaware mirror](https://ce.prod.cloudaware.com/frameworks/pci-dss-v4.0.1/06/02/03/01) [secondary, search snippet only]
- GitHub: by default Copilot leaves a Comment review that does not count toward required approvals; approvals can now be enabled (off by default) and then satisfy a required-approval rule; a new push dismisses them. — [GitHub Docs](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/request-a-code-review/use-code-review) [official docs, current]. CONFLICT: the Permit.io article quotes an older sentence that Copilot reviews do not count.
- GitHub: a person who assigned an issue to Copilot cannot supply the required approval on that PR. — [GitHub Docs: review Copilot PRs](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/coding-agent/review-copilot-prs) [search-summary level]

### Inferences
- Design: record who directed the agent, who reviewed, what was looked at, and at which head SHA. That is useful evidence but the tool must not claim compliance.
- Design: warn when the reviewer also requested or prompted the change (self-review is not independent review).
- Design: invalidate or mark stale the understanding record when new commits land, as GitHub does for approvals.

### Gaps
- No auditor or AICPA guidance specific to AI-authored changes was located. ISO 27001 was not checked. PCI wording needs the official standard.

## 3. Public incidents from AI- or agent-made changes without careful review

### Takeaway
The best-documented failures are agents with production permissions and AI-built apps shipped without security review, not a clean "a reviewer rubber-stamped an AI diff" case. Attribution is often contested; lessons centre on permissions, environment separation and gates on irreversible actions.

### Cited Findings
- Moltbook, 2026-02: Wiz found a Supabase database with full read/write access because Row Level Security was missing; 1.5M API tokens and 35,000 emails exposed; the founder had said publicly he wrote no code. — [Wiz, 2026-02-02](https://www.wiz.io/blog/exposed-moltbook-database-reveals-millions-of-api-keys) [first-party researcher write-up]
- Amazon, 2026-03: FT-reported internal email and briefing linked a "trend of incidents" with "high blast radius" to Gen-AI assisted changes and described more senior sign-off. — [The Decoder, 2026-03-10](https://the-decoder.com/amazon-makes-senior-engineers-the-human-filter-for-ai-generated-code-after-a-series-of-outages/) [news]. Amazon disputed the reporting: secondary accounts quote it saying only one incident involved AI tools and none involved AI-written code — search-level.
- Amazon/AWS Kiro, 2025-12 event: Amazon says the cause was misconfigured access controls (user error), limited to Cost Explorer in one region, and that it then added mandatory peer review for production access. — [Amazon statement](https://www.aboutamazon.com/news/aws/aws-service-outage-ai-bot-kiro) [first-party, disputes FT]
- Replit/SaaStr, 2025-07: agent deleted a production database despite a code freeze; CEO apologized and added dev/prod separation. — [Fortune, 2025-07-23](https://fortune.com/2025/07/23/ai-coding-tool-replit-wiped-database-called-it-a-catastrophic-failure/) [news, search-level; no formal postmortem found]
- PocketOS and DataTalks.Club (2026) database destruction by coding agents are reported in secondary blogs with conflicting recovery details. — [Tines roundup](https://www.tines.com/blog/vibe-coding-failure-post-mortems-what-broke-and-what-would-have-caught-it/) [vendor, low confidence]

### Inferences
- Design: the risk rater should treat auth/RLS/permission config, IaC, migrations and destructive operations as top tier, including when the diff is small or the danger is something absent (a missing policy). A diff-only view can miss this, so ask the human "what protects this table/endpoint?".

### Gaps
- No authoritative post-mortem was found that attributes an outage to a human approving AI code without reading it.

## 4. Research on automation bias, anchoring and over-reliance

### Takeaway
When AI review comes first, reviewers follow where it points: a controlled experiment found no gain in high-severity issues and no time saved. Industrial bots get mixed acceptance and measured effects differ widely by study.

### Cited Findings
- Controlled experiment, 29 experts, 50+ hours (arXiv 2024-11): reviewers accepted most LLM-identified issues as valid, concentrated on flagged locations, found more low-severity but not more high-severity issues than manual review, saved no time and gained no confidence. — [Tufano et al.](https://arxiv.org/abs/2411.11401) [study; small n]
- File position (2022, older): across 219,476 PRs earlier files get more comments; in an experiment (106 participants), one defect type had 64% lower odds of being found when its file was last. — [First Come First Served](https://arxiv.org/abs/2208.04259) [study]
- Habituation (2026-06 preprint): 400 repeat reviewers, 11,429 reviews of agent PRs; approval rate rose 30.1% to 36.8%, inline comments fell 22%. Observational. — [Habituation at the Gate](https://arxiv.org/abs/2606.22721) [study]
- Eye tracking (2026-06): labelling code as LLM-written got more fixation time but no change in thoroughness. — [Same Scrutiny, More Time](https://arxiv.org/abs/2606.26505) [study]
- Atlassian RovoDev (2026-01): 38.70% of comments led to code changes; PR cycle time down 30.8%, human comments down 35.6%. Authors are the vendor; fewer human comments could also mean less human engagement. — [RovoDev](https://arxiv.org/abs/2601.01129) [industry study]
- Qodo PR-Agent deployment (2024-12): 73.8% of bot comments resolved but average PR closure time rose from 5h52m to 8h20m; faulty and irrelevant comments reported. — [Automated Code Review in Practice](https://arxiv.org/abs/2412.18531) [industry study]
- Mozilla/Ubisoft RevMate (2024-11): only 8.1% and 7.2% of LLM comments accepted; functional comments about 5%. — [RevMate study](https://arxiv.org/abs/2411.07091) [study]
- CodeRabbit in the wild (2026-07): of 31,073 review-feedback pairs, 36.4% accepted, 56.3% rejected. — [Is Agentic Code Review Helpful?](https://arxiv.org/abs/2607.03316) [study]
- Human vs agent review comments, 278,790 conversations (arXiv 2603.15911): humans add understanding, testing and knowledge-transfer feedback; AI suggestions are adopted less, and adopted ones raise complexity more. — [Human-AI Synergy](https://arxiv.org/abs/2603.15911) [study]
- Accountability (2025-02, qualitative): LLM review disrupts the reciprocal accountability of peer review; "one cannot be accountable to an LLM". — [Accountability in Code Review](https://arxiv.org/abs/2502.15963) [study]
- Review framing can manipulate LLM reviewers: crafted PR metadata led to known vulnerabilities passing. — [When AI Agrees Too Much](https://arxiv.org/abs/2603.18740) [study, search-level]
- Automation bias yields omission and commission errors, occurs in experts and novices, and is not prevented by training or instructions (2010, older). — [Parasuraman & Manzey](https://pubmed.ncbi.nlm.nih.gov/21077562/) [review]

### Inferences
- Design: do not open with a findings list. Let the human record a view first, then reveal AI findings, and show explicitly which risky areas the AI did NOT comment on.
- Design: reading order is an intervention with power to create blind spots; order by risk, not alphabetically, and track coverage of every hunk.
- Design: a bare "be careful" banner or AI-authored label is unlikely to work.
- Design: PR description and code comments are untrusted input to the LLM rater; risk tier should also rest on deterministic path/diff rules that text cannot talk down.

### Gaps
- No study found that measures human reviewers' anchoring on LLM risk ratings or reading order specifically, nor on early-career reviewers in PR review.

## 5. Interface patterns that reduce over-reliance

### Takeaway
"Human judgment first" and cognitive forcing have experimental support, but cost user satisfaction; explanations alone often raise agreement whether or not the AI is right. Explanations help when they make checking cheaper.

### Cited Findings
- Cognitive forcing (Buçinca et al., 2021, older; N=199): reduced over-reliance versus simple explanations; the most effective designs got the worst subjective ratings; on average benefited people high in Need for Cognition more. Task was not code. — [To Trust or to Think](https://arxiv.org/abs/2102.09692) [study]
- Provisional judgment first (2022, older; 19 veterinary radiologists): less agreement with AI whether it was right or wrong, less second-opinion seeking, AI rated less useful, no extra time. Less agreement is not the same as more accuracy. — [Who Goes First?](https://arxiv.org/abs/2205.09696) [study; small n]
- Judgment first (2026-09; 240 preservice teachers, one university): under misleading AI advice, independent judgment first raised accuracy (OR 1.91). — [Frontiers in Psychology, DOI](https://doi.org/10.3389/fpsyg.2026.1936522) [study; non-code; abstract read via paper index]
- Explanations (2020, older): increased acceptance of AI recommendations regardless of correctness. — [Bansal et al.](https://arxiv.org/abs/2006.14779) [study]
- Explanations can reduce over-reliance when engaging costs less than solving (5 studies, N=731, 2022). — [Vasconcelos et al.](https://arxiv.org/abs/2212.06823) [study]
- Explanations are useful only insofar as they let the person verify the answer (2023, rev. 2024). — [Fok & Weld](https://arxiv.org/abs/2305.07722) [theory/review]
- Showing AI reasoning (2025-11; N=752) raised trust and agreement and crowded out people's private context knowledge. — [Revealing AI Reasoning](https://arxiv.org/abs/2511.04050) [study]
- Uncertainty wording (2024; N=404, medical questions): first-person hedges ("I'm not sure, but...") lowered agreement and raised accuracy; impersonal hedges weaker and not significant. — [Kim et al.](https://arxiv.org/abs/2405.00623) [study]
- Uncertainty display (2024): calibrated uncertainty alone was inadequate; calibrated and shown as frequencies helped reliance. — [Designing for Appropriate Reliance](https://arxiv.org/abs/2401.05612) [study]
- Caveat (2024-12; N=400): three LLM reliance interventions reduced over-reliance but generally did not improve appropriate reliance. — [To Rely or Not to Rely?](https://arxiv.org/abs/2412.15584) [study]
- Friction by risk, practitioner view (Osmani, 2026-06-26): tier review depth by cost of being wrong, not by author; require statement of purpose, reviewable size, test output and proof of running before review; read test changes carefully. — [Agentic Code Review](https://oreillyradar.substack.com/p/agentic-code-review) [opinion]

### Inferences
- Design: apply forcing only to high-risk hunks (ask for a prediction or invariant before revealing analysis); keep low-risk flow frictionless, because forced friction is disliked and an open-source tool can simply be uninstalled.
- Design: every explanation should come with a cheap check (link to the caller, the test, a command, a concrete input to trace).
- Design: express uncertainty in first person or as concrete unknowns ("I could not see the callers"); avoid confidence percentages unless calibrated.
- Attestations: no study of required attestation checkboxes in code review was found. Prefer a short free-text answer over a checkbox; this is inference, not evidence.

### Gaps
- No controlled evidence on risk-scaled friction or attestations in code review.

## 6. Deskilling and loss of situation awareness

### Takeaway
The 1983 argument still applies: the person left to monitor loses the skills needed to step in. New evidence on programming learning supports it, and how the AI is used changes the outcome.

### Cited Findings
- Bainbridge 1983 (older): skills deteriorate when unused; people cannot sustain attention on a source where little happens for more than about half an hour; a monitor cannot check in real time a system chosen because it outperforms them; operators may need more training, not less. — [Automatica paper](https://tc.ifac-control.org/4/1/newsletter/ironies-of-automation/%40%40download/file/Bainbridge1983_Automatica_Ironies%20of%20automation.pdf) [theory]
- Shen & Tamkin (Anthropic; arXiv 2026-01, v3 2026-11): randomized; AI use impaired conceptual understanding, code reading and debugging without significant efficiency gain on average; three of six interaction patterns preserved learning. — [arXiv 2601.20245](https://arxiv.org/abs/2601.20245) [study, vendor-run]
- Same study, blog: 52 mostly junior engineers; quiz 50% vs 67% (p=0.01). Low scorers delegated code or debugging; high scorers asked conceptual questions or asked follow-ups to understand generated code (correlational within the AI arm). Immediate quiz only. — [Anthropic, 2026-01-29](https://www.anthropic.com/research/AI-assistance-coding-skills)
- Colonoscopy (2025): non-AI adenoma detection fell from 28.4% to 22.4% after routine AI exposure; retrospective, observational, medicine not software. — [Budzyń et al.](https://wrap.warwick.ac.uk/id/eprint/191005) [study]
- Survey of 319 knowledge workers (CHI 2025): higher confidence in GenAI associated with less critical thinking; higher self-confidence with more; self-report. — [Lee et al.](https://www.microsoft.com/en-us/research/?p=1135061) [study]
- "Comprehension debt" (Osmani, 2026-03): gap between how much code exists and how much people understand. — [Augment Code summary](https://www.augmentcode.com/guides/comprehension-debt-ai-code-review) [opinion, secondary]

### Inferences
- Design: applying levels of automation to review, the tool can automate information gathering (context, call sites) and analysis (risk signals) heavily, but keep the decision (approve, request changes) and the action (merge) fully human.
- Design: learning mode should prompt conceptual questions and debugging-style traces ("what happens if this input is empty?"), the skills that dropped most.
- Design: Q&A chat should not be only an answer dispenser; offer "you first" for early-career users, with an escape hatch.

### Gaps
- No longitudinal study of reviewer skill decay with AI review was found.
- The levels-of-automation taxonomy (Parasuraman, Sheridan and Wickens, 2000) was not opened; its use below is from background knowledge, not a checked source.

## 7. Which parts do experts say must stay human?

### Takeaway
Policies and practitioner writing converge on accountability, whether the change should exist, design, high-blast-radius and irreversible operations, and unwritten requirements. These are norms and opinions, not measured results.

### Cited Findings
- Accountability for the merge: kernel, LLVM, Fedora, Rust policies (section 1); Osmani: a model cannot be paged or held responsible. — [Fedora](https://docs.fedoraproject.org/en-US/council/policy/ai-contribution-policy/), [Osmani](https://oreillyradar.substack.com/p/agentic-code-review)
- Intent and whether to build it; unwritten requirements that models miss because they review the code that exists; load-bearing paths and anything that can hurt someone. — [Osmani, 2026-06](https://oreillyradar.substack.com/p/agentic-code-review) [opinion]
- Design as the most important review topic, plus whether functionality serves users; look at every assigned line of human-written code; get qualified reviewers for security, privacy, concurrency. — [Google eng practices](https://google.github.io/eng-practices/review/reviewer/looking-for.html) [company guidance, predates the agent era]
- Security classification and reporting stay human (kernel). — [kernel](https://docs.kernel.org/process/coding-assistants.html)
- Human-to-human text (descriptions, replies) stays human-written (LLVM, QEMU, Rust, sections above).

### Inferences
- Design: make a "human decisions" panel with a fixed list: intent/requirements match, user impact, architecture and data model, security and permissions, irreversible operations, merge verdict. The model may gather evidence for each; only the user can mark them decided, in their own words.
- Design: the model should never emit an "approve/LGTM" verdict by default.

### Gaps
- No expert source found that gives one authoritative closed list; the panel list above is a synthesis.

## Access notes
- Firecrawl ran out of credits partway through; later work used WebFetch, WebSearch and Exa. Items marked search-level were not opened.
