# Verification: tools_that_teach_from_code (checked 2026-12-22)

Pages were read through a fetch tool that returns model extracts; key wording was also checked in raw files (READMEs, licenses, arXiv HTML, GitHub API) where a verdict turns on it.

## Claims

- tools_that_teach_from_code-1: confirmed. One exception to the three-organisation rule: a check sourced to the maintainer's own guide. Cards carry a prose `applies_when` field; no hunk matcher is documented. https://github.com/n0nuser/goodcodereview
- tools_that_teach_from_code-2: confirmed. https://code.claude.com/docs/en/output-styles
- tools_that_teach_from_code-3: confirmed (cursor.com/docs/origin/code-tours returns a 308 to this URL). Qualifiers: Origin is in early beta; very large PRs get no tour; generating tours on demand needs a paid Grok Build plan. https://docs.grok.com/build/agents-window/origin/code-tours
- tools_that_teach_from_code-4: confirmed. https://sourcegraph.com/changelog/guided-diff-tour-beta
- tools_that_teach_from_code-5: confirmed. The two-exercise limit counts completed exercises. https://github.com/DrCatHicks/learning-opportunities
- tools_that_teach_from_code-6: partly_confirmed. Corrected: the plugin has about 270 hand-written QUESTIONS (in YAML packs), not about 270 packs. It also builds some questions from the code with no model. Rest holds (MIT, 0 stars, local XP and accuracy, retry). https://github.com/Ninjacornix/Diffdojo
- tools_that_teach_from_code-7: confirmed. With an API key the cards are per logical change; rules-only mode gives one card per file. https://github.com/nicksenap/lookout
- tools_that_teach_from_code-8: confirmed. https://github.com/arjunpatel7/shikhu
- tools_that_teach_from_code-9: confirmed (Apache-2.0, experimental pre-release, 0 stars). https://github.com/Adityakk9031/cdebt
- tools_that_teach_from_code-10: confirmed. v3 (2026-11-23) is noted as correcting numerical issues. The six interaction patterns are a sub-analysis of behaviour, not randomized arms. https://arxiv.org/abs/2601.20245
- tools_that_teach_from_code-11: confirmed. https://arxiv.org/abs/2609.29995
- tools_that_teach_from_code-12: partly_confirmed. Corrected: 358 students were enrolled but only 106 consented (80 in 2023, 26 in 2024). The study also reports GitHub behaviour data (commit-after-review "action rate" of 32% and 33%), so it is not perception data only; it has no measure of learning outcomes. The 80% and 73% come from a 16-response survey of the 2023 cohort (the percentages look like they are out of 15; my inference). https://arxiv.org/html/2604.23251v1
- tools_that_teach_from_code-13: confirmed. The speed finding is observational with controls. https://abseil.io/resources/swe-book/html/ch03.html
- tools_that_teach_from_code-14: confirmed. The repository is now archived. https://raw.githubusercontent.com/google/eng-practices/master/LICENSE
- tools_that_teach_from_code-15: confirmed (v5; a v6 exists with the same figures). The authors are evaluating their own competing system. https://arxiv.org/html/2510.24428v5
- tools_that_teach_from_code-16: partly_confirmed. Corrected: the quiz runs when the user asks, and the hosted ledger has no spaced repetition, but the Covate repository also ships `covate review`, a local spaced-review ledger (1, 7, then 30 days; a wrong answer resets), added 2026-10-26. So "no spaced repetition" is wrong for Covate as a whole. https://github.com/SunflowersLwtech/covate
- tools_that_teach_from_code-17: confirmed (MIT, 25 stars). Created and last pushed 2026-03-01. https://github.com/bhala-srinivash/agent-tutor-skill

## Item corrections

- Covate: has local spaced review (`covate review`), separate from the hosted topic ledger. The `covate` plugin is now the review one; the MCP server moved to `covate-mcp`. https://github.com/SunflowersLwtech/covate
- Diffdojo plugin: about 270 hand-written questions, not packs; some questions are built from code without a model. https://github.com/Ninjacornix/Diffdojo
- GitGud: license is MIT (not "not found"); fork of dkamm/pr-quiz; last push 2026-12-21. https://github.com/zesthq/gitgud
- Canopy concept graph: PR 46 was closed unmerged (2026-10-16). PR 54, merged the same day, ships a Graph pane with a "concepts" preset and every hunk in exactly one node. No project license found. https://github.com/nessalabs/canopy/pull/54
- Origin Code Tours: status is early beta, not just "active". https://docs.grok.com/build/agents-window/origin/code-tours
- Google eng-practices review guide: repository is archived (read-only), last push 2024-09. License CC BY 3.0 stands. https://github.com/google/eng-practices
- Claude Learning style in claude.ai: not confirmed. A search summary attributes "Learning is now a skill" to an official help article, but that article returned 404 here; keep it marked unverified. https://support.claude.com/en/articles/10181068-styles-are-moving-to-skills

Rows not rechecked: ChatGPT study mode was opened and holds; Gemini Guided Learning, Copilot, DeepWiki, Code Wiki, Swimm, CodeSee, Exercism, Execute Program were not rechecked. Graphite's blog URL still returns 404 (launch is supported only by search results).
