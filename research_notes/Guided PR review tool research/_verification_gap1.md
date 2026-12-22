# Verification: gap1 (threat model)

Checked 2026-12-22. All 17 claims: confirmed. Notes add limits to keep when citing.

- gap1-1: confirmed. Found June 2025, published 2025-09-30, fixed by 2025-08-14 by disabling image rendering in Copilot Chat. https://legitsecurity.com/blog/camoleak-critical-github-copilot-vulnerability-leaks-private-source-code
- gap1-2: confirmed. Limits: the 17/17 and 15/16 are cumulative over iterations, and 4 of those 32 were also approved with no manipulation (1 Claude Code, 3 CodeRabbit). https://arxiv.org/html/2603.18740v5
- gap1-3: confirmed. Renames since: "Copilot coding agent" is now "Copilot cloud agent" (https://github.blog/changelog/2026-04-01-research-plan-and-code-with-copilot-cloud-agent). Gemini CLI stopped serving free and Google AI Pro/Ultra users on 2026-06-18; enterprise and paid API keys continue (https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/). https://oddguan.com/blog/comment-and-control-prompt-injection-credential-theft-claude-code-gemini-cli-github-copilot/
- gap1-4: confirmed. The default is `script-src 'self'; object-src 'self';`. That images and connections are unrestricted follows from CSP (no `default-src`, `img-src` or `connect-src`); the page does not say it in those words. https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy
- gap1-5: confirmed. https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens
- gap1-6: confirmed. The 8-hour expiry is the default. https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
- gap1-7: confirmed. Older source: the page is marked "Last updated 2018-03-18". https://developer.chrome.com/docs/extensions/develop/security-privacy/user-privacy
- gap1-8: confirmed. `storage.session` is also cleared on extension disable and update. https://developer.chrome.com/docs/extensions/reference/api/storage
- gap1-9: confirmed. The project `env` block and helpers such as `apiKeyHelper` are used too; project `permissions.allow` rules are not. https://code.claude.com/docs/en/headless and https://code.claude.com/docs/en/permissions
- gap1-10: confirmed. Add: since v2.1.341 the sandbox hides SSH, AWS, GCP, Azure and some other credential locations by default (some Desktop sessions excepted). npm, GitHub CLI, Git HTTPS, Docker, Kubernetes, environment variables and the macOS Keychain are not covered. https://code.claude.com/docs/en/sandboxing and https://code.claude.com/docs/en/sandbox-reference
- gap1-11: confirmed. `hooks` is a stable feature flag, default true. https://learn.chatgpt.com/docs/config-file/config-basic
- gap1-12: confirmed. The author's update says another actor used his PoC against Cline to get the publish credentials; his timeline words the 2.3.0 link as "presumably". The token fact is from Cline's own correction, quoted in the post. The research note's line that the post does not confirm the injection path should say this instead. https://adnanthekhan.com/posts/clinejection/
- gap1-13: confirmed. One repository per session is given as an example policy under least-privilege controls. https://invariantlabs.ai/blog/mcp-github-vulnerability
- gap1-14: confirmed. The CSA note is dated 2026-12-22 and summarizes StepSecurity, SafeDep and The Hacker News. https://labs.cloudsecurityalliance.org/research/csa-research-note-unmerged-pull-request-ci-execution-gemini/
- gap1-15: confirmed. https://genai.owasp.org/llmrisk/llm01-prompt-injection/
- gap1-16: confirmed. Published 2025-05-20. https://www.legitsecurity.com/blog/remote-prompt-injection-in-gitlab-duo
- gap1-17: confirmed. Preprint v1. The attack revises code using the reviewer's feedback. Absolute success: 20.8% vs 8.2% (Sonnet 5), 15.7% vs 1.3% (GPT-5.5), on 159 vulnerabilities. https://arxiv.org/abs/2610.05399 and https://arxiv.org/html/2610.05399

## Tool corrections

None: no tool rows were given for this lane.
