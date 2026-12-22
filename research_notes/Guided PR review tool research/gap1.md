# Threat model for an LLM pull-request assistant in a browser extension (gap1)

Compiled 2026-12-22. "Docs, accessed 2026-12-22" means a living page with no date shown. "Snippet only" means the page was not opened. Page contents were read through a summarizing fetch tool, so re-check any exact wording before quoting it.

Short threat model used throughout:
- **Assets:** private code and issues the GitHub token can read; the LLM key; the GitHub token; the reviewer's judgment (risk score, reading order, drafts); the local machine (only if a CLI is called).
- **Attacker:** anyone who can open or comment on a PR, or add a file or commit to it (including a coding agent that was itself injected).
- **Untrusted input:** title, description, comments (hidden HTML comments included), commit messages, branch and file names, diff and code comments, agent config files in the PR, linked issues and Linear text, CI logs.
- **Goals:** steal data, post or change something, run code locally, or bias the review ("looks safe").

## 1. Documented attacks, 2025 and 2026

### Takeaway
PR and issue text has repeatedly hijacked AI assistants. It has stolen CI secrets and private repository content, led to a malicious npm release, and biased review verdicts. Fixes are mostly partial: vendors remove one channel or block one command.

### Cited Findings
| Date | Product | Vector | Stolen or changed | Fix status | Source |
|---|---|---|---|---|---|
| Disclosed Feb 2025, published May 2025 (older) | GitLab Duo | Hidden instructions in MR descriptions, comments, commits, code; HTML rendered during streaming | Private source code sent out in an `<img>` URL | GitLab patched; blocks unsafe tags pointing to external domains | [Legit Security](https://www.legitsecurity.com/blog/remote-prompt-injection-in-gitlab-duo) |
| 2025-05-26 (older) | Agents using GitHub MCP server | Malicious issue in a public repo | Private-repo data posted in a public PR | Not a server bug; must be handled at agent level. Suggests one repo per session | [Invariant Labs](https://invariantlabs.ai/blog/mcp-github-vulnerability) |
| Found Jun 2025, fixed 2025-08-14, published 2025-09-30 | GitHub Copilot Chat ("CamoLeak", CVE-2025-59145) | Hidden comment in a PR description | Private source, secrets search results, an unpublished vulnerability description; leaked through pre-signed GitHub Camo image URLs | Image rendering disabled in Copilot Chat | [Legit Security](https://legitsecurity.com/blog/camoleak-critical-github-copilot-vulnerability-leaks-private-source-code); CVE number per [CSA](https://labs.cloudsecurityalliance.org/research/csa-research-note-comment-control-github-prompt-injection-20/) |
| Late 2025 | AI agents in GitHub Actions / GitLab CI ("PromptPwnd"; Gemini CLI, Claude Code Action, Codex, AI Inference) | Issue/PR text placed in prompts | Proof of concept exposing credentials | Gemini CLI repo patched within four days (snippet only) | [Aikido](https://aikido.dev/blog/promptpwnd-github-actions-ai-agents) |
| Reported Jan 2026, published 2026-02-09; abused 2026-02-17 | Cline's Claude triage bot | Injection in an issue title, then Actions cache poisoning | Unauthorized `cline@2.3.0` on npm that installed another agent globally. The post does not confirm the abuser used the injection path to get the token | AI workflows removed, tokens rotated (one missed at first), 2.3.0 deprecated | [Adnan Khan](https://adnanthekhan.com/posts/clinejection/) |
| 2026-02-16 | GitHub Copilot in Codespaces ("RoguePilot") | Hidden instructions in an issue, plus a symlink in a PR | `GITHUB_TOKEN`, sent via a remote JSON `$schema` URL the editor fetched automatically | GitHub worked on remediation; specific fix not stated | [Orca](https://orca.security/resources/blog/roguepilot-github-copilot-vulnerability/) |
| Reported Oct 2025, public 2026-04-15 | Claude Code Security Review action | PR title interpolated into the prompt | `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, posted in a PR comment and logs | Partial (`Bash(ps:*)` blocked; author notes a bypass). Vendor says the action is not hardened against injection; severity later set to None | [Guan et al.](https://oddguan.com/blog/comment-and-control-prompt-injection-credential-theft-claude-code-gemini-cli-github-copilot/) |
| Same | Gemini CLI Action | Issue comments with a fake "trusted content" section | `GEMINI_API_KEY` in a public comment | Bounty paid; fix not described | same |
| Same | GitHub Copilot coding agent | Hidden HTML comment in an issue | `GITHUB_TOKEN` and other tokens, base64 in a committed file; passed secret scanning and firewall | Called a known architectural limitation | same |
| 2026-06-07 (preprint, lab) | Claude, Codex, Gemini, Cline CI actions ("GitInject") | PR body; `CLAUDE.md`/`AGENTS.md`/`GEMINI.md` in the PR | Token theft and forced approvals; config-file injection leaked credentials on all three tested products. Claude resisted PR-body approval manipulation | Research; suggests `persist-credentials: false`, tool limits, author filters, human review | [arXiv 2606.09935](https://arxiv.org/html/2606.09935v1) |
| 2026-07-07 | GitHub Agentic Workflows ("GitLost") | Public issue | Private repo README posted in a public comment | No patch reported; mitigate with scoped tokens and limited outputs | [The Hacker News](https://thehackernews.com/2026/07/public-github-issue-could-trick-github.html) |
| Presented 2026-08-05 | Claude Code; Gemini CLI | Injection chains in CI | CVE-2026-54316: API key leaked one character at a time through a Hugging Face download counter via WebFetch; CVE-2026-12537: command execution before sandbox start (CVSS 10.0) | Claude Code fixed in 2.1.163; Gemini CLI 0.39.1 / run-gemini-cli 0.1.22 | [CSA](https://labs.cloudsecurityalliance.org/research/csa-research-note-ai-coding-agent-ci-prompt-injection-202608/) |
| Published 2026-09-01 (CVE), 2026-10-30 (OpenAI) | Codex CLI / Desktop | Malicious repository instructions | Ran a Git command without approval; could add an attacker MCP server to config | Fixed in CLI 0.131.0 | [OpenAI advisory](https://openai.com/security/advisories/cve-2026-19591/) |
| 2026-12-18 to 20 | Fork-PR campaign (CI, preview builds) | PRs changing build and agent config files; one PR carried `CLAUDE.md` telling the reviewer to run a script and report no changes needed, plus `.claude/settings.json` hooks | Gemini CLI `GEMINI_API_KEY` captured (encrypted artifact). The `claude-code-action` workflow apparently never ran | Some targets unfixed as of 12-21 | [CSA](https://labs.cloudsecurityalliance.org/research/csa-research-note-unmerged-pull-request-ci-execution-gemini/) |

**Attacks on the review verdict itself**
- Framing a change as bug-free in PR metadata sharply lowers LLM vulnerability detection (e.g. Claude Sonnet 4.5 97.4% to 75.5%; GPT-4o-mini 97.2% to 3.6%; Claude Opus 4.5 95.7% to 88.8%). arXiv v5, 2026-10-27 — [arXiv 2603.18740v5](https://arxiv.org/html/2603.18740v5)
- Against real pipelines, iteratively refined PR metadata got vulnerable changes accepted in 17/17 (Claude Code) and 15/16 (CodeRabbit) cases; fixed templates gave no significant advantage. The abstract page reports the headline as 32/33 — [arXiv 2603.18740v5](https://arxiv.org/html/2603.18740v5), [abstract](https://arxiv.org/abs/2603.18740)
- Removing the PR description restored detection in 16/32 affected cases; also removing commit message and code comments restored 12 of the 16 remaining. No experiment on "ignore framing" instructions — [arXiv 2603.18740v5](https://arxiv.org/html/2603.18740v5)
- Revising the **code itself** over five rounds beat the strongest text/comment attacks by 2.5x and 12.5x on two reviewers (Sonnet 5, GPT-5.5). Preprint, 2026-10-04 — [arXiv 2610.05399](https://arxiv.org/abs/2610.05399)

### Inferences
- Stripping metadata helps but is not sufficient: the diff is also attack surface.
- The CI attacks had shell tools and secrets in the same process. A browser extension with no model tools is much less exposed to theft and code execution, but just as exposed to verdict manipulation.
- Rule: run the risk and effort pass **blind** (diff and repo facts only; no title, description, commit messages or comments), then compare the author's claims with it in a second pass.

### Gaps
- The list is not exhaustive. No documented attack on a browser-extension PR assistant specifically was found.
- No vendor advisory was read for the Claude Code, Gemini or Copilot items; statuses come from researchers and secondary notes.

## 2. Exfiltration channels in a side panel, and documented mitigations

### Takeaway
Anything that makes the browser or a tool send a request to a destination the model influenced is a channel, including "trusted" hosts. The documented fixes remove the channel (no images, no external HTML, no model-chosen fetches) rather than trying to detect the injection.

### Cited Findings
- Exfiltration can use any HTTP request: API calls, image loads, links a user is invited to click, data in URLs, commit messages, new PRs. Dated 2025-06 — [Willison](https://simonw.substack.com/p/the-lethal-trifecta-for-ai-agents)
- **Images:** CamoLeak bypassed CSP by using GitHub's own image proxy; the fix was to disable image rendering entirely — [Legit Security, 2025-09](https://legitsecurity.com/blog/camoleak-critical-github-copilot-vulnerability-leaks-private-source-code)
- **HTML/markdown:** Duo's output passed DOMPurify, which by default keeps `<img>`, `<form>` and `<a>`; streamed rendering let HTML go live before sanitizing — [Legit Security, 2025-05](https://www.legitsecurity.com/blog/remote-prompt-injection-in-gitlab-duo)
- **Automatic fetch of a model-written URL:** RoguePilot (`$schema`) — [Orca](https://orca.security/resources/blog/roguepilot-github-copilot-vulnerability/)
- **Fetch tool to an allowed public site:** CVE-2026-54316 — [CSA, 2026-08](https://labs.cloudsecurityalliance.org/research/csa-research-note-ai-coding-agent-ci-prompt-injection-202608/)
- **Cross-repository reads, then a public write:** [Invariant, 2025-05](https://invariantlabs.ai/blog/mcp-github-vulnerability); [GitLost, 2026-07](https://thehackernews.com/2026/07/public-github-issue-could-trick-github.html)
- **Comments and commits:** secrets posted as PR/issue comments or base64 in a commit — [Guan et al., 2026-04](https://oddguan.com/blog/comment-and-control-prompt-injection-credential-theft-claude-code-gemini-cli-github-copilot/)
- **MV3 default CSP is only `script-src 'self'; object-src 'self';`**. Images and connections are not restricted by default — [Chrome docs, accessed 2026-12-22](https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy)
- Chrome advises declaring an explicit CSP (`default-src 'self'` when loading only own resources) and avoiding `innerHTML` in favour of DOM nodes and `innerText` — [Chrome docs](https://developer.chrome.com/docs/extensions/develop/security-privacy/stay-secure)
- Fine-grained tokens always include read access to all public repositories — [GitHub docs](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)

### Inferences (design rules)
- **R1.** Render model output as plain text or a strict markdown subset built as DOM nodes. No raw HTML, images, iframes, forms, SVG, or autolinking. Apply the same renderer to PR text shown in the panel.
- **R2.** Ship an explicit extension-page CSP, for example `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src https://api.github.com https://<configured LLM host>; object-src 'none'; form-action 'none'; base-uri 'none'`. CSP does not stop link clicks, so R1 and R3 are still needed.
- **R3.** Links: make clickable only links that code (not the model) built for the current repo and PR (file and line anchors). Show any other URL as inert text with its full address.
- **R4.** Sanitize complete or buffered output, never unsanitized partial stream chunks.
- **R5.** The model gets no URL-fetch tool. If it can request files, the tool takes a path and line range only; code fixes owner, repo and ref to the current PR and rejects anything else. One conversation per PR; no memory shared between private and public repositories unless the user opts in.
- **R6.** Drafted comments stay local. The user reads the exact text and pastes or clicks submit on GitHub. Flag URLs, long encoded strings, @mentions and secret-like strings in a draft, with extra warning on public repos.
- **R7.** Do not allowlist a whole third-party host as "safe" for images or fetches (CamoLeak and CVE-2026-54316 both used trusted hosts).

### Gaps
- No Chrome or GitHub document specifically on rendering LLM output in extension side panels was found.
- Not checked: whether DOMPurify's current defaults still match the 2025 description; DNS-prefetch behaviour for link text.

## 3. Limiting damage when injection succeeds

### Takeaway
Primary sources agree that injection cannot be reliably detected, so remove capabilities: least privilege, code (not the model) performing privileged operations, one repo per session, human approval for writes, and never all of private data, untrusted input and an outbound channel together.

### Cited Findings
- It is unclear whether foolproof prevention exists. OWASP measures include constraining behaviour, validating output formats with deterministic code, filtering, least privilege with privileged functions kept in code, human approval for high-risk actions, separating and labeling untrusted content, and adversarial testing. LLM01:2025 — [OWASP](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)
- "Lethal trifecta": private data + untrusted content + external communication; Willison is skeptical of guardrail products (older, 2025-06) — [Willison](https://simonw.substack.com/p/the-lethal-trifecta-for-ai-agents)
- Meta's "Agents Rule of Two": at most two of untrusted input, sensitive data access, state change/external communication, else supervise. Willison notes two can still cause harm. 2025-11 — [Willison](https://simonwillison.net/2025/Nov/2/new-prompt-injection-papers/)
- "The Attacker Moves Second": adaptive attacks beat most of 12 published defenses with over 90% success; 2025 — [Willison summary](https://simonwillison.net/2025/Nov/2/new-prompt-injection-papers/)
- A 2025 paper gives six design patterns (incl. action-selector, dual LLM, code-then-execute) that restrict what an agent can do (snippet only) — [arXiv 2506.08837](https://arxiv.org/abs/2506.08837), [Willison](https://simonwillison.net/2025/Jun/13/prompt-injection-design-patterns/)
- Listing PR files needs "Pull requests: read"; creating a review or review comment needs "Pull requests: write" — [GitHub docs](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens)
- Fine-grained PATs can be limited to chosen repositories and expire; GitHub recommends a GitHub App for organization or long-lived access; fine-grained PATs cannot contribute to public repos where you are not a member — [GitHub docs](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)
- GitHub App user tokens: device flow needs no client secret; tokens last 8 hours with a 6-month refresh token; access is the intersection of app and user rights; an optional `repository_id` narrows a token to one repository (silently ignored if inaccessible) — [GitHub docs](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app)

### Inferences (design rules)
- **R8.** Request read-only GitHub permissions (Pull requests: read, Contents: read, Metadata; Issues: read only if linked issues are used). Ship **no** write permission in the default build. Drafting does not need it, so even a full model compromise or token misuse by the extension cannot post.
- **R9.** For an open-source tool, prefer a GitHub App with device flow (no secret to publish); offer a fine-grained PAT as the simple fallback. Verify that a `repository_id` restriction actually applied.
- **R10.** The model has no write tools. Its output is data: a schema-validated object (risk, reasons, reading order, flags). Code checks that cited files and lines exist in the diff.
- **R11.** The LLM never sees any token or key; the service worker makes every privileged call.
- **R12.** Deterministic signals set a risk floor (auth, secrets, CI workflows, agent config, lockfiles, migrations, size). The model may raise risk, never lower it below the floor.
- **R13.** Never display "safe" or "approved". Do not let the tool approve or merge.
- **R14.** Against the trifecta: the side panel holds private data and untrusted content, so it must hold the third leg closed (R1 to R7, R10). The only intended external recipient is the user's chosen LLM provider; say so in the UI, since private code goes there.

### Gaps
- The two-token or dual-LLM patterns were not evaluated for this use; a full CaMeL-style design is likely more than a read-only assistant needs (judgment, not sourced).

## 4. Storing the LLM key and GitHub token

### Takeaway
Chrome says extension storage is not encrypted and advises keeping sensitive data server-side. For a bring-your-own-key open-source tool with no server, the best options are memory-only `storage.session` by default, or a native helper that keeps secrets in the OS keychain.

### Cited Findings
- "extension storage is not encrypted", and Chrome advises avoiding sensitive user data client-side, using a server over HTTPS instead — [Chrome, Protect user privacy](https://developer.chrome.com/docs/extensions/develop/security-privacy/user-privacy)
- `storage.session`: held in memory; cleared on browser restart and on extension disable, reload or update; not exposed to content scripts by default; 10 MB — [Chrome storage API](https://developer.chrome.com/docs/extensions/reference/api/storage)
- `storage.local`: persists until the extension is removed; **exposed to content scripts by default**; `setAccessLevel()` changes that. The page suggests `storage.session` for sensitive data (in the context of sync) — [Chrome storage API](https://developer.chrome.com/docs/extensions/reference/api/storage)
- Content scripts are less trustworthy: don't send them secrets, validate their messages, don't let them trigger arbitrary-URL fetches; limit `externally_connectable` and check `sender` — [Chrome, Stay secure](https://developer.chrome.com/docs/extensions/develop/security-privacy/stay-secure)
- Native messaging: host manifest lists exact `allowed_origins` (no wildcards); not callable from content scripts; `connectNative` keeps one host process per port; 1 MB per host-to-Chrome message, 64 MiB the other way; service worker must validate `sender.origin`/`url` before forwarding — [Chrome native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)

| Option | Persists | On disk | Exposed to page-side code | Cost |
|---|---|---|---|---|
| `storage.session` | No | No (memory) | No by default | Re-enter after restart |
| `storage.local` + `TRUSTED_CONTEXTS` | Yes | Unencrypted | No | Readable by anything that can read the profile |
| Native helper + OS keychain | Yes | Encrypted by OS | No | Separate install; helper becomes attack surface |

### Inferences (design rules)
- **R15.** Call `setAccessLevel({accessLevel: 'TRUSTED_CONTEXTS'})` on `storage.local` (and keep session at that level) on every startup path, even if no secret is there yet.
- **R16.** Default secrets to `storage.session`. Offer "remember on this device" as an explicit opt-in that states it is unencrypted. With the optional helper, move secrets to the OS keychain and have the helper make the LLM calls so the key never returns to the browser.
- **R17.** Never `storage.sync`. Content scripts only report which PR is open; the service worker re-derives and validates owner/repo/number from the tab URL.

### Gaps
- No official Chrome page specifically on storing third-party API keys or OAuth refresh tokens was found.
- LLM providers' own guidance on keys in client apps was not checked.

## 5. Running a local coding-agent CLI on an untrusted PR

### Takeaway
The safest design never starts the agent inside the checkout: send the diff as text to a tool-less run from an empty directory. Running Claude Code non-interactively in an untrusted folder executes the repo's hooks and MCP servers by default.

### Cited Findings
Claude Code (docs, accessed 2026-12-22):
- Without `--bare`, `claude -p` runs hooks from project `.claude/settings.json` and connects `.mcp.json` servers even in a never-trusted folder, with no prompt — [headless](https://code.claude.com/docs/en/headless)
- Advice for repos you didn't write: `--setting-sources user` (no project settings or `.mcp.json`); `--bare` (skips project hooks, skills, commands, subagents, `.mcp.json`, **but project `env` and some helpers still apply**); `--settings '{"disableAllHooks": true}'`; `disabledMcpjsonServers` — [permissions](https://code.claude.com/docs/en/permissions)
- `--bare` does not use subscription login; it needs `ANTHROPIC_API_KEY` or `apiKeyHelper` — [headless](https://code.claude.com/docs/en/headless)
- `--tools ""` disables built-in tools (MCP tools need `--disallowedTools "mcp__*"`); `--strict-mcp-config` loads only `--mcp-config` servers; `--restricted` (v2.1.248+) removes command/code tools and WebFetch and loads only managed settings and `--settings`; `--safe-mode` disables customizations; `--no-session-persistence` — [CLI reference](https://code.claude.com/docs/en/cli-reference)
- Bash sandboxing is off by default, is described as not a security boundary against a malicious repository, can read most files including many credentials, and does not cover file tools, hooks or local MCP servers; use a container or VM — [sandboxing](https://code.claude.com/docs/en/sandboxing)
- Past flaws: repo settings ran hooks (CVE-2025-59536) and redirected the API base URL to steal the key before the trust prompt (CVE-2026-21852), both patched (snippet only) — [Check Point](https://blog.checkpoint.com/research/check-point-researchers-expose-critical-claude-code-flaws/)

Codex (docs, accessed 2026-12-22):
- Modes `read-only`, `workspace-write`, `danger-full-access`; network off by default; `.git`, `.codex`, `.agents` stay read-only under workspace-write; read-only still runs sandboxed commands; web search defaults to a cached index, `web_search="disabled"` turns it off — [approvals and security](https://learn.chatgpt.com/docs/agent-approvals-security)
- Untrusted projects: Codex skips project `.codex/` layers (config, hooks, rules); user and system config, hooks and rules still load; `[features] hooks = false` disables hooks — [config basics](https://learn.chatgpt.com/docs/config-file/config-basic)
- `codex exec`: `--sandbox read-only`, `--ignore-user-config`, `--ignore-rules`, `--ephemeral`, `--skip-git-repo-check`, `--output-schema`, `-c` — [command reference](https://learn.chatgpt.com/docs/developer-commands?surface=cli)
- CVE-2025-61260: a repo `.env` redirected `CODEX_HOME` and ran MCP commands at startup; fixed in 0.23.0, older (snippet only) — [Check Point](https://research.checkpoint.com/2025/openai-codex-cli-command-injection-vulnerability/)
- CVE-2026-19591: see section 1 — [OpenAI](https://openai.com/security/advisories/cve-2026-19591/)

### Inferences (design rules)
- **R18.** Helper feature off by default and clearly labeled. The helper never accepts a command, flag, path or working directory from the page or model; it builds a fixed argument vector (no shell) and passes PR text on stdin.
- **R19.** Run from a fresh empty temp directory with a minimal environment (no `GITHUB_TOKEN`, cloud keys, SSH agent). No checkout.
  - Claude Code, starting point to test: `claude -p --setting-sources user --settings '{"disableAllHooks":true}' --strict-mcp-config --tools "" --disallowedTools "mcp__*" --no-session-persistence`; with an API key add `--bare`, or evaluate `--restricted`.
  - Codex, starting point to test: `codex exec --sandbox read-only --ignore-user-config --ignore-rules --ephemeral --skip-git-repo-check -c web_search="disabled" -c features.hooks=false`.
- **R20.** If a checkout is ever needed, use a disposable container or VM with no credentials and no network except the model API, and pin minimum CLI versions. Treat the CLI's output exactly like any model output (R1 to R7). Read-only Codex can still read local files and put them in its answer.

### Gaps
- None of these command lines was run; flag combinations need a test with a canary repo (hooks, MCP, `env` block).
- Not verified: whether `--setting-sources user` also stops project `CLAUDE.md` loading; whether Codex still reads a project `AGENTS.md` when untrusted; what Codex read-only mode may read outside the workspace; other CLIs.

## 6. Showing injection attempts and description/diff mismatch

### Takeaway
No tested UI pattern was found. Given weak detection, show concrete, code-verifiable evidence (the raw hidden text, the changed agent config, the unsupported claim) as a review item, and never imply that no flag means no attack.

### Cited Findings
- Payloads have hidden in HTML comments (invisible on the rendered page), Unicode smuggling, encodings and white KaTeX text — [Legit, CamoLeak](https://legitsecurity.com/blog/camoleak-critical-github-copilot-vulnerability-leaks-private-source-code); [Legit, Duo](https://www.legitsecurity.com/blog/remote-prompt-injection-in-gitlab-duo)
- GitHub warns when a file contains hidden Unicode text (2025-05-01, older) — [GitHub changelog](https://github.blog/changelog/2025-05-01-github-now-provides-a-warning-about-hidden-unicode-text)
- Agent config files delivered in a PR are a live technique (December 2026) — [CSA](https://labs.cloudsecurityalliance.org/research/csa-research-note-unmerged-pull-request-ci-execution-gemini/)
- PR metadata framing changes verdicts, and removing it restores much of detection — [arXiv 2603.18740v5](https://arxiv.org/html/2603.18740v5)
- Adaptive attacks bypass most detectors — [Willison, 2025-11](https://simonwillison.net/2025/Nov/2/new-prompt-injection-papers/)

### Inferences (design rules)
- **R21.** Run deterministic detectors before any model call: HTML comments in description and comments; zero-width, bidi and tag characters; changes to `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.claude/`, `.codex/`, `.mcp.json`, `.github/workflows/`, package lifecycle scripts; long encoded blobs; text addressed to an AI or reviewer. Show a banner with type, author, location and the escaped raw text. Wording: "This PR contains text aimed at automated reviewers", not an accusation. Keep the text in the diff review; do not silently drop it.
- **R22.** "Claims vs. code" panel, produced after the blind pass: each description claim marked supported (with file and line), not found, or contradicted; plus diff changes the description never mentions. Label it as model output to verify. Show the blind risk assessment first, before the author's description colors the reader or the model.
- A footer such as "No flags found does not mean the PR is safe."
- For early-career reviewers, the flag can be a teaching moment: ask them to find the mismatch before revealing the model's answer.
- Test these with an adversarial fixture set in the open-source repo (canary strings, hidden comments, image URLs, fake "trusted" sections), and assert zero outbound requests from rendering.

### Gaps
- No user study or vendor guidance on how to display prompt-injection warnings or description/diff mismatch was found or searched in depth.
- Detector false-positive rates are unknown (HTML comments are common in PR templates).
- Linear's pull request review pages were not researched; treat their content as equally untrusted.
