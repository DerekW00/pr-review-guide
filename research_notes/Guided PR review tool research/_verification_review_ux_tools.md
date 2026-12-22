# Verification: review_ux_tools lane (checked 2026-12-22)

## Claims

- review_ux_tools-1: CONFIRMED. 29 experts; more low- but not high-severity issues, anchoring, no time saved, no confidence gain. https://arxiv.org/abs/2411.11401
- review_ux_tools-2: CONFIRMED. 106 participants, 64% lower odds for one defect type, 219,476 PRs (138 Java projects). 2022, older. https://arxiv.org/abs/2208.04259
- review_ux_tools-3: CONFIRMED. 28 participants; 2018 (revised 2020), older. https://arxiv.org/abs/1805.10978
- review_ux_tools-4: CONFIRMED. Guides on Basic 2026-10-08; core-first ordering is stated in the docs. https://linear.app/changelog ; https://linear.app/docs/reviews
- review_ux_tools-5: CONFIRMED. Four levels, up to 8 areas, hidden linear:extension block. https://linear.app/docs/reviews
- review_ux_tools-6: CONFIRMED. https://github.com/nshntarora/guidedreview ; https://guidedreview.dev/docs
- review_ux_tools-7: CONFIRMED. Listing shows 10 users; source is Apache-2.0. https://chromewebstore.google.com/detail/pr-atlas/dkhjlcnkihdmphcanbipoomphadcpilc
- review_ux_tools-8: CONFIRMED. 17,708 stars. https://plannotator.ai/code-review/ ; https://github.com/backnotprop/plannotator
- review_ux_tools-9: PARTLY CONFIRMED (the "no minutes" half is refuted). CodeRabbit labels effort 1-5 and a separate Merge Risk (Minimal, Low, Moderate, High, Critical), and its live PR comments also give minutes, e.g. "3 (Moderate) | ~25 minutes". The docs page mentions only the 1-5 score. Seen in 7 of 7 public PRs sampled on 2026-12-22. https://github.com/NVIDIA/NOCA/pull/127#issuecomment-7965527327
- review_ux_tools-10: CONFIRMED. About 75% useful, over 65% addressed; 2025-08. https://www.uber.com/us/en/blog/ureview/
- review_ux_tools-11: CONFIRMED. https://arxiv.org/abs/2605.30208
- review_ux_tools-12: CONFIRMED. https://arxiv.org/html/2609.32057
- review_ux_tools-13: CONFIRMED. https://developer.chrome.com/docs/extensions/reference/api/sidePanel
- review_ux_tools-14: CONFIRMED. Preview announced 2025-10-28; no GA announcement found by search. https://blog.github.com/changelog/2025-10-28-grouping-changes-in-a-pull-request-with-copilot-in-public-preview/
- review_ux_tools-15: PARTLY CONFIRMED. Commenters liked chapters for oversized PRs. "What, not why" was one of several objections and not shown to be the most common: price/closed source/SaaS drew at least as many commenters, as did "commits or smaller PRs should do this"; others said AI guidance weakens understanding or can mislead. 2026-04-16. https://news.ycombinator.com/item?id=47796818
- review_ux_tools-16: PARTLY CONFIRMED. Features and 11 stars hold; no quiz. The README has a "License: MIT" section, but the repo has no LICENSE file and GitHub detects no license. https://github.com/houshuang/ai-pr-review
- review_ux_tools-17: CONFIRMED with caveats. 30.8% median cycle time, 35.6% fewer human comments (a mean, though the text says median). Observational; the paper mentions sample bias only to say a time-series check was run against it. https://arxiv.org/html/2601.01129

## Tool corrections

- CodeRabbit: effort includes minutes (see claim 9). CodeRabbit Triage (blog 2026-09-15) also recommends reviewer attention per PR: Light, Standard, Thorough or Later, with P0-P3 priority. This is direct overlap with "how much effort to spend". https://docs.coderabbit.ai/triage/rules
- PR-Agent: Q&A is not unknown (/ask). Also has deterministic risk checks (on by default), an optional list of files to inspect first, and an optional Low-Critical change-risk row (needs a CI-generated structural file). https://docs.pr-agent.ai/commands/review/
- PR Atlas: open source is not unknown; Apache-2.0. https://github.com/icevita/pr-atlas
- ai-pr-review: README states MIT; no LICENSE file. https://github.com/houshuang/ai-pr-review
- gitStream: the estimate's inputs are documented (ML model, mainly additions and deletions per change type); training data is not. https://docs.gitstream.cm/filter-functions/

Rows checked with no correction: Linear, Devin Review, Stage and stage-cli, Haystack, Guided Review, Plannotator, PR Quiz. Other rows were not checked.
