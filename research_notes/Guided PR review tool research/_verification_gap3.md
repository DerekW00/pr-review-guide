# Verification: lane gap3 (build, fork or contribute)

Checked 2026-12-22 against raw source at each repository's HEAD, the GitHub REST API, npm, store and blog pages. No tool was installed or run.

Result: 16 confirmed, 1 partly confirmed (gap3-9), 0 refuted, 0 unverifiable.

## Claims

- **gap3-1 confirmed.** License files are Apache-2.0; README says no product backend, bring your own LLM key. Note: the CLI can also use a local coding agent (`--agent claude-code`) instead of a key. https://github.com/nshntarora/guidedreview/blob/main/README.md
- **gap3-2 confirmed.** `private: true`, `0.0.0`; exports as described; `additionalProperties: false`; npm returns 404. https://github.com/nshntarora/guidedreview/blob/main/packages/core/package.json
- **gap3-3 confirmed.** No path in `annotate.ts` adds omitted hunks back; the final plan is only the validated units. Prompt says no hunk id may be left out. https://github.com/nshntarora/guidedreview/blob/main/packages/core/src/review/annotate.ts
- **gap3-4 confirmed.** Also fails on duplicate hunks. Only pure renames/moves, binaries and filtered files go to "Other changes". That chapter has `riskLevel: null`, so filtered lockfiles get no risk rating. https://github.com/ReviewStage/stage-cli/blob/main/packages/cli/src/show.ts
- **gap3-5 confirmed.** https://github.com/ReviewStage/stage-cli/blob/main/skills/stage-chapters/SKILL.md
- **gap3-6 confirmed.** Posted 2026-07-20; hosted product available until 2026-07-31 5pm PT. https://stagereview.app/blog/stage-is-sunsetting
- **gap3-7 confirmed.** Last commit 2026-09-07; open outside PRs #79, #82, #83 with the stated dates. npm latest is 0.1.7 (2026-09-07). https://github.com/ReviewStage/stage-cli/pulls
- **gap3-8 confirmed.** Store: 3.18.0, 2026-12-16, 10 users. The store text still says macOS only; the README lists macOS, Linux and Windows. https://chromewebstore.google.com/detail/pr-atlas/dkhjlcnkihdmphcanbipoomphadcpilc
- **gap3-9 partly confirmed.** Corrected: the Python host validator keeps only known paths, sends unplaced files to "Other changes" (unclassified) and only coerces line numbers to integers. The extension does check them later: `snapSpot` in `src/guide.js` clamps each spot into the overlapping diff hunk, or moves it to the nearest hunk, and risk jumps use the same function. The risk label still shows the model's raw line number. https://github.com/icevita/pr-atlas/blob/main/src/guide.js
- **gap3-10 confirmed.** v0.29.52 on 2026-12-22; dual license; 608 / 308 / 70 (includes a few bot PRs). https://github.com/backnotprop/plannotator/pulls?q=is%3Apr+is%3Amerged+-author%3Abacknotprop
- **gap3-11 confirmed.** Importance order and one-place-per-file rule in `guide-prompt.ts`; "Everything else" in `guide.ts`; #1908 open. https://github.com/backnotprop/plannotator/issues/1908
- **gap3-12 confirmed.** npm `@plannotator/core` 0.25.43, Apache-2.0. "Zero-dependency" describes the guide modules; the package itself depends on `croner`. https://github.com/backnotprop/plannotator/blob/main/packages/core/guide-prompt.ts
- **gap3-13 confirmed.** README says MIT; license endpoint 404; no LICENSE file; no `license` in package.json. https://github.com/houshuang/ai-pr-review
- **gap3-14 confirmed.** `.diff` with `credentials: "include"`; scopes `repo read:user`; the token serves review submission (and the connected-account profile). https://github.com/nshntarora/guidedreview/blob/main/apps/extension/src/lib/github/oauthConfig.ts
- **gap3-15 confirmed.** Newer state: the 2026-02-05 update says only the largest PRs use virtualization (https://github.blog/changelog/2026-02-05-improved-pull-request-files-changed-february-5-updates/). No retirement of the classic opt-out was found. https://github.blog/changelog/2026-01-22-improved-pull-request-files-changed-page-on-by-default/
- **gap3-16 confirmed.** Title searches for quiz, learning, "risk score", "review history" each returned 0 (issues only; Discussions not searched). https://github.com/backnotprop/plannotator/issues
- **gap3-17 confirmed.** Matches section 4(a)-(d); NOTICE names Mykola Sedletskyi. https://github.com/icevita/pr-atlas/blob/main/NOTICE

## Tool corrections

None. All six rows match what was read. Precision only: Guided Review puts each feature's tests right after that feature (unmatched tests last); Plannotator's "learning" feature teaches a review skill (the agent), not the human reviewer.
