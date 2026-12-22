# Verification: extension_feasibility (checked 2026-12-22)

Result: 17 confirmed, 1 partly confirmed, 0 refuted, 0 unverifiable.

## Claims

- extension_feasibility-1: partly_confirmed. New Files changed page became default 2026-01-22 with classic opt-out. Virtualization was an opt-in experimental mode at that date only; since early February 2026 it is on by default for the largest PRs (GitHub's April 2026 post: p95+, over 10,000 diff lines). Extensions that need the full diff in the page may not work there. https://github.com/orgs/community/discussions/33663 (post of 2026-02-06); https://blog.github.com/changelog/2026-02-05-improved-pull-request-files-changed-february-5-updates/ ; https://github.blog/engineering/architecture-optimization/the-uphill-climb-of-making-diff-lines-performant/
- extension_feasibility-2: confirmed. https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle
- extension_feasibility-3: confirmed. https://developer.chrome.com/docs/extensions/reference/api/sidePanel
- extension_feasibility-4: confirmed. https://docs.github.com/en/rest/pulls/reviews
- extension_feasibility-5: confirmed. https://docs.github.com/en/graphql/reference/pulls
- extension_feasibility-6: confirmed (still listed as limitations today). https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
- extension_feasibility-7: confirmed. Device flow must be enabled in the app settings; 8 h is the default expiry. https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
- extension_feasibility-8: confirmed. The policy update of 2026-07-01 (enforced 2026-08-01) requires prominent disclosure of all data collection, even core to the single purpose. https://developer.chrome.com/docs/webstore/program-policies/user-data-faq ; https://developer.chrome.com/blog/cws-policy-updates-2026
- extension_feasibility-9: confirmed, with exemptions the claim omits: Debugger API, User Scripts API, and contexts isolated from extension APIs (sandboxed pages, iframes). https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements
- extension_feasibility-10: confirmed. Not on Free (pricing page agrees). https://linear.app/docs/reviews ; https://linear.app/pricing
- extension_feasibility-11: confirmed. An invalid or unknown field in an area or entry makes Linear ignore the whole score. https://linear.app/docs/reviews
- extension_feasibility-12: confirmed, narrowly. Reproduced for one file (extension/content.css), logged out; /changes redirected to /files and served classic markup. The logged-in React page is not verified. https://github.com/refined-github/refined-github/pull/271/changes
- extension_feasibility-13: confirmed. Reproduced: HTTP 302 to https://linear.app/review/refined-github/refined-github/pull/271. https://linear.app/docs/reviews
- extension_feasibility-14: confirmed. https://docs.github.com/en/rest/pulls/pulls
- extension_feasibility-15: confirmed. The doc words the ZDR/HIPAA list as "include", and workspace settings can block too. https://platform.claude.com/docs/en/manage-claude/authentication
- extension_feasibility-16: confirmed. Patrick Kettner (Chrome Extensions DevRel), 2025-11-06, wrote that such extensions "will not be impacted". Same thread had an `<all_urls>` bug, fixed in Chrome 144. https://groups.google.com/a/chromium.org/g/chromium-extensions/c/pUDh8RiTjJk ; role: https://patrickkettner.com/speaking
- extension_feasibility-17: confirmed. https://docs.github.com/en/rest/search/search
- extension_feasibility-18: confirmed. https://wxt.dev/guide/essentials/entrypoints.html

## Tool corrections

None (no tool rows were given).

## Also affects the notes file

Section Q4 of extension_feasibility.md says "experimental large-PR mode virtualizes"; update it as in claim 1.
