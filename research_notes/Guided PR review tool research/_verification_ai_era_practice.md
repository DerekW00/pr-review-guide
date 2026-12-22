# Verification: ai_era_practice (checked 2026-12-22)

Result: 13 confirmed, 4 partly confirmed, 0 refuted, 0 unverifiable.

| Claim | Verdict | Correction or note | Evidence |
|---|---|---|---|
| ai_era_practice-1 | partly confirmed | Tiers and examples are right, but the lighter paths apply only to authors on the repo's trusted list; everyone else needs a second person. Low tier needs no human only once automated and security checks pass. Some paths, including CI workflow files, always need a person. | https://claude.dev/blog/solving-code-review-at-anthropic/ |
| ai_era_practice-2 | confirmed | The risky-code examples also include the auto-updater. | https://claude.dev/blog/solving-code-review-at-anthropic/ |
| ai_era_practice-3 | partly confirmed | The Jan 2026 blog says 50% vs 67%. The paper was revised: v2 reported a 17% gap, v3 (23 Nov 2026) reports 4.15 of 27 quiz points, 15.4% (d=0.738, p=0.01). The 65%+ patterns (n=2, 3, 7) are associations only. | https://arxiv.org/html/2601.20245v3 |
| ai_era_practice-4 | confirmed | Personal practice. He still reads the diff after the explainer, and publishes it as an /explain-diff skill. | https://www.geoffreylitt.com/2026/07/02/understanding-is-the-new-bottleneck |
| ai_era_practice-5 | partly confirmed | He says to read test changes "more carefully than the code", and to read them first when a diff rewrites many tests. He does not say to always read tests before code. The rest holds. | https://addyosmani.com/blog/agentic-code-review/ |
| ai_era_practice-6 | confirmed | All numbers hold in the current v4 (1 Dec 2026); cite it instead of v1. One company, not randomized. | https://arxiv.org/html/2607.01904v4 |
| ai_era_practice-7 | confirmed | "Q3 2026" is the report's name; its data is the most recent 12 months, not one quarter. The same report says incidents per PR rose only 14.5%. | https://www.faros.ai/blog/ai-speed-trap-takeaways |
| ai_era_practice-8 | confirmed | Respondents are developers and engineering managers. | https://www.sonarsource.com/company/press-releases/sonar-releases-2027-developer-survey-report/ |
| ai_era_practice-9 | confirmed | Counts only detected agent involvement. | https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/ |
| ai_era_practice-10 | confirmed | The paper words the comparison as "RADAR-reviewed" vs non-RADAR diffs. Figures unchanged in v2 (12 Jun 2026). Deterministic codemods can skip the LLM review. Not causal. | https://arxiv.org/html/2605.30208v2 |
| ai_era_practice-11 | confirmed | Also requires disclosure and human-written PR descriptions; allows opt-in review tools with a human in the loop. Page updated 21 Dec 2026. | https://llvm.org/docs/AIToolPolicy.html |
| ai_era_practice-12 | partly confirmed | The diagnosis holds. "Work out why their version differed" is described as the moment that gets lost, and asking colleagues about business context is a survey finding (65% did), not stated advice. The advice given: mentor pairs with the junior and agent, ask for options not answers, widen scope gradually. Author is head of content at Aviator, a vendor. | https://leaddev.com/software-quality/junior-engineers-are-shipping-without-learning |
| ai_era_practice-13 | confirmed | | https://addyosmani.com/blog/earning-judgment/ |
| ai_era_practice-14 | confirmed | The page shows no date. | https://simonwillison.net/guides/agentic-engineering-patterns/anti-patterns/ |
| ai_era_practice-15 | confirmed | Source is Orosz's summary of a podcast. Majors' own essay (15 Jun 2026) says she is not telling people to drop review or ship unread code now. | https://newsletter.pragmaticengineer.com/p/stop-being-skeptical-about-ai-for ; https://charity.wtf/p/ai-demands-more-engineering-discipline |
| ai_era_practice-16 | confirmed | | https://openai.com/index/harness-engineering/ |
| ai_era_practice-17 | confirmed | Preprint; correlational. | https://arxiv.org/abs/2612.28893 |

## Tool corrections

None (no tool rows were given).

## Notes file fixes implied

- "A later write-up says a revised version reports 15.4% lower, unverified" is now verified against v3.
- The O'Reilly piece by Majors dated 27 Jul 2026 is a republication of her 15 Jun 2026 post.
