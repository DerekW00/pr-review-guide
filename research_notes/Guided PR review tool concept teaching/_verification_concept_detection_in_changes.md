# Verification: concept_detection_in_changes (checked 2026-12-22)

## Claims

- concept_detection_in_changes-1: confirmed. License v1.0 limits use to internal business purposes and forbids distributing the rules or offering them as a service. https://semgrep.dev/legal/rules-license/
- concept_detection_in_changes-2: confirmed. Archived, pushed_at 2025-11-28, LICENSE is Commons Clause on LGPL 2.1 (the last commit on main is older, 2025-01-26). https://github.com/opengrep/opengrep-rules
- concept_detection_in_changes-3: confirmed. Non-open-source codebases need a GitHub Advanced Security license (academic research and demonstration are listed as separate permitted uses). https://github.com/github/codeql-cli-binaries/blob/main/LICENSE.md
- concept_detection_in_changes-4: confirmed. MIT, v1.10.5 on 2026-11-13, "over 400 rule patterns", tagdiff compares two source paths. https://github.com/microsoft/ApplicationInspector
- concept_detection_in_changes-5: confirmed. JavaScript-ecosystem languages by default; others via registerDynamicLanguage, called once per process; MIT per repo and npm. https://ast-grep.github.io/guide/api-usage/js-api.html
- concept_detection_in_changes-6: partly_confirmed. The rules page lists 80 entries, including all five named, but one (require-timeout-settings) is a deprecated alias and two (syntax-error, semantic-error) are diagnostics, not migration rules. 26 of the rules are opt-in (off by default). https://github.com/sbdchd/squawk/blob/master/crates/squawk_linter/src/lib.rs
- concept_detection_in_changes-7: partly_confirmed. The v0.38 post says this, and the Apache-2.0 source at tag v1.4.0 still registers migrate lint. The current Community Edition docs list migrate lint as NOT available in the Community Edition. Sources conflict; do not rely on free Atlas lint without running the binary. https://atlasgo.io/community-edition
- concept_detection_in_changes-8: confirmed. Actions list, replacement as delete+create in either order, replace_paths names the paths that caused it. https://developer.hashicorp.com/terraform/internals/json-format
- concept_detection_in_changes-9: confirmed. Any Buf input, with the .git#branch=main example. https://buf.build/docs/breaking/
- concept_detection_in_changes-10: partly_confirmed. The report is tracked in Git and skips function bodies, unexported declarations and private members, but it also changes for non-contract things: presence of documentation ("(undocumented)" markers) and release tags including @internal. https://api-extractor.com/pages/overview/demo_api_report/
- concept_detection_in_changes-11: confirmed. 1,764 Java method changes, gpt-5 F1 0.767 diff only, 0.879 with message; misleading-message case shown with gpt-4o. Latest version v3 is dated 2025-10-25. https://arxiv.org/html/2505.08263v3
- concept_detection_in_changes-12: confirmed. 3,200 InfluxDB commits, best accuracy 0.6154, best F1 0.5466. https://arxiv.org/html/2605.02033v1
- concept_detection_in_changes-13: confirmed. Offline when no token or ZIZMOR_OFFLINE variable is set; files and directories; json-v1. https://docs.zizmor.sh/usage/
- concept_detection_in_changes-14: confirmed. Path globs with any/all variants, base-branch and head-branch regexps, .github/labeler.yml; v7.0.0 on 2026-07-21. https://github.com/actions/labeler
- concept_detection_in_changes-15: partly_confirmed. The rule matches "django" case-insensitively in code or comments only when not adjacent to another letter or digit (type "string" uses word boundaries): django_filters matches, djangorestframework does not. https://github.com/microsoft/ApplicationInspector/blob/main/AppInspector.RulesEngine/OatExtensions/OatSubstringIndexOperation.cs
- concept_detection_in_changes-16: confirmed. Four levels, up to 8 named areas from Linear Review or a connected tool, no default areas named on the page. https://linear.app/docs/reviews
- concept_detection_in_changes-17: confirmed. Malicious v0.69.4 (2026-03-19), trivy-action tags re-pointed, advisory says pin to full commit SHAs. https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23

## Item corrections

- drizzle-kit: 0.45.4 (2026-10-08) is the drizzle-orm version. drizzle-kit latest is 0.31.11 (2026-09-21); 1.0.0-rc.6 is on the rc tag (2026-11-20); drizzle-kit license on npm is MIT. https://registry.npmjs.org/drizzle-kit
- cargo-semver-checks: license is Apache-2.0 OR MIT, not Apache-2.0 only. https://github.com/obi1kenobi/cargo-semver-checks
- Prisma Migrate operation classes: Prisma ORM v8.0.1 was published 2026-12-22 (npm "latest" still showed 8.0.0-rc.46 at check time); repo is now prisma/orm. https://github.com/prisma/orm/releases
- oasdiff: hosted service has a free tier (PR annotations, read-only review page); approval workflow and merge gate are Pro at $100/month. https://www.oasdiff.com/pricing
- Atlas migrate lint: see claim 7; Community Edition availability is contradicted by current docs. https://atlasgo.io/community-edition
- Squawk: 26 rules are opt-in; npm squawk-cli was 2.75.0 at check time while GitHub had v2.76.0. https://github.com/sbdchd/squawk
- opengrep-rules: last commit on main is 2025-01-26; 2025-11-28 is the repository push date. https://github.com/opengrep/opengrep-rules
