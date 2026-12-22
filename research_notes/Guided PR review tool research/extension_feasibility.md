# Extension feasibility: guided PR review side panel for GitHub and Linear (state on 2026-12-22)

## Q1. Manifest V3: side panel API and service worker lifetime

### Takeaway
The side panel covers the needed UI. Run LLM streaming and agent loops in the side panel page, not in the service worker.

### Cited Findings
- [Confirmed, official] The side panel API is Chrome 114+. `open()` is 116+, `getLayout()` 140+, `close()`/`onOpened` 141+, `onClosed` 142+. Page shows no "last updated" date. — [sidePanel reference](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- [Confirmed, official] `setOptions({tabId})` gives per-tab panels and per-site enable/disable. `setPanelBehavior({openPanelOnActionClick: true})` opens on the toolbar icon (default false). — [sidePanel reference](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- [Confirmed, official] `sidePanel.open()` works only in response to a user action (action click, shortcut, context menu, or a gesture on an extension page or content script). — [sidePanel reference](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- [Confirmed, official] The service worker stops after 30 s idle, when one event or API call runs over 5 minutes, or when a `fetch()` response takes over 30 s to arrive. Timers reset on: extension API calls (110+), offscreen document messages (109+), long-lived port messages (114+), WebSocket traffic (116+), native messaging connection (105+). — [service worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)
- [Confirmed, official] Only one offscreen document per extension; only `AUDIO_PLAYBACK` limits its lifetime; only the `runtime` extension API works inside it. — [offscreen reference](https://developer.chrome.com/docs/extensions/reference/api/offscreen)
- [Confirmed, official] Extension pages (including the side panel) can fetch cross-origin with `host_permissions`. Content script requests are subject to the page's same-origin policy. — [network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests)

### Inferences
- The side panel is a normal extension page that lives while open, so a `fetch` stream there avoids the service worker limits. No offscreen document is needed unless work must continue after the panel closes.
- A long analysis that must survive panel closing needs a port/keep-alive design, or a backend/local helper. Persist partial results and make the run resumable.
- Following the active tab: listen to `tabs.onActivated`/`tabs.onUpdated` from the panel and key state by `owner/repo#number@headSha`.

### Gaps
- No official statement on streaming LLM responses from a side panel page specifically.

## Q2. Chrome Web Store policy

### Takeaway
Sending on-screen private code to a user-chosen LLM is compatible with policy if it is the single purpose, disclosed in-product with consent, sent over TLS, and covered by a privacy policy. No model output may be executed as code.

### Cited Findings
- [Confirmed, official] MV3 requires all logic to be in the package. Remote data is allowed if it contains no logic; `eval` of remote strings and interpreters for remote commands are violations. The page does not mention LLM responses. — [MV3 requirements](https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements)
- [Confirmed, official] "Website content and resources" is user data. A privacy policy is required even for local-only handling. A prominent in-UI disclosure plus affirmative consent is required; disclosure only in a privacy policy or listing does not count. Data must be sent over HTTPS/WSS; stored data must be encrypted at rest per the FAQ. — [User data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) (page undated, contains 2019-2021 enforcement dates)
- [Confirmed, official] Limited use: third-party transfers only for the single purpose, law, security, or M&A with consent; humans may not read user data except in listed cases; a Limited Use compliance statement is required on a site you control. — [Limited use](https://developer.chrome.com/docs/webstore/program-policies/limited-use)
- [Confirmed, official] Policy update published 2026-07-01, enforced 2026-08-01: collect only data needed for the disclosed single purpose; prominently disclose all collection, and disclose later changes in data handling; ban on extensions that circumvent AI service guardrails or usage restrictions. — [CWS policy updates 2026](https://developer.chrome.com/blog/cws-policy-updates-2026)
- [Confirmed, official] Request the narrowest permissions; no permissions for unbuilt features. — [permissions policy](https://developer.chrome.com/docs/webstore/program-policies/permissions)

### Inferences
- Design: first-run consent screen naming exactly what leaves the browser and to which provider; re-consent when adding a provider; no telemetry of code; `host_permissions` for github.com, api.github.com and linear.app, with `optional_host_permissions` for LLM endpoints and GitHub Enterprise.
- "Agent" tool-calling is fine if the tools are a fixed, packaged set and the model only supplies arguments.
- The AI-guardrail ban is a reason to be careful with any feature that reuses a consumer AI subscription in ways its terms do not allow.
- The encryption-at-rest wording sits awkwardly with `chrome.storage.local`, which documents no encryption (Q8). A reviewer could question plaintext storage of code excerpts or keys; minimise what is stored.

### Gaps
- Unknown: how reviewers treat LLM tool-calling under the remote-code rule. The permissions page fetched did not describe the dashboard justification fields.

## Q3. Localhost / local network access, and native messaging

### Takeaway
Extensions with matching host permissions are reported to be unaffected by Local Network Access (LNA), but I found this only second-hand or in a Chrome staff mailing-list reply, not on an official docs page. Keep the local helper optional and call it from an extension page, never from a content script.

### Cited Findings
- [Confirmed, official; older, 2025-06-09, updated 2025-09-29] LNA gates public-to-local/loopback requests behind a permission; the prompt launched in Chrome 142. The post does not mention extensions. — [LNA blog](https://developer.chrome.com/blog/local-network-access)
- [Reported: Chrome staff on a mailing list, 2025-11-06] Extensions with correct host permissions should not be affected. The same thread reports failures with `<all_urls>`, which staff traced to a bug fixed in Chrome 144. — [chromium-extensions thread](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/pUDh8RiTjJk)
- [Reported, third party, 2026-04] A commenter quotes a Google document: no current plans to apply LNA restrictions to extensions. — [WICG issue 115](https://github.com/WICG/local-network-access/issues/115)
- [Reported, third party, search summary only, low confidence] Later milestones split local-network and loopback permissions (Chrome 145) and extended gating to WebSockets (147); Chrome 156 dropped the enterprise opt-out policy. — [superchargebrowser](https://www.superchargebrowser.com/library/chrome-156-local-network-access/), [acetrum](https://acetrum.com/blog/browser-to-device-local-network-access-architectures)
- [Confirmed, official] Native messaging: `nativeMessaging` permission; a host manifest installed on disk (registry key on Windows) with non-wildcard `allowed_origins`; stdio; host-to-Chrome messages max 1 MB, Chrome-to-host max 64 MiB; content scripts cannot call it. — [native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)

### Inferences
- For a local CLI agent or repo index, native messaging is the sturdier channel (no port, no CORS, not a network request) but needs an installer per OS and browser, and chunking above 1 MB. A localhost HTTP server is easier to ship but must authenticate callers, since any web page or process may try to reach it.
- GitHub page content scripts must never call localhost directly (they act as the web page).

### Gaps
- Unknown: official documentation of the extension LNA exemption, and behaviour of loopback from a side panel page on current Chrome. Test on the current build before relying on it.

## Q4. GitHub pull request page

### Takeaway
The new React "Files changed" page has been the default since 2026-01-22, and it can virtualize large PRs, so the DOM is not a reliable data source. Use the API for data and the URL anchor for navigation.

### Cited Findings
- [Confirmed, official, 2026-01-22] New Files changed page on by default; opt-out to classic still offered; experimental large-PR mode virtualizes, and GitHub warns extensions needing the full diff on the page may not work. — [changelog](https://github.blog/changelog/2026-01-22-improved-pull-request-files-changed-page-on-by-default/)
- [Confirmed, open-source code, fetched 2026-12-22] `github-url-detection` (used by Refined GitHub) treats `/pull/N/files...` and `/pull/N/changes...` (including SHA ranges) as PR files pages, by URL only. — [index.ts](https://raw.githubusercontent.com/refined-github/github-url-detection/main/index.ts)
- [Confirmed, open-source code] Refined GitHub re-runs features on both `turbo:render` and `soft-nav:react-done` events and aborts the previous run, because React navigations do not fire the Turbo unload events. — [feature-manager.tsx](https://github.com/refined-github/refined-github/blob/main/source/feature-manager.tsx)
- [Observed directly, 2026-12-22, logged out] On a public PR page, the file element id was `diff-` + SHA-256 of the file path, and line ids were that plus `L<n>` / `R<n>`. Checked: SHA-256 of `extension/content.css` matched. The logged-out page served classic-style markup (`copilot-diff-entry`, `data-file-path`), not the React page. — [example PR](https://github.com/refined-github/refined-github/pull/271/changes)
- [Confirmed, official] Web diff limits: 20,000 loadable lines or 1 MB raw per PR; 20,000 lines or 500 KB per file (400 lines / 20 KB auto-loaded); 300 files. — [repository limits](https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits)
- [Confirmed, open source] Refined GitHub is active (release 26.12.12 on 2026-12-12; MIT). — [releases](https://github.com/refined-github/refined-github/releases)

### Inferences
- The guide's "go to" action should set the URL hash (`/pull/N/changes#diff-<sha256(path)>R<line>`), then verify the element appeared, with a fallback that shows the hunk inside the panel. The panel should be able to render hunks itself.
- Logged-in and logged-out users may get different DOMs, and users may opt out to classic. Do not depend on CSS class names. Put all selectors in one adapter with fixtures and a health check.
- soft-nav event names are private GitHub internals. Also watch the URL (`tabs.onUpdated` or the Navigation API).

### Gaps
- Not verified: anchor behaviour and attributes in the logged-in React page (needs a signed-in browser), and whether the hash scrolls to a virtualized or collapsed file. No official GitHub documentation of the anchor format was found.
- No changelog entry removing the classic view was found (unknown, not proof it remains).

## Q5. GitHub API

### Takeaway
The API covers everything needed: files and patches, contents at a SHA, pending reviews, review threads and viewed state (GraphQL). The limits that bite are huge diffs, code search (10/min, default branch only) and fine-grained PATs not being able to call the Checks API.

### Cited Findings
- [Confirmed, official] List PR files: max 3,000 files, 30 per page default, 100 max; `patch` is optional; docs state no patch size limit. Examples use API version 2026-03-10. — [pulls REST](https://docs.github.com/en/rest/pulls/pulls)
- [Reported, third party] The `.diff` media type returns 406 above 20,000 lines or 300 files; fall back to the files endpoint; `patch` can be missing for binary or very large files. — [reviewdog issue](https://redirect.github.com/reviewdog/reviewdog/issues/1696)
- [Confirmed, official] Contents API: full features up to 1 MB; 1-100 MB raw/object only; over 100 MB unsupported; `ref` accepts a commit; directory listing max 1,000. — [contents](https://docs.github.com/en/rest/repos/contents)
- [Confirmed, official] Code search: authentication required, 10 requests/min, default branch only, files under 384 KB. — [search](https://docs.github.com/en/rest/search/search)
- [Confirmed, official] Check runs: max 1,000 most recent check suites per ref; classic PATs/OAuth need `repo` for private repos. — [check runs](https://docs.github.com/en/rest/checks/runs)
- [Confirmed, official] Creating a review without `event` leaves it PENDING; submit later via the events endpoint. Old `commit_id` can make comments outdated; creating content too fast triggers secondary limits. — [reviews REST](https://docs.github.com/en/rest/pulls/reviews)
- [Confirmed, official] GraphQL: `addPullRequestReviewThread` (path, line, side, on a pending review), `reviewThreads`, `markFileAsViewed`, `viewerViewedState` = UNVIEWED / VIEWED / DISMISSED (changed since viewed). — [GraphQL pulls reference](https://docs.github.com/en/graphql/reference/pulls)
- [Confirmed, official] REST: 5,000 requests/h per user (shared across that user's PATs, OAuth and App user tokens; 15,000 for some Enterprise Cloud apps); 100 concurrent; 900 points/min REST; about 80 content creations/min and 500/h. — [REST limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)
- [Confirmed, official] GraphQL: 5,000 points/h per user; `first`/`last` max 100; 500,000 nodes per call. — [GraphQL limits](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api)
- [Observed 2026-12-22] `api.github.com/graphql` preflight returns `access-control-allow-origin: *`.
- [Inferred from official page wording] Stacked PRs appear to be in public preview. — [about stacked PRs](https://docs.github.com/en/pull-requests/get-started/about-stacked-prs); Linear supports GitHub-native stacks ([Linear Reviews docs](https://linear.app/docs/reviews)).

### Inferences
- The tool should create only a pending review and never call submit: the human submits on GitHub. This enforces "human keeps judgment" structurally.
- Using `DISMISSED` viewed state gives "what changed since I last looked" for free; marking viewed should follow a human action, not the model.
- Commenting outside the diff hunks: the web UI allows any line of a changed file ([changelog](https://github.blog/changelog/2026-01-22-improved-pull-request-files-changed-page-on-by-default/)); API support for the same was not verified.
- Cross-reference questions ("who calls this?") cannot rely on code search for the PR head; fetch files/trees at head SHA or use a local helper with a clone.

### Gaps
- Not confirmed officially: one pending review per user on GitHub (422 behaviour); Linear documents a one-pending-review rule in its own schema.
- Exact per-file patch truncation threshold in the API: undocumented.

## Q6. Sign-in options for open-source users

### Takeaway
A GitHub App with device flow (no client secret) is the best default; offer a pasted token as fallback. Fine-grained PATs cannot read check runs and do not span multiple orgs.

### Cited Findings
- [Confirmed, official] Fine-grained PATs cannot: call the Checks API, access multiple organizations at once, contribute as outside/repo collaborator, or to public repos where the user is not a member. Orgs may require approval; until approved the token reads only public resources. Classic PATs need SSO authorization for SAML orgs, and orgs can block them. — [PAT docs](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)
- [Confirmed, official] Device flow needs no `client_secret`; must be enabled on the app; codes expire in 900 s. — [OAuth authorization docs](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)
- [Confirmed, official] GitHub App user tokens: the web flow requires a client secret (PKCE S256 "strongly recommended" in addition); device flow does not. Access tokens expire in 8 h, refresh tokens in 6 months; apps registered from 2027-01-05 only support expiring tokens. Access is the intersection of app and user permissions. For SAML orgs the user needs an active SAML session and must reauthorize if resources are missing. — [user access tokens](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app)
- [Confirmed, official] Check-run endpoints are listed as available to GitHub App user tokens. — [endpoints for user tokens](https://docs.github.com/en/rest/authentication/endpoints-available-for-github-app-user-access-tokens)
- [Confirmed, official] Org installs: owners (or repo admins when no org/admin permissions are requested) can install; others send a request to an owner; repositories can be selected. — [installing third-party apps](https://docs.github.com/en/apps/using-github-apps/installing-a-github-app-from-a-third-party)
- [Confirmed, official] `identity.launchWebAuthFlow` redirects to `https://<app-id>.chromiumapp.org/*`. — [identity API](https://developer.chrome.com/docs/extensions/reference/api/identity)
- [Observed 2026-12-22] CORS preflight to `github.com/login/device/code` and `/login/oauth/access_token` returned 404 with no CORS headers. A third-party report agrees ([scryfix PR](https://github.com/acatoire/scryfix/pull/10)). An extension with `host_permissions` for github.com is not bound by CORS ([network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests)).
- [Confirmed, project wiki, possibly old] Refined GitHub uses a pasted PAT, says fine-grained tokens are not supported, stores it in extension storage (may sync), and suggests `gh auth token` for orgs that block PATs. — [wiki: Security](https://github.com/refined-github/refined-github/wiki/Security)

### Inferences
- `identity` + GitHub web flow would force a shipped secret or a hosted token exchange; device flow avoids both, which suits open source. Forks can register their own app (make client ID configurable).
- A GitHub App install needs org-owner approval in many companies: an early-career user may be blocked, so keep the token fallback (classic PAT, SSO-authorized) and a public-repo, no-login mode (60 req/h).
- Alternative with no token at all for reading: unclear and brittle (DOM scraping); not recommended.

### Gaps
- Unknown: whether GitHub device flow tokens refresh without a secret for GitHub Apps (the OAuth page says device-flow tokens can refresh without it; verify for Apps).
- Auth methods of other comparable review extensions were not surveyed.

## Q7. Linear

### Takeaway
Linear already ships much of this idea (Guided Reviews, a review agent, risk ratings) but only inside Linear and on paid plans. An extension can integrate by URL mapping and by publishing risk metadata on GitHub; the public GraphQL API does not appear to expose pull requests, while the Linear MCP server does expose review tools.

### Cited Findings
- [Confirmed, official] Reviews has Diff and Guide tabs; Guides order related changes into explained sections, core parts first; Guides on Basic/Business/Enterprise; Linear Review on Business/Enterprise. — [Reviews docs](https://linear.app/docs/reviews)
- [Confirmed, official] Linear Review: Standard $0.98, Deep $2.60 per review; optional PR risk rating Low to Very high with custom instructions; custom review criteria; `REVIEW.md`; auto-approval with a max-risk rule and Observe mode; private repos only. — [review agent docs](https://linear.app/docs/review-agent)
- [Confirmed, official] Connected tools can attach a risk score (levels 1-4, up to 8 named areas, optional head SHA) through an HTML comment `linear:extension` / `riskScore` on a GitHub PR, review or review comment; Linear displays it. — [Reviews docs](https://linear.app/docs/reviews)
- [Confirmed, official] Draft GitHub reviews do not sync into Linear; some inline comments cannot be shown or created from Linear; `.gitattributes` categories (`review-test`, `review-generated`, etc.) group files. — [Reviews docs](https://linear.app/docs/reviews)
- [Confirmed, official] `github.com/o/r/pull/N` maps to `linear.review/o/r/pull/N`. — [Reviews docs](https://linear.app/docs/reviews). Observed 2026-12-22: it returns a 302 to `https://linear.app/review/o/r/pull/N`.
- [Confirmed, official store listing] Linear ships a Chrome extension (v1.1.0, updated 2026-11-24) that switches between GitHub/Graphite/GitLab PRs and Linear Review. — [Web Store](https://chromewebstore.google.com/detail/linear/cnclkfmjefmdhpdelbalcjohfnnkccja)
- [Confirmed, official changelog] Stacked PRs and Guides on Basic (2026-10-08); mobile Diffs (2026-11-05); Review Agent and Linear Code (2026-12-17). — [changelog](https://linear.app/changelog)
- [Confirmed, official] GraphQL endpoint `https://api.linear.app/graphql`, personal API key or OAuth2. — [GraphQL docs](https://linear.app/developers/graphql)
- [Observed 2026-12-22, public SDK schema] The schema has `PullRequestPendingReview`, `PullRequestComment`, `PullRequestFileReview` types, but I found no `PullRequest` type and no pull-request query or mutation. — [schema.graphql](https://github.com/linear/linear/blob/master/packages/sdk/src/schema.graphql)
- [Confirmed, official] MCP at `https://mcp.linear.app/mcp` (Streamable HTTP; OAuth 2.1 or API key; `/mcp/readonly`). The docs page does not list PR tools. — [MCP docs](https://linear.app/docs/mcp)
- [Observed in a connected Linear MCP client's tool schemas, 2026-12-22; not on a docs page] Tools include ListPullRequests, GetPullRequestDiff (max 2,000 lines per call), GetPullRequestFile (base/head/diff), GetPullRequestCheckLogs, SubmitPullRequestReview, List/SaveReviewCriterion, Get/UpdateRiskAssessment. The PullRequest entity has `diffStats.meaningfulAdditions/Deletions`, `headSha`, `checks`, `linearReview.findings` (severity, blocking, file/line, evidence). GetRiskAssessment returns workspace settings, not a PR's score; no per-PR risk or Guide field appeared on the entity.
- [Observed 2026-12-22] `api.linear.app/graphql` and `/oauth/token` preflights allow a `chrome-extension://` origin.

### Inferences
- A content script can technically run on linear.app like any site the user grants, but Linear's DOM is undocumented and an app-style SPA. Prefer: detect the URL, map to GitHub `owner/repo#N`, fetch from GitHub's API, and render in the side panel. Do not inject into Linear's diff.
- Differentiators relative to Linear: learning (ask before telling), a personal record of understanding, works on plain GitHub, open source, bring-your-own-model.
- Publishing a `riskScore` block is public content on the PR and should be opt-in and human-triggered.

### Gaps
- The in-workspace URL shape after the redirect (with workspace slug) is undocumented and unverified.
- No official statement on third-party content scripts on linear.app; terms of service not reviewed. CSP effects not tested.
- Whether Guide contents are reachable by any API: none found.

## Q8. Frameworks, Firefox, Safari

### Takeaway
WXT is the best fit (active, side panel entrypoint, cross-browser builds). Plasmo's last release is from May 2025; CRXJS is active again. Safari has no side panel support according to third parties.

### Cited Findings
- [Confirmed, GitHub/npm, 2026-12-22] WXT: MIT, pushed 2026-12-22, latest `wxt` 0.21.5 (2026-10-26), still pre-1.0. — [repo](https://github.com/wxt-dev/wxt), [npm](https://www.npmjs.com/package/wxt)
- [Confirmed, official] WXT has a `sidepanel` entrypoint (Chrome `side_panel`, Firefox `sidebar_action`) with per-browser include/exclude. — [WXT entrypoints](https://wxt.dev/guide/essentials/entrypoints.html)
- [Confirmed, GitHub/npm] Plasmo: latest 0.90.5 (2025-05-17); repo not archived, 379 open issues/PRs. — [releases](https://github.com/PlasmoHQ/plasmo/releases)
- [Confirmed, GitHub/npm] CRXJS: `@crxjs/vite-plugin` 3.0.0 (2026-09-24), repo pushed 2026-12-21. — [repo](https://github.com/crxjs/chrome-extension-tools)
- [Confirmed, MDN, page modified 2025-07] Firefox uses `sidebarAction`, not compatible with Chrome `sidePanel`. — [MDN](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/sidebarAction)
- [Reported, third party] Safari supports neither `side_panel` nor `sidebar_action`; unguarded calls can crash the background script. — [examples PR 4](https://github.com/extension-js/examples/pull/4), [sidecar PR 335](https://github.com/dmnyc/sidecar/pull/335)

### Inferences
- Target Chrome/Edge first, Firefox second; for Safari use an injected in-page panel or a popup/tab. Keep UI as a plain web app so it can be mounted anywhere.

### Gaps
- No Apple documentation checked.

## Q9. Calling LLM APIs from the extension

### Takeaway
Direct bring-your-own-key calls work technically, but Anthropic and OpenAI both advise against keys in client code. Offer OpenRouter PKCE, a local helper, or a self-hosted proxy as alternatives, and be explicit about key storage.

### Cited Findings
- [Confirmed, official] Claude API accepts browser requests only with `anthropic-dangerous-direct-browser-access: true` (TypeScript SDK: `dangerouslyAllowBrowser`). Organizations with legacy ZDR or HIPAA readiness get 401 for any request with an Origin header. Anthropic advises calling from your own back end. — [authentication](https://platform.claude.com/docs/en/manage-claude/authentication), [TypeScript SDK](https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/typescript)
- [Confirmed, official] OpenAI says not to expose keys in client-side code such as browsers or apps. — [API overview](https://developers.openai.com/api/reference/overview)
- [Confirmed, official] OpenRouter offers OAuth PKCE for users to mint their own key with no client secret; it advises not keeping the key in browser-accessible storage. — [OpenRouter OAuth](https://openrouter.ai/docs/guides/overview/auth/oauth)
- [Confirmed, official] `chrome.storage` docs mention no encryption; `local` and `sync` are readable by content scripts by default (restrict with `setAccessLevel`); `session` is in memory and not exposed by default; `local` quota 10 MB. — [storage API](https://developer.chrome.com/docs/extensions/reference/api/storage)

### Inferences
- A key in an extension is the user's own key on the user's own machine, a different risk from a website shipping its key, but still plaintext at rest. Options: `storage.local` with access restricted to trusted contexts; optional "session only" mode; never `sync`; never pass the key to content scripts; advise a workspace-scoped, expiring, spend-limited key.
- Browser-origin blocking for ZDR orgs means some employees can only use a proxy or local helper: make the provider base URL configurable.
- Learning records can exceed 10 MB: use IndexedDB or `unlimitedStorage`, and provide export.

### Gaps
- Gemini and other providers' browser support not checked. Whether a consumer Claude/ChatGPT subscription may be used through a local helper by a third-party tool was not researched; check terms before offering it.

## Method note
Pages were read mostly through WebFetch, which returns a model-written extract of each page, so verify exact wording before quoting. Firecrawl ran out of credits partway through. Items marked "Observed" are my own unauthenticated checks on 2026-12-22.
