# Verification: llm_backend (checked 2026-12-22)

## Claims

- llm_backend-1: confirmed. Developers should use API keys (Claude Console or a supported cloud provider); no Claude.ai login or routing through Free, Pro, Max or Ultra credentials. https://code.claude.com/docs/en/legal-and-compliance
- llm_backend-2: confirmed. Hosting or preinstalling Claude Code also requires Commercial Terms, an unmodified binary, no disabled auth methods, and no paying for or reselling usage. https://code.claude.com/docs/en/legal-and-compliance
- llm_backend-3: confirmed. Note: `--setting-sources user` is a documented way to skip project settings and `.mcp.json` without `--bare`. https://code.claude.com/docs/en/headless and https://code.claude.com/docs/en/permissions
- llm_backend-4: confirmed. The flow is labelled preview and redirects to a loopback callback. https://developers.openai.com/siwc/token-sharing-open-source
- llm_backend-5: confirmed. The page states no effective date. https://antigravity.google/terms
- llm_backend-6: confirmed. Haiku 5.5 over 100k tokens is $0.50 input and $2.50 output. https://platform.claude.com/docs/en/about-claude/pricing
- llm_backend-7: confirmed. Caveat: on models later than 5.5 (includes Opus 5.6 and Sonnet 5.6), structured output might not match the schema (`schema_enforcement_failed`). https://platform.claude.com/docs/en/build-with-claude/structured-outputs and https://platform.claude.com/docs/en/build-with-claude/structured-outputs/later-models
- llm_backend-8: confirmed. The page says the blocking settings "include" these two. https://platform.claude.com/docs/en/manage-claude/authentication
- llm_backend-9: confirmed. Listed: Fable 5, 5.1, 5.2; Mythos 5, 5.1, 5.2; Opus 5.6. https://platform.claude.com/docs/en/manage-claude/api-and-data-retention
- llm_backend-10: confirmed (terms effective 2026-03-23). Exception: in the EEA, Switzerland and UK the paid data-use terms also apply to unpaid services, and API clients offered to users there may use only paid services. https://aistudio.google.com/docs/terms
- llm_backend-11: confirmed. Code search also requires authentication. https://docs.github.com/en/rest/search/search
- llm_backend-12: confirmed. https://docs.ollama.com/context-length
- llm_backend-13: confirmed against the raw file. Codex's absence from the matrix does not show it lacks support. https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/extensions/client-matrix.mdx
- llm_backend-14: confirmed. The CLI itself must already be signed in. https://docs.plannotator.ai/open-source/workflows/agent-reviews
- llm_backend-15: confirmed. The same page says never to persist the key in browser-side storage, which matters for an extension. https://openrouter.ai/docs/guides/overview/auth/oauth
- llm_backend-16: confirmed (2026-01-15). Resolution rate is Cursor's own AI-judged metric. https://cursor.com/blog/building-bugbot
- llm_backend-17: partly_confirmed. The abstract (v1, 2026-04-09) does report 0.657 to 0.043, but per Figure 3 these are Haiku 4.5 only; the trend is not monotonic (10-50 lines scores best); diff size is confounded with synthetic (median 5 lines) versus real PRs (median 117); and real-PR ground truth was auto-extracted from the hunks of bug-fix PRs. Not evidence of a clean diff-size effect. https://arxiv.org/abs/2606.15689

## Tool corrections

None (no tool rows supplied).

## Found while checking (not a claim)

- Claude Max and Ultra plans now include $100 and $200 a month of API credits (Team up to $500, pooled), usable for the API and Agent SDK, not Claude Code. https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers
