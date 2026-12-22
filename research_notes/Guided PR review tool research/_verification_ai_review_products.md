# Verification: ai_review_products (checked 2026-12-22)

## Claims

- ai_review_products-1: confirmed. Apache-2.0, extension plus CLI, ordered review units, own Anthropic/OpenAI/Grok key, no backend, no chat/risk/learning shown. The CLI can also use local coding agents (Claude Code, Codex, Grok). https://github.com/nshntarora/guidedreview
- ai_review_products-2: confirmed. https://linear.app/docs/reviews
- ai_review_products-3: confirmed. Also: the overall level is the higher of the supplied level and the highest area level unless `override` is true. https://linear.app/docs/reviews
- ai_review_products-4: confirmed. Linear Review is Business and Enterprise only. https://linear.app/docs/review-agent
- ai_review_products-5: partly_confirmed. Five levels and the risk list are right. Merge Risk does not count how important the touched code is by default only; `merge_risk_instructions` can make importance count. https://docs.coderabbit.ai/pr-reviews/merge-risk
- ai_review_products-6: confirmed. https://docs.coderabbit.ai/triage/cards
- ai_review_products-7: confirmed. The ordering rule is on the Grouped changes page, the tour on the AI chat page. https://docs.cubic.dev/code-review-platform/intelligent-diff-ordering and https://docs.cubic.dev/code-review-platform/ai-sidebar.md
- ai_review_products-8: confirmed. The label is off by default. https://docs.qodo.ai/code-review/pr-summary
- ai_review_products-9: partly_confirmed. Stage OFFERED these; the hosted product was sunset on 2026-07-31 (announced 2026-07-20). The free CLI and skill remain (chapters, prologue, risk context). The launch thread (2026-04-16) supports the chapters and both criticisms; risk assessments and the Stagent chat come from the still-live, stale homepage, not the thread. https://stagereview.app/blog/stage-is-sunsetting
- ai_review_products-10: confirmed. https://arxiv.org/abs/2607.03316
- ai_review_products-11: confirmed. Survey ran 2026-09-29 to 10-17; 377 respondents, 325 completed; 42% vs 26% excludes the 36% "don't know". https://leaddev.com/wp-content/uploads/2026/11/FINALL-AI-Code-Review-Report-2026.pdf
- ai_review_products-12: confirmed. https://blog.github.com/changelog/2026-10-28-copilot-code-review-merge-with-confidence-with-max-and-approvals/
- ai_review_products-13: confirmed. Public beta for Team and Enterprise, github.com only. https://code.claude.com/docs/en/approvals.md
- ai_review_products-14: confirmed. Chat depends on plan. https://docs.coderabbit.ai/explain
- ai_review_products-15: confirmed. The announcement mentions the tool learning from developers' past decisions, not mentoring. https://boostsecurity.io/blog/announcing-two-acquisitions-and-a-funding-round and https://www.korbit.ai/post/korbit-closes-11-million-series-a.html
- ai_review_products-16: confirmed. https://developers.google.com/gemini-code-assist/docs/deprecations/consumer-code-review

## Tool corrections

- GitHub Copilot code review: "guided reading order: none found" is wrong. Copilot change groups has been in public preview since 2025-10-28 (Copilot Pro+ and Enterprise, new Files changed page). It groups related changes; no stated ordering rule was found. No GA notice found. https://blog.github.com/changelog/2025-10-28-grouping-changes-in-a-pull-request-with-copilot-in-public-preview/
- Stage: status is resolved, not unresolved. Hosted product sunset 2026-07-31; only the MIT CLI and skill survive. No hosted Stagent chat. https://stagereview.app/blog/stage-is-sunsetting
- PR Review Buddy: "risk score: none shown" is wrong. Its site says overall risk, potential issues and questions are surfaced before any file is opened; changes are grouped into themes in a suggested order; the user marks what is judged or open. The extension is listed as free. https://prreviewbuddy.com/
- Devin Review: the XS-XL size pill measures AI compute (ACUs) spent on the review, not PR size or human effort. https://docs.devin.ai/work-with-devin/devin-review

## Related finding not in the claims

- GitHub pull request artifacts (public preview, 2026-12-15): Markdown or HTML attachments on a PR, tied to a commit; code tours are one listed use, and Copilot code review publishes its overview as one. https://blog.github.com/changelog/2026-12-15-pull-request-artifacts-public-preview/
- GitHub also has a new PR Overview page in public preview since 2026-11-05, which matters for extension DOM work. https://blog.github.com/changelog/2026-11-05-new-pull-request-overview-page-in-public-preview/
