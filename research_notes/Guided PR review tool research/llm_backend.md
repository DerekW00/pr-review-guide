# LLM backend and code-context options for an open-source, user-run PR review tool (state as of 2026-12-22)

All pages below were read on 2026-12-22. A date next to a source is its publication or effective date; a source with no date is a living page that showed none. "Policy" marks what a source says. "My reading" (under Inferences) marks interpretation, which is not legal advice. Claims marked "search summary only" were not verified on the page.

## Q1. Anthropic API: models, prices, context, caching, structured outputs, citations, CORS, and cost per review

### Takeaway
A single 50k-token analysis of a PR costs about $0.14 on Claude Sonnet 5.6 and $0.28 on Claude Opus 5.6; a session with 8 follow-up questions costs about $0.31 / $0.62 with caching and $1.15 / $2.30 without. Direct browser calls work with a special header, but not for organizations with legacy zero data retention or HIPAA readiness.

### Cited Findings
- Current lineup: Fable 5.2 ($8 input / $40 output per MTok), Opus 5.6 ($4 / $20), Sonnet 5.6 ($2 / $10), Haiku 5.5 ($0.10 / $0.50 for prompts up to 100k tokens; $0.50 / $2.50 above). All have a 1M-token context window and 128k max output. IDs: claude-fable-5-2, claude-opus-5-6, claude-sonnet-5-6, claude-haiku-5-5. Anthropic suggests Opus 5.6 for most workloads. — [Models overview](https://platform.claude.com/docs/en/models/overview)
- Cache writes cost 1.25x input (5-minute TTL) or 2x (1-hour). Cache reads are $0.20 (Opus 5.6, Fable 5.2) and $0.10 (Sonnet 5.6) per MTok. Claude 4.6 and later (except Haiku 5.5) bill the full 1M window at standard rates. Batch is 50% off. Claude 4.7 and later use a tokenizer producing about 30% more tokens than older models. — [Pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Minimum cacheable prompt is 512 tokens on Opus 5.6, Sonnet 5.6, Haiku 5.5 and Fable 5.x. Caches are isolated by organization, and by workspace on the first-party API. — [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- The API has no free tier; the minimum credit purchase is $5. — [Pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Max, Ultra and Team plans include monthly API credits ($100 Max, $200 Ultra, up to $500 pooled for Team). They cover the Claude API and Agent SDK but not Claude Code. Free, Pro and Enterprise are not eligible. — [API credits for subscribers](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers) (support article dates the start to 2026-10-07: [Help Center](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan))
- Structured outputs (`output_config.format`, JSON Schema, Zod helper) are available on all current models. JSON outputs are incompatible with Citations: the API returns a 400 error. Changing `output_config.format` invalidates the prompt cache for that conversation thread. — [Structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)
- On models later than 5.5 (so Opus 5.6 and Sonnet 5.6), output might fail to match the schema (`stop_reason: "schema_enforcement_failed"`, still billed), optional properties can be skipped, missing values can be made up, and arrays can stop after the first item when each item ends in long free text. — [Structured outputs on later models](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/later-models)
- Citations return exact passages from supplied documents that support each claim; all active models support them. — [Citations](https://platform.claude.com/docs/en/build-with-claude/citations) (search summary only)
- Browser (CORS) requests are accepted only with the header `anthropic-dangerous-direct-browser-access: true` (TypeScript SDK sets it with `dangerouslyAllowBrowser: true`). Legacy ZDR and HIPAA-ready organizations are blocked from browser calls (401), with no Console override. Anthropic advises calling from your own back end because page code exposes credentials. — [Authentication](https://platform.claude.com/docs/en/manage-claude/authentication)
- Other non-key sign-in exists: `ant auth login` (CLI sign-in) stores a short-lived workspace token that SDKs find automatically. — [Authentication](https://platform.claude.com/docs/en/manage-claude/authentication)

### Cost estimate (my arithmetic from the listed prices)
Assumptions: "500-line PR with 50k tokens of context" = 50,000 input tokens total (diff included); first call returns 4,000 output tokens (rating, effort estimate, reading order, explanations; thinking tokens count as output, so real output may be higher); session = that call plus 8 questions, each adding 500 input tokens and returning 800, with history growing; cached case writes each new increment at the 5-minute write price and never expires mid-session. No structured-output overhead, no tool-call loops.

| Model | 1 analysis, no cache | 1 analysis incl. cache write | Re-run on cached prefix | Session, no cache | Session, cached |
|---|---|---|---|---|---|
| Fable 5.2 | $0.56 | $0.66 | $0.17 | $4.60 | $1.14 |
| Opus 5.6 | $0.28 | $0.33 | $0.09 | $2.30 | $0.62 |
| Sonnet 5.6 | $0.14 | $0.17 | $0.05 | $1.15 | $0.31 |
| Haiku 5.5 (<=100k) | $0.007 | $0.008 | $0.003 | $0.06 | $0.02 |

### Inferences
- A human reading a diff often pauses more than 5 minutes, so the 1-hour TTL (2x write) is likely the better default for an interactive side panel; with 5-minute TTL real session cost will fall between the cached and uncached columns.
- Put stable content (system prompt, repo map, diff, files) first and keep one output-format setting per thread. Do the structured "rating + reading order" call as its own thread, or use strict tool use for structure, so that follow-up chat keeps its cache.
- Citations and JSON outputs cannot share a request. The tool should either use its own `file:line` fields in the schema and verify them against the diff in code, or use Citations only in the Q&A turns.
- Because schema enforcement is weaker on 5.6 models, validate every response client-side and retry; keep schema items short-field-last as the doc advises.
- A browser-only BYOK extension is technically possible for Anthropic, but enterprise ZDR users need a local helper or their own gateway (server-side clients send no Origin header).

### Gaps
- Real token counts for a 500-line PR depend on language and context strategy; measure with the token-counting endpoint.
- Rate limits for entry tiers were not read.

## Q2. Claude Agent SDK and Claude Code headless: authentication and terms

### Takeaway
Policy: a third-party tool may not offer claude.ai login or route requests through users' Free/Pro/Max credentials; it should use API keys. Users may still sign in to the unmodified Claude Code binary with their own subscription, so spawning the user's own installed `claude` is the only subscription route, and it is not explicitly blessed for a third-party review tool.

### Cited Findings
- Policy: subscription OAuth is for "ordinary use of Claude Code and other native Anthropic applications". Developers building products, including with the Agent SDK, should use API keys (Console or cloud provider). — [Claude Code legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)
- Policy (quote): "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications". The same passage bars routing requests through Free/Pro/Max/Ultra credentials on users' behalf, and collecting, storing or intermediating Claude.ai credentials or session tokens. Anthropic may enforce without notice. — [same](https://code.claude.com/docs/en/legal-and-compliance)
- Policy: this does not stop an end user signing in to the unmodified Claude Code binary with their own subscription, including where a platform hosts Claude Code. Running Claude Code inside a product requires agreeing to the Commercial Terms, not modifying the binary or removing auth methods, and not paying for or reselling usage. The names "Claude Code"/"Anthropic" may not be part of a product or feature name. — [same](https://code.claude.com/docs/en/legal-and-compliance)
- Policy: "Unless previously approved" no third-party claude.ai login or rate limits, "including agents built on the Claude Agent SDK". The SDK is under the Commercial Terms, including when used to power products for others. The SDK is a library that runs the Claude Code binary (Python, TypeScript). — [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview)
- Consumer Terms (effective 2025-10-08, older but in force) bar access "through automated or non-human means" except via an API key or where Anthropic explicitly permits it; they also bar sharing credentials. — [Consumer Terms](https://www.anthropic.com/legal/consumer-terms)
- Headless: `claude -p` supports `--output-format json|stream-json` and `--json-schema`, returns `total_cost_usd`, and works with `--resume`. `--bare` uses only `ANTHROPIC_API_KEY` or `apiKeyHelper` (or cloud credentials), not the subscription login, and the docs say it will become the default for `-p` in a future release. — [Run Claude Code programmatically](https://code.claude.com/docs/en/headless)
- Security: without `--bare`, `claude -p` runs the hooks in a project's `.claude/settings.json` and connects MCP servers in `.mcp.json`, even in an untrusted folder, with no trust dialog. — [same](https://code.claude.com/docs/en/headless)
- Billing state: a planned change (June 15, 2026) to meter Agent SDK usage separately was paused; `claude -p`, Agent SDK and third-party app usage signed in with a plan still draw from subscription limits. — [Help Center](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)
- Legal page: advertised Pro/Max limits assume ordinary, individual use of Claude Code and the Agent SDK. — [legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)
- Enforcement history (news/community, search summary only): Anthropic blocked subscription OAuth in third-party harnesses in early 2026. — [The Register, 2026-02-20](https://www.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access)

### Inferences (my reading)
- Not allowed: a "Sign in with Claude" button in the extension, copying or reusing `~/.claude` OAuth tokens, or proxying a subscription.
- Lower risk but still a gray zone: a local helper that runs the user's own unmodified `claude` CLI, under the user's own login, on the user's own machine, triggered by the user. The legal page permits end users signing in to the unmodified binary, while the developer paragraph and the Agent SDK note say developers should use API keys. The Help Center's mention of "third-party apps" drawing on plan limits adds ambiguity; it is a billing statement, not a grant of permission.
- Safest design: API key is the documented default; "use my installed agent CLI" is an optional adapter with a plain warning; ask Anthropic before advertising subscription use.
- A review tool processes untrusted PR branches. If it shells out to an agent in a checked-out PR, it must isolate configuration (hooks, `.mcp.json`), restrict tools to read-only, and prefer an empty working directory with context passed in. `--bare` isolates but drops subscription login, so the subscription path needs other isolation.

### Gaps
- No official statement was found that explicitly covers "open-source tool run locally spawns `claude -p` with the user's subscription".

## Q3. OpenAI and Google equivalents and policies

### Takeaway
OpenAI is the most open: Sign in with ChatGPT (launched 2026, preview) explicitly has a path for open-source and locally hosted apps to use the user's ChatGPT plan. Google permits running its unmodified Antigravity CLI headless or wrapped, but bars reusing its OAuth tokens elsewhere; API keys work for both vendors.

### Cited Findings
OpenAI
- Docs cover "ChatGPT plan usage for open-source and locally hosted apps"; clients register a user-defined agent at sign-in. Paid or remotely hosted apps need an interest form. Browser extensions are not mentioned. — [Plan usage for open-source apps](https://developers.openai.com/siwc/token-sharing-open-source)
- Sign in with ChatGPT lets users spend their plan on eligible AI requests in a third-party app; a client ID is requested. — [Sign in with ChatGPT](https://developers.openai.com/siwc)
- Preview limits: requests must use `store: false` and `stream: true`; `temperature`, `max_output_tokens`, `previous_response_id` (HTTP), hosted file search, Code Interpreter and hosted MCP are not supported; function/custom tools are. — [Preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)
- Codex app-server: local or open-source apps already using its auth may continue, with a suggestion to move to Sign in with ChatGPT. Quote: "App-server authentication has never been permitted for commercial or hosted services." — [App Server docs](https://learn.chatgpt.com/docs/app-server)
- An app can pass the Sign in with ChatGPT access token to a Codex app-server child process (`ACCESS_TOKEN` env var). — [Codex app-server with plan usage](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server)
- Codex can also authenticate with an API key at standard API rates; docs recommend API keys for CI and scripted use. — [Codex auth](https://developers.openai.com/codex/auth) (search summary only)
- Prices per MTok (input / cached / output): gpt-6.3-astra $8 / $0.40 / $40; gpt-6.2-sol $2 / $0.10 / $10; gpt-6.1-terra $1 / $0.05 / $5; gpt-6-luna $0.10 / $0.01 / $0.50. Above 272k input tokens, long-context rates apply to the whole request. — [OpenAI pricing](https://developers.openai.com/api/docs/pricing)
- openai-node blocks browser use unless `dangerouslyAllowBrowser: true`, warning that the key is exposed. — [openai-node README](https://raw.githubusercontent.com/openai/openai-node/master/README.md)

Google
- Antigravity Additional Terms section 6 prohibits using Antigravity credentials such as OAuth tokens outside the official runtime, using the harness as a raw model proxy, and pooling or reselling entitlements. It permits wrapping the unmodified harness, calling it as a tool from another harness, headless CLI use, MCP servers, skills and hooks. No effective date shown on the page. — [Antigravity terms](https://antigravity.google/terms)
- Gemini CLI docs: directly accessing its backing services with third-party software (example given: OpenClaw with Gemini CLI OAuth) violates terms and can suspend the account. — [gemini-cli ToS doc](https://github.com/google-gemini/gemini-cli/blob/main/docs/resources/tos-privacy.md)
- Individual (free, AI Pro/Ultra) access via Gemini CLI reportedly ended 2026-06-18 in favor of Antigravity CLI (search summary only). — [codenote.net](https://codenote.net/en/posts/gemini-cli-oss-continuity-license-risk-antigravity/)
- Gemini API paid prices per MTok (input / cached / output): gemini-4-carbon $4 / $0.20 / $20; gemini-4-neon $3 / $0.15 / $15; gemini-3.8-flash $0.75 / $0.075 / $3.75 through 2026, doubling in 2027. Several models have free tiers whose content is used to improve Google products. — [Gemini API pricing](https://aistudio.google.com/docs/pricing)

### Cost comparison (my arithmetic, same assumptions as Q1; session cached / single uncached)
gpt-6.2-sol $0.31 / $0.14; gpt-6.3-astra $1.24 / $0.56; gemini-4-neon about $0.42 / $0.21 (assumes no cache-write fee); gemini-3.8-flash about $0.12 / $0.05 at 2026 prices and $0.24 / $0.11 at 2027 prices.

### Inferences (my reading)
- For users who want to use a subscription, ChatGPT is the only one of the three with a documented sanctioned path for third-party open-source apps. It is a preview, so build it as an adapter.
- That path likely requires a local process or at least a registered client with callback URLs; whether a pure browser extension qualifies is unknown.
- For Google, the choices are a Gemini API key, or shelling out to the unmodified Antigravity CLI.

### Gaps
- Per-plan Codex/ChatGPT usage limits, and context windows of the OpenAI and Gemini models, were not verified.
- Whether a browser extension may register for Sign in with ChatGPT.

## Q4. Multi-provider layers, and whether they work in a browser extension

### Takeaway
Vercel AI SDK (TypeScript) is the natural in-extension abstraction; OpenRouter gives one-click user-owned keys through OAuth PKCE; LiteLLM is a Python server/library that does not belong inside an extension and had supply-chain compromises in 2026.

### Cited Findings
- Vercel AI SDK: `ai` 7.1.18, `@ai-sdk/anthropic` 4.0.127, Apache-2.0 (npm registry on 2026-12-22). — [npm: ai](https://registry.npmjs.org/ai/latest)
- Chrome's own developer blog shows the AI SDK used with Chrome's built-in Prompt API through the community `@browser-ai/core` provider (search summary only). — [Chrome blog](https://developer.chrome.com/blog/prompt-api-with-vercel-ai)
- OpenRouter OAuth PKCE: the app sends the user to openrouter.ai/auth and exchanges the code for a user-controlled API key billed to the user's credits; localhost callbacks on any port and a paste-the-code mode are supported; the guide says store the key server-side or in the OS keychain, never in browser storage. — [OpenRouter OAuth](https://openrouter.ai/docs/guides/overview/auth/oauth)
- OpenRouter charges a 5.5% fee ($0.80 minimum) on credit purchases; BYOK has a plan-dependent allowance (search summary only). — [OpenRouter FAQ](https://openrouter.ai/docs/faq), [BYOK announcement](https://openrouter.ai/blog/announcements/1-million-free-byok-requests-per-month/)
- OpenRouter ZDR can be enforced per account, guardrail or request (`provider.zdr: true`); some "Safety Retention" endpoints may keep prompts; under strict ZDR most Google models are unavailable (from 2026-10-18). — [OpenRouter ZDR](https://openrouter.ai/docs/guides/features/zdr)
- LiteLLM: malicious PyPI releases 1.82.7 and 1.82.8 (March 2026) stole credentials; a second malicious release, 1.107.0, was reported in October 2026 (search summary only). — [Snyk](https://snyk.io/articles/poisoned-security-scanner-backdooring-litellm), [Mend](https://www.mend.io/blog/teampcp-supply-chain-series-part-2/), [InfoQ](https://infoq.com/news/2026/03/litellm-supply-chain-attack/)
- GitHub Copilot SDK is generally available (2026-06-02): GitHub OAuth, GitHub Apps and env tokens for any Copilot subscriber including Copilot Free; BYOK for others; six languages including TypeScript. — [GitHub changelog](https://github.blog/changelog/2026-06-02-copilot-sdk-is-now-generally-available/)

### Inferences
- For an open-source extension: a small `LLMProvider` interface implemented with the AI SDK (Anthropic, OpenAI, Google, OpenRouter, OpenAI-compatible for Ollama/LM Studio) covers most users without running a server.
- OpenRouter PKCE is the easiest onboarding with no pasted key; its storage advice conflicts with extension-only storage, so document that trade-off.
- The Copilot SDK is a second sanctioned "use my subscription" route worth evaluating; it runs outside the browser (language SDKs), so it needs the local helper.

### Gaps
- I did not verify that each AI SDK provider works unmodified from an extension service worker; prototype it.
- Current Copilot SDK billing (premium request accounting) was not verified.

## Q5. Local and open-weight models for review; hardware

### Takeaway
Usable open-weight coding models need roughly 19 to 37 GB for the weights, plus context memory; I found no public benchmark of local models on code review, and review quality overall drops sharply with diff size.

### Cited Findings
- Ollama library: qwen3.6 27b is 18-19 GB and 35b is 23 GB, 256K context. — [qwen3.6](https://ollama.com/library/qwen3.6)
- Ollama library: qwen4 35b-a3b (Q4_K_M) is 37 GB, native 1M context, Apache 2.0, updated about two weeks before reading. — [qwen4](https://ollama.com/library/qwen4)
- Ollama's default context depends on VRAM: 4k under 24 GiB, 32k at 24-48 GiB, 256k at 48 GiB or more; for agents and coding tools it recommends at least 64,000 tokens. — [Ollama context length](https://docs.ollama.com/context-length) (the [FAQ](https://docs.ollama.com/faq) still says 4096 by default; the pages disagree)
- Browser extensions need `OLLAMA_ORIGINS` to include e.g. `chrome-extension://*`. Ollama also offers cloud models unless disabled (`OLLAMA_NO_CLOUD=1`). — [Ollama FAQ](https://docs.ollama.com/faq)
- An April 2026 arXiv paper (tests models now older: Claude Sonnet 4.6, Haiku 4.5, GPT-5.4 mini, MiniMax M2.7, GLM-5 Turbo): best F1 on real PRs was far below synthetic (0.066 vs 0.847), F1 fell from 0.657 for diffs under 10 lines to 0.043 over 150 lines, all models near zero on performance bugs, and the smaller Haiku beat Sonnet. The summary also gives Haiku an F1 of 0.365, evidently on a different subset than the 0.066 figure; read the paper before quoting. — [arXiv 2606.15689](https://arxiv.org/abs/2606.15689)

### Inferences
- A 50k-token review context does not fit Ollama's 4k/32k defaults; the tool must set `num_ctx` or warn, or context is silently insufficient.
- Practical local floor: about 32 GB unified memory or a 24 GB GPU for qwen3.6 27b with limited context; 48 GB+ for comfort or for qwen4.
- Local mode should chunk by file or logical group and be labeled "lower confidence"; the risk rating should also use deterministic signals (paths, size, tests, migrations) that do not depend on the model.
- "No cloud" promises need the user to disable Ollama cloud models or the tool to reject `-cloud` model tags.

### Gaps
- No review-specific benchmark of current open-weight models was found (one search of Martian's benchmark showed no open-weight rows).
- LM Studio specifics were not researched.

## Q6. MCP server, MCP Apps and agent skill form factors

### Takeaway
MCP Apps (interactive HTML in sandboxed iframes) render in Claude web/desktop, ChatGPT, VS Code Copilot, Cursor and Goose, but not in Claude Code per the official matrix. The portable way to run inside terminal agents is an agent skill or command that launches a local web UI, as Plannotator and difit do.

### Cited Findings
- MCP Apps: a tool declares a `ui://` HTML resource; the host renders it in a sandboxed iframe; the app can call server tools, send messages and update model context; it cannot access the host page. The docs name "reviewing code changes" as a fit. — [MCP Apps overview](https://modelcontextprotocol.io/extensions/apps/overview)
- Official matrix (community-maintained): MCP Apps checked for Claude web, Claude Desktop, VS Code GitHub Copilot, Goose, ChatGPT, Cursor; not checked for Claude Code; Codex is not listed. — [matrix source](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/extensions/client-matrix.mdx)
- Codex: secondary reports disagree on whether Codex surfaces render MCP Apps; the terminal UI cannot (search summary only). — [MCPJam PR](https://github.com/MCPJam/inspector/pull/4953)
- Agent Skills: a folder with `SKILL.md` plus optional scripts; open format originally from Anthropic, adopted by many agent products. — [agentskills.io](https://agentskills.io/home)

### Inferences
- An MCP App is a poor primary surface for a GitHub-page companion: it lives in a chat transcript, not beside the diff.
- A good split: core = local TypeScript engine (context gathering, rating, guide, record); surfaces = extension side panel, local web page, and a thin skill (`/review-guide <PR>`) that launches it. In the skill form, the host agent is the LLM and the tool needs no credential at all, which sidesteps the subscription-auth problem. This last point is my design reading, not a vendor statement.
- An MCP server exposing "get PR context / save guide / record understanding" tools can be added cheaply later.

### Gaps
- Size and display-mode limits of MCP Apps per host were not read.

## Q7. Repository context from a browser extension

### Takeaway
The GitHub API gets changed files and individual file contents easily, but code search is weak (default branch only, files under 384 KB, 10 requests per minute). Cross-file context of the PR head needs an in-extension index or a local clone through a native messaging helper.

### Cited Findings
- REST code search: requires auth, 10 requests per minute, default branch only, files under 384 KB. — [GitHub search API](https://docs.github.com/en/rest/search/search)
- PR files endpoint returns at most 3,000 files, 100 per page, each with a `patch`. — [Pulls API](https://docs.github.com/en/rest/pulls/pulls)
- Contents API: full support up to 1 MB, raw media type for 1-100 MB, unsupported above; directories cap at 1,000 entries (use Git Trees). — [Contents API](https://docs.github.com/en/rest/repos/contents)
- Native messaging: Chrome starts a registered local host and exchanges JSON over stdio; host-to-Chrome messages are capped at 1 MB (64 MiB the other way); the user must install a host manifest; content scripts must go through the service worker. — [Chrome native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)
- tree-sitter in MV3: WASM needs `'wasm-unsafe-eval'` in the extension_pages CSP; files must be bundled; content scripts are bound by the page's CSP (forum and docs guidance, search summary only). `web-tree-sitter` is at 0.27.3, MIT. — [Chrome CSP docs](https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy), [npm](https://registry.npmjs.org/web-tree-sitter/latest)
- Aider's repo map: key symbols and signatures ranked by a graph algorithm over file dependencies, within a token budget (default 1k). — [Aider repo map](https://aider.chat/docs/repomap.html); built with tree-sitter — [Aider blog, 2023-10-22, older](https://aider.chat/2023/10/22/repomap.html)
- Cursor Bugbot moved to a fully agentic design (fall 2025) that pulls context at run time; resolution rate rose from 52% to over 70% across 40 experiments, and the post credits the agentic switch with the largest gains without isolating a number. Vendor claim. — [Cursor, 2026-01-15](https://cursor.com/blog/building-bugbot)
- Greptile pre-builds a repository graph and queries callers, imports and similar functions; no measured effect on the page. — [Greptile docs](https://www.greptile.com/docs/how-greptile-works/graph-based-codebase-context)
- CodeRabbit clones the repo into a sandbox, builds a code graph, and pulls linked issues and past PRs; no measured effect. — [CodeRabbit, 2025-07-17, older](https://www.coderabbit.ai/blog/context-engineering-ai-code-reviews)
- Research: structural and semantic retrieval are complementary and rankings flip across context budgets (general coding-agent retrieval, not review; search summary only). — [Agent Retrieval Bench](https://arxiv.org/pdf/2607.24882)

### Inferences
- Tiering: (0) diff + full changed files + PR description + linked issue via API, no install; (1) add tree-sitter symbol extraction and on-demand file fetch as a tool the model can call; (2) optional local helper with a clone, grep, repo map, LSP/SCIP. Skip embeddings at first.
- On-demand retrieval (let the model ask for files) fits a browser better than pre-indexing.
- For an early-career audience, show which files the model actually read, so claims about "callers" can be checked.

### Gaps
- SCIP/LSP index options and embeddings cost were not researched.
- No controlled, review-specific study isolating the effect of retrieval method was found.
- Linear's review pages: what code context Linear exposes was out of this lane.

## Q8. Privacy, retention, and enterprise limits

### Takeaway
On commercial API terms none of the three train on paid data by default, but all keep some logs; zero retention needs approval. Consumer subscriptions and free tiers have materially weaker terms, and the tool should show which regime the chosen backend falls under.

### Cited Findings
- Anthropic commercial (API, Team, Enterprise): 30-day standard retention, no training on code unless opted in; consumer (Free/Pro/Max/Ultra): training is a user choice, retention 5 years if allowed, else 30 days. — [Claude Code data usage](https://code.claude.com/docs/en/data-usage)
- Anthropic "Covered Models" (Fable 5.x, Mythos 5.x, Opus 5.6) require 30-day retention unless the organization qualifies for zero retention with them; otherwise requests return 400. Sonnet 5.6 is not on the list. ZDR is per organization and arranged with the account team. Prompt caching and Citations are ZDR-eligible; structured outputs qualified; Batch is not. — [API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)
- OpenAI API: no training unless opted in; abuse-monitoring logs up to 30 days; Responses data kept at least 30 days when `store` is true; ZDR and Modified Abuse Monitoring need prior approval. — [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data)
- Gemini API unpaid: content used to improve products and may be read by human reviewers; terms say not to submit sensitive or confidential information. Paid: not used for improvement; logged for a limited time for abuse and legal purposes. EEA/Switzerland/UK get paid data terms even on unpaid use, and clients offered to users there must use paid services. — [Gemini API terms](https://aistudio.google.com/docs/terms)
- What companies restrict (vendor/practitioner material, search summary only): approved-tool lists, source code blocked by default, company-held keys rather than personal accounts. No independent 2026 survey quantifying bans was found. — [Kaspersky](https://www.kaspersky.com/blog/shadow-ai-3-policies/54252/), [Flexera](https://www.flexera.com/blog/ai/enterprise-ai-governance-guide/)

### Inferences
- Needed features: configurable base URL (company gateway, Bedrock/Vertex/Foundry), a local-only mode, per-repo allowlist, path exclusions and secret redaction before any send, a visible "what will be sent, to whom" preview, and no project-run server or telemetry by default.
- Default model choice interacts with ZDR: an org under Anthropic legacy ZDR may be unable to use Opus 5.6, and cannot call from the browser at all.
- Store the learning/understanding record locally; it is personal performance data.

### Gaps
- Anthropic privacy-center retention pages were not read directly.

## Q9. What comparable open-source projects chose

### Takeaway
Server-style review bots (PR-Agent, Kodus) use bring-your-own API keys with many providers; local developer tools (Plannotator, difit) have no login of their own and delegate to the user's `gh` CLI and already-authenticated agent CLIs.

### Cited Findings
- PR-Agent: MIT, community-owned after Qodo donated it; OpenAI, Claude, Gemini, DeepSeek, Mistral, plus anything via LiteLLM including OpenRouter and Ollama; API keys; uses a "PR Compression" strategy for large PRs. — [PR-Agent](https://github.com/The-PR-Agent/pr-agent)
- Kodus: AGPLv3 badge with a separate enterprise license; BYOK for OpenAI, Anthropic, Google, Vertex, Novita, OpenAI-compatible; no markup on LLM cost; self-host via Docker; paid team tier. — [Kodus](https://github.com/kodustech/kodus-ai)
- difit: local web viewer for diffs; `--pr` uses `gh pr diff` (auth via `gh` or a GitHub token); no LLM calls described, comments are copied out as agent prompts; ships agent skills. — [difit](https://github.com/yoshiko-pg/difit)
- Plannotator: Apache-2.0 or MIT; local server plus browser UI; reviews GitHub PRs and GitLab MRs; hooks/commands into coding agents. — [README](https://raw.githubusercontent.com/backnotprop/plannotator/main/README.md)
- Plannotator's AI features run on locally installed, already-authenticated CLIs (Claude Code, Codex, Cursor CLI, OpenCode, Pi, Copilot CLI). It has "Guided Review" (ordered sections with summaries and live diffs, saved, with section completion) and "Ask AI" for selected lines. — [Agent reviews](https://docs.plannotator.ai/open-source/workflows/agent-reviews)

### Inferences
- Plannotator is the closest existing overlap (guided reading order, ask-about-lines, local agents). Differentiation should be on importance/effort rating, learning support, the understanding record, and sitting on the GitHub/Linear page. Study it before building.
- Its use of agent CLIs shows the pattern is common in open source; that is not evidence that vendor terms permit it.
- Suggested backend order: (1) BYOK API or OpenRouter from the extension; (2) OpenAI-compatible local endpoint; (3) optional local helper offering clone context and user-installed agent CLIs; (4) Sign in with ChatGPT when the preview fits.

### Gaps
- Licenses and backends of other guided-review tools (and Plannotator's exact CLI flags for Claude) were not checked.
