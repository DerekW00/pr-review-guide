# Verification: risk_effort_scoring (checked 2026-12-22)

Result: 14 confirmed, 4 partly confirmed (3, 11, 14, 15), 0 refuted, 0 unverifiable.

## Claims

- risk_effort_scoring-1: confirmed. Latest version v3 (2024-11). The reviews that started from an LLM review used ChatGPT, so this is an older model. https://arxiv.org/html/2411.11401
- risk_effort_scoring-2: confirmed. F1 0.153-0.261, precision 0.087-0.157, recall 0.615-0.885; XGBoost 0.846 and 0.771 with 10-fold CV. The LLMs ran on a 2,980-commit ApacheJIT subsample. https://arxiv.org/html/2607.06766
  - Correction, 2026-12-22 (source read again): the LLMs ran on both sets: the Prime Video data (2,980 commits) and a stratified ApacheJIT subsample (2,980 commits). The precision range 0.087 to 0.157 comes from the Prime Video column. On ApacheJIT the range is 0.098 to 0.134.
- risk_effort_scoring-3: partly confirmed. The numbers match v1 only; v5 (2026-10-27) replaces them. Corrected: under strong bug-free framing, detection fell by 6.9 to 93.5 points across six models (7 for Claude Opus 4.5, 22 for Sonnet 4.5). Iteratively refined adversarial PRs got 32 of 33 reintroduced CVEs past Claude Code (17/17) and CodeRabbit (15/16); template attacks showed no significant advantage. Copilot is no longer evaluated. Redacting the description restored 16 of 32; also redacting commit messages and code comments restored 12 of the other 16, leaving only baseline-level misses. https://arxiv.org/html/2603.18740v5
- risk_effort_scoring-4: confirmed. Older (2013). https://sailresearch.github.io/sail-website/data/pdfs/TSE_ALarge-ScaleEmpiricalStudyOfJust-in-TimeQualityAssurance.pdf
- risk_effort_scoring-5: confirmed. v2 (2026-06-12) keeps the same headline numbers. The paper says the revert and incident comparisons are not causal estimates. https://arxiv.org/abs/2605.30208
- risk_effort_scoring-6: confirmed. Opus 5.5 accepted 21 of 51 wrong patches at high and 23 of 51 at medium. https://arxiv.org/html/2611.33639
- risk_effort_scoring-7: confirmed. The agent can also escalate a PR that meets the criteria. OpenAI announced on 2026-06-11 that it would acquire Ona. https://ona.com/stories/auto-approving-low-risk-prs ; https://siliconangle.com/2026/06/11/openai-acquires-ai-agent-orchestration-startup-ona/
- risk_effort_scoring-8: confirmed. https://linear.app/docs/reviews
- risk_effort_scoring-9: confirmed. Importance is excluded by default; `merge_risk_instructions` can make it count. https://docs.coderabbit.ai/pr-reviews/merge-risk.md
- risk_effort_scoring-10: confirmed. `risk_level` is off by default (`require_risk_assessment=false`). The repo now redirects to The-PR-Agent/pr-agent, and its config also has deterministic risk checks on by default (`enable_risk_checks = true`, sensitive path globs). https://raw.githubusercontent.com/The-PR-Agent/pr-agent/main/pr_agent/settings/configuration.toml
- risk_effort_scoring-11: partly confirmed. The page credits only the 200-400 line figure to the Cisco study. It credits the 500 lines per hour limit to "SmartBear research" and the 60 minute limit to unnamed studies. The same page also says 200-400 lines over 60 to 90 minutes. https://smartbear.com/learn/code-review/best-practices-for-peer-code-review/
- risk_effort_scoring-12: confirmed. 19.4% is for human-authored PRs, 43.9% for AI-authored PRs. https://arxiv.org/abs/2610.21144
- risk_effort_scoring-13: confirmed. The 8.7% is per extra file in the PR, not per position; associations are modest and not causal. https://arxiv.org/abs/2609.22610
- risk_effort_scoring-14: partly confirmed. The 71% (14% disagreed) is of 322 respondents who answered that comparison block, not of all 2,590. The company is Microsoft by author affiliation. The AI review finding holds. https://arxiv.org/html/2611.18939
- risk_effort_scoring-15: partly confirmed. 71-73% is ML classifiers on public data. On private data, 55-68% is the linear techniques; ML classifiers scored 58-67%. https://arxiv.org/abs/2208.07501
- risk_effort_scoring-16: confirmed. In the code sample, any diff that is neither trivial nor lite is full. https://blog.cloudflare.com/ai-code-review
- risk_effort_scoring-17: confirmed. https://docs.gitstream.cm/filter-functions/
- risk_effort_scoring-18: confirmed. https://docs.github.com/en/rest/pulls/pulls

## Tool corrections

None. No tool rows were supplied.

## Notes file lines to update

- Line 82 and the "Framing" failure mode: replace the v1 figures and the Copilot result with the v5 figures above.
- Line 162: 55-68% is the linear techniques, not the classifiers.
- Line 41: say 71% of 322 respondents.
