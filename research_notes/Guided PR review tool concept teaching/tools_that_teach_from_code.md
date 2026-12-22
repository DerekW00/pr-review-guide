# Existing tools that teach engineering concepts from a codebase, diff or pull request (state as of 2026-12-22)

Method note: pages marked "opened" were read through a fetch tool that returns a model-written extract of the page, so a fact-checker should confirm exact wording and numbers. Claims marked "search summary only" were not opened and are low confidence. Where no source date is given, the page is undated (repository, product and docs pages) and reflects what was seen on 2026-12-22.

## Learning and explanatory modes in coding agents and chat assistants

### Takeaway
Claude Code has the clearest in-session learning mode (explanations plus code you write yourself); ChatGPT and Gemini have general study modes. I found no controlled study that compares a coding agent's learning mode against its default mode, and none of these built-in modes documents a concept log or scheduled review.

### Cited Findings
- Claude Code ships Explanatory (short "Insight" blocks on the choices behind the code) and Learning (same blocks, plus it leaves a few lines at a TODO(human) marker where there is a real design decision, waits, then comments on your code). The docs describe no tracking. `/output-style` is documented as current. Undated page, opened 2026-12-22 — [Claude Code docs](https://code.claude.com/docs/en/output-styles). Some third-party pages say `/output-style` was deprecated (search summary only); the official page contradicts that for the current version.
- ChatGPT study mode asks what you know, explains in layers, checks understanding and can quiz one question at a time; it may still answer directly. Available on all plans on web, iOS, Android; not in custom GPTs or projects; may use saved memories to personalize. Opened; page shows only a relative update date — [OpenAI Help](https://help.openai.com/en/articles/11780217).
- Study mode launched July 2025 and was renamed/moved ("Study" via the + menu or @study), not removed. Third-party check dated 2026-11-20 — [getlykke](https://www.getlykke.com/blog/chatgpt-study-mode-vs-claude-learning-mode).
- The status of the Learning style in the claude.ai chat app is unclear: third-party write-ups say styles moved to skills in mid-2026 with Learning kept as a skill (search summary only) — [mirrored in a search of help-center reports](https://github.com/tiavelum/claude-mechanics/issues/53); getlykke found no Anthropic help page confirming it as of 2026-11-20 — [getlykke](https://www.getlykke.com/blog/chatgpt-study-mode-vs-claude-learning-mode).
- Google reports a University of Tokyo randomized trial (300+ students, one statistics lesson, half a day): score gain 8.1 points with Gemini Guided Learning vs 5.3 with standard web tools. Vendor-reported, short-term, not programming. 2026-11-03 — [Google blog](https://blog.google/products-and-platforms/products/education/guided-learning-uk-japan/).
- GitHub Copilot can summarize a PR, walk through commits, and explain selected diff lines on request; the docs page describes no learning mode or tracking. Undated — [GitHub docs](https://docs.github.com/en/copilot/tutorials/explore-pull-requests).
- Codex: only a pragmatic/friendly personality setting turned up, no learning mode (search summary only) — [third-party guide](https://codex.danielvaughan.com/2026/03/28/codex-cli-personality-system/). JetBrains Junie documents Default, Plan, Goal and Debug modes; no teaching mode turned up (search summary only) — [JetBrains help](https://www.jetbrains.com/help/ai-assistant/junie-agent.html). No Cursor or Kiro learning mode turned up (search summary only, weak negative).
- Third-party skill `learning-opportunities` (Claude Code and Codex): after significant work (new files, schema changes, refactors, unfamiliar patterns) offers an optional 10-15 minute exercise, waits for your answer, stops offering after a decline or two exercises in a session; no persistent tracking described; CC BY 4.0 (its survey measures CC BY-SA 4.0); about 2.7k stars. Opened — [DrCatHicks/learning-opportunities](https://github.com/DrCatHicks/learning-opportunities).
- Randomized experiment (developers learning a new async library): AI assistance lowered conceptual understanding, code reading and debugging with no significant average speed gain; three of six interaction patterns, the cognitively engaged ones, preserved learning. 2026-01 — [arXiv 2601.20245](https://arxiv.org/abs/2601.20245).
- RCT with 132 intro-programming students on four AI teaching assistants (Socratic vs direct, with or without context): the Socratic-with-context assistant was rated least supportive; it also had descriptively the most external LLM use and the fewest full-comprehension explanations, not statistically significant. 2026-09 — [arXiv 2609.29995](https://arxiv.org/abs/2609.29995).

### Inferences
- A tool whose differentiator is only "explain the change" or "ask me to write code" duplicates built-in modes. The unoccupied part is persistent, concept-keyed review tied to diffs the person approves.
- Forced Socratic friction can push users elsewhere; make card reading and answering optional and cheap, with a direct reveal.

### Gaps
- No controlled evaluation found of Claude Code Learning/Explanatory, ChatGPT study mode in coding, or Copilot explanations.
- Claude.ai chat-app Learning style status not confirmed from Anthropic.

## Codebase explainers and architecture documentation generators

### Takeaway
Generated wikis (DeepWiki, Google Code Wiki) explain structure well on well-documented projects and poorly on unusual ones, with real error reports and lag behind HEAD. Swimm and CodeSee have left the standalone documentation/map market.

### Cited Findings
- DeepWiki produces wikis with architecture diagrams, source links and summaries; free for public GitHub repos; steerable with `.devin/wiki.json`; the page describes generation and manual regeneration, not an automatic refresh schedule. Proprietary. Undated — [Devin docs](https://docs.devin.ai/work-with-devin/deepwiki).
- CodeWiki paper: on seven repos, DeepWiki averaged 64.06% and CodeWiki 68.79% on rubrics derived from official docs, judged by LLMs; DeepWiki ranged from 44.10% (electron) to 74.80%. Both weaker on C/C++; small human pilot (3 people). Authors evaluate their own system. 2025-10 (v5 later) — [arXiv 2510.24428](https://arxiv.org/html/2510.24428v5).
- A competing vendor (repowise) found DeepWiki public wikis 33 and 29 commits behind HEAD (flask, gin) in October 2026 and 42 and 39 behind by 2026-12-20; Google Code Wiki pages also did not change between checks. It did not grade content accuracy beyond one question — [repowise](https://repowise.dev/blog/comparisons/deepwiki-alternatives).
- User discussion (Hacker News, 2025-11): a maintainer said the generated wiki for their project was wrong in every section reviewed, including presenting an unreleased extension as the install method; others reported invented numbers; several found it useful for orientation — [HN thread](https://news.ycombinator.com/item?id=45884169).
- Google Code Wiki: public preview 2025-11, Gemini-generated, carries a "can make mistakes" disclaimer; private-repo Gemini CLI extension was waitlisted at launch (search summary only) — [Google Developers Blog](https://developers.googleblog.com/en/introducing-code-wiki-accelerating-your-code-understanding/).
- Swimm's homepage now sells agentic legacy modernization as a service; no code walkthrough product is mentioned. Opened 2026-12-22 — [swimm.io](https://swimm.io/).
- GitKraken acquired CodeSee and folded it into its DevEx platform (2024-05, older); the post does not say the standalone product continues — [GitKraken](https://www.gitkraken.com/blog/gitkraken-launches-devex-platform-acquires-codesee).
- ADR tooling: several agent/CLI tools draft or surface ADRs (adr-kit, adrpy-ai, Decision Guardian, an adr-writer agent); search summary only, none inspected — [adr-kit](https://github.com/kschlt/adr-kit).

### Inferences
- Do not build repository wiki generation. A review companion can link out to it.
- Generated explanations are unreliable enough that concept cards should be curated, sourced and versioned, with any model-written tie to code labelled and easy to dismiss.

### Gaps
- No independent, neutral accuracy audit of DeepWiki or Code Wiki found. Greptile and Sourcegraph wiki-like features and diagram generators were not checked in this lane.

## Code tour and onboarding tools

### Takeaway
The open format is Microsoft CodeTour's JSON `.tour`; the new activity is AI-written PR tours (Cursor/Grok Origin, Graphite, Sourcegraph), so hunk ordering with explanations is becoming a commodity.

### Cited Findings
- CodeTour: JSON `*.tour` files with `title`, `ref` and `steps` (description plus file/line/pattern), MIT; no archive notice seen, but last commit date not visible — [microsoft/codetour](https://github.com/microsoft/codetour).
- Sourcegraph Guided diff tour (beta, 2026-08-17): groups files into sections, suggests reading order, short explanations, viewed-file progress, cached tour shared between reviewers — [Sourcegraph changelog](https://sourcegraph.com/changelog/guided-diff-tour-beta).
- Origin Code Tours (the cursor.com docs URL redirects to docs.grok.com): per-PR tour with plain-language overview, grouped hunks explained beside code, review pointers, hover definitions for unfamiliar terms, agent author notes, custom depth, thumbs feedback, mark-reviewed. No questions to the reader and no cross-PR learning record described. Proprietary — [docs](https://docs.grok.com/build/agents-window/origin/code-tours).
- Graphite Code Tours (announced 2026-04-01): guided walkthrough of a PR (search summary only; the blog URL returned 404 to the fetch tool) — [Graphite blog](https://graphite.com/blog/code-tours).

### Inferences
- "Hover to define a term" (Origin) is the nearest commercial feature to concept cards, but it is model-written and ephemeral.
- Supporting `.tour` export or import is cheap interoperability; not required.

### Gaps
- Origin tour's content accuracy and pricing unknown. Graphite's current feature set not verified.

## Teaching at the level of a pull request or commit

### Takeaway
The closest things are small open-source agent skills and plugins that explain or quiz on a diff, comprehension-gate GitHub Actions, and course review bots. None found combines curated sourced concept cards, deterministic matching to hunks, and re-application of a concept in a later PR.

### Cited Findings
- `learn-from-code-skill`: explains git diffs and commits, two-turn flow that reviews your reply, optional TODO(human) mode, extracts reusable techniques; no concept tracking described; MIT, 1 star — [HarleySw](https://github.com/HarleySw/learn-from-code-skill).
- Ninjacornix/Diffdojo (Claude Code plugin): questions after each change (model-written and verified by a second blind answer, or from about 270 hand-written packs), topic quizzes including networking, local XP/accuracy/streak per project, retry of missed questions, optional blocking "No Mercy" mode; MIT, 0 stars — [repo](https://github.com/Ninjacornix/Diffdojo).
- PR Quiz (dkamm/pr-quiz): GitHub Action, LLM quiz on a PR diff, can gate merge; MIT, 214 stars, v0.1.0, 1 contributor; a research-note PR reports last push 2025-11-24 — [repo](https://github.com/dkamm/pr-quiz), [marketplace](https://github.com/marketplace/actions/pr-quiz), [sweep notes](https://github.com/MattFlower/agentic-dev-research/pull/45).
- GitGud: fork of pr-quiz; author must pass after approval; 2 stars — [zesthq/gitgud](https://github.com/zesthq/gitgud).
- The same sweep (2026-11-27) lists Mironyx PRCC (commercial, rubric fixed before questions, team-level scores; vendor claims only), Sphinx (blocks push; status unknown) and Bridgekeeper (site returned HTTP 500) and reports no independent evidence of effect for any — [sweep notes](https://github.com/MattFlower/agentic-dev-research/pull/45).
- cdebt: pre-push quiz on AI-written functions, checked by executing code; understanding bound to a code hash; measures code, never individuals; README calls its score unvalidated; Apache-2.0, pre-release, 0 stars — [repo](https://github.com/Adityakk9031/cdebt).
- lookout: agent-written change shown as one card per logical change; rules set risk colour and ordering, a model writes paragraphs and can raise but never lower attention; rules-only without an API key; glossary of the tool's own terms; MIT — [repo](https://github.com/nicksenap/lookout).
- Canopy PR: an agent maps a change into a concept hierarchy where every hunk belongs to exactly one concept (change-specific concepts, not engineering curriculum); license not found — [nessalabs/canopy PR 46](https://github.com/nessalabs/canopy/pull/46).
- Course study: LLM-Reviewer GitHub Action on PRs, two cohorts, 358 students; in a 16-response survey 80% said it improved coding skills, 73% understanding of good practices, 53% logical reasoning; perception data only. 2026-04 (ICSE-SEET '26) — [arXiv 2604.23251](https://arxiv.org/html/2604.23251v1).
- LLM+RAG feedback on SOLID/DRY/design patterns in student code: preliminary code-quality gains, learning not measured. 2025-08 — [arXiv 2508.11717](https://arxiv.org/abs/2508.11717).

### Inferences
- Gates and scores are crowded; a private, never-gating teaching record is distinct.
- "Every hunk belongs to exactly one place" and "model may raise, never lower" already exist (canopy, lookout); they are good patterns, not novelties.

### Gaps
- No study found measuring learning of design or architecture concepts from PR-level explanations.
- The `learning-opportunities` skill cites learning science but publishes no outcome evaluation that I saw.

## Products that turn a developer's own code or work into practice

### Takeaway
Many tiny 2026 projects quiz you on your own code; adoption is very low and none publishes evidence of effect. Mature concept-tracking products (Exercism, Execute Program) use curated content but not the learner's own work.

### Cited Findings
- Shikhu: quizzes generated (by an LLM) from your code and the questions you asked your agent; accepted-and-correct "golden" questions count toward per-file coverage; optional pre-push warn/block; local `coverage.db`; no spaced repetition described; MIT, 31 stars — [repo](https://github.com/arjunpatel7/shikhu).
- OwnYourShip (`oys`): CLI plus local server, quizzes on your functions and design decisions, adaptive to weak areas, SQLite history, user's API key, MIT; author's evidence is anecdotal. 2026-06-13 — [dev.to](https://dev.to/jemhrice/i-use-ai-to-write-most-of-my-code-so-i-built-a-tool-that-tests-whether-i-understand-it-5fmj).
- Covate: MCP server; assistant writes about three multiple-choice questions on the change and pauses generation; optional hosted ledger ranks weakest topics; no spaced repetition yet; MIT — [covate.org](https://covate.org/).
- agent-tutor-skill: per-concept mastery badges, FSRS spaced repetition, zero-hint quizzes, prerequisite sequencing, plain markdown under `~/.learn/`; sources are PDFs, docs, URLs, code (not diffs as such); MIT, 25 stars — [repo](https://github.com/bhala-srinivash/agent-tutor-skill).
- learn-codebase / quiz-codebase: hint ladder that reveals on the fourth miss or on direct request, per-session quiz ledger and gap report; MIT, 1 star — [repo](https://github.com/cskwork/learn-codebase).
- DiffDojo (diffdojo.com): practice reviewing 544 AI-written PRs with planted bugs or none, nine defect classes, graded against a canonical review; individual paid pass EUR 19/month or EUR 29/3 months, team plan; team blind-spot reports, not individual rankings. Not the learner's own code — [site](https://diffdojo.com/).
- Exercism concept exercises: each declares concepts taught and prerequisites in `config.json`, with curated introduction, instructions, hints and exemplar — [Exercism docs](https://exercism.org/docs/building/tracks/concept-exercises). Track repos state MIT (search summary only) — [example](https://github.com/exercism/swift).
- Execute Program: curated lessons with spaced review starting the next day; lessons unlock after reviewing prerequisites (search summary only; older background) — [site](https://www.executeprogram.com/spaced-repetition).
- One comprehension-debt CLI (riko-yyy/comprehension-debt) is reported archived by its owner (search summary only) — [repo](https://github.com/riko-yyy/comprehension-debt).

### Inferences
- Exercism's concept + prerequisite metadata is a proven shape for a card schema.
- Local record plus later re-application has prior art in pieces (agent-tutor FSRS, Diffdojo retry, cdebt hash expiry) but not as concept transfer across PRs in anything found.

### Gaps
- "Abandoned vs working" cannot be judged from stars; no usage or retention data for any of these.
- Anki-style developer flashcard tools were not surveyed.

## Company onboarding and internal training that uses real changes

### Takeaway
Google's readability process is the best documented example of teaching through real changes, with internal evidence of faster reviews for graduates and a stated latency cost.

### Cited Findings
- Readability: certified reviewers approve each change in a language and cite the reasons behind the guidance; authors get fewer comments over time and graduate. Internal research found CLs by authors with readability took significantly less time to review and submit; satisfaction is self-reported; scaling is human-bound. Book chapter licensed CC BY-NC-ND 4.0. 2020 (older) — [Software Engineering at Google ch. 3](https://abseil.io/resources/swe-book/html/ch03.html).
- Google's review guide asks reviewers to explain reasoning, let the author find the fix, label severity (for example Nit) and praise good work, with developer skill growth as a goal. Undated — [eng-practices](https://google.github.io/eng-practices/review/reviewer/comments.html). The repository license file is CC BY 3.0 Unported — [LICENSE](https://raw.githubusercontent.com/google/eng-practices/master/LICENSE).

### Inferences
- eng-practices can be adapted into cards with attribution. The book cannot be adapted (NC-ND): link and short quote only.
- Explaining the why and fading feedback as a concept is mastered mirrors readability.

### Gaps
- Searches for company starter-task programs with concept guides returned only vendor and generic advice; no primary company publication was found in this pass.

## Curated concept explanations attached to diff hunks or risk rules, and names taken

### Takeaway
No open-source project found attaches curated, sourced concept explanations to diff hunks or risk rules automatically. The nearest is `goodcodereview`, a curated, multiply sourced, openly licensed checklist with no matcher and aimed at verdicts, not teaching.

### Cited Findings
- goodcodereview: cards for diff review and audits (scope, compatibility, failure handling, rollout), each stable check citing at least three independent organisations, FAIL/PASS examples, PASS/FAIL/N/A with file:line; code MIT, content CC BY 4.0; loaded as an agent skill or used by hand; documents no hunk matching — [n0nuser/goodcodereview](https://github.com/n0nuser/goodcodereview).
- Names already in use in or near this space (from the sources above): Code Tour(s) (Microsoft CodeTour, Graphite, Origin), Guided diff tour (Sourcegraph), Code Wiki, DeepWiki, DiffDojo (two unrelated projects) — [diffdojo.com](https://diffdojo.com/), [Ninjacornix](https://github.com/Ninjacornix/Diffdojo); review-dojo — [repo](https://github.com/astrax-gif/review-dojo); PR Quiz, GitGud, Shikhu, Covate, OwnYourShip, cdebt, comprehension-coverage, lookout, canopy, Good Code Review, learning-opportunities, learn-codebase, learn-from-code.

### Inferences
- The open gap: deterministic rule -> curated sourced card -> exact hunk, works with no LLM, plus a private concept log that asks for application on a later PR. State it as "not found", not "does not exist".
- goodcodereview (CC BY 4.0) is a candidate source or dependency for card content; check each card's own sources before reuse.
- Avoid names containing Tour, Dojo, Quiz or Wiki.

### Gaps
- Searches were not exhaustive (web search only; Firecrawl ran out of credits after the first call). Package registries and trademark databases were not checked for name collisions.
- `learning-output-style` plugin page in the anthropics/claude-code repository returned 404 at the path tried.
