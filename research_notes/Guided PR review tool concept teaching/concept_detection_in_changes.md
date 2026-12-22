# Detecting which concepts, risk areas and architectural elements a pull request touches

Lane: concept_detection_in_changes. State as of 2026-12-22. "Undated" means a live docs or repository page read on 2026-12-22. Release versions, dates and SPDX licenses marked "GitHub metadata" were read from the GitHub API on 2026-12-22. "Vendor claim" marks a statement by the seller of the product it describes.

## 1. Pattern engines and existing concept rule packs

### Takeaway
For a TypeScript tool, `@ast-grep/napi` (MIT, in process) plus the tool's own rules is the cleanest core; do not bundle Semgrep or Opengrep rule packs, and do not depend on the CodeQL CLI. The closest existing "what concepts does this code use" classifier is Microsoft Application Inspector (MIT), whose tags name technologies and features, not design concepts.

### Cited Findings
- Semgrep Rules License v1.0 (dated 2024-12-13, older than the 2025-2026 window) allows use only for your own internal business purposes and forbids distributing the rules or offering them as a service. — [Semgrep Rules License](https://semgrep.dev/legal/rules-license/)
- The Semgrep engine stays LGPL-2.1; latest release v1.190.0, 2026-12-17 (GitHub metadata). — [semgrep/semgrep](https://github.com/semgrep/semgrep)
- `semgrep scan` needs no account and accepts local rule files; `--baseline-commit` shows only findings absent from that commit and requires a git directory with no unstaged changes; `--metrics auto` sends metrics when config comes from Semgrep's server or the user is logged in. (undated docs) — [Semgrep CLI reference](https://docs.semgrep.dev/cli-reference)
- Opengrep is an LGPL-2.1 fork of Semgrep v1.100.0, compatible with Semgrep rules. (undated) — [Opengrep README](https://github.com/opengrep/opengrep)
- Opengrep is active: v2.0.0 on 2026-11-13, v2.2.0 on 2026-12-16. — [Opengrep releases](https://github.com/opengrep/opengrep/releases)
- The Opengrep fork of the rules is archived (last push 2025-11-28, GitHub metadata); its LICENSE is LGPL-2.1 plus Commons Clause (no selling), and its README says the rules are intended for research, testing and benchmarking. — [opengrep/opengrep-rules](https://github.com/opengrep/opengrep-rules)
- CodeQL CLI terms allow analysis of OSI-licensed open-source codebases and academic research; use on a private codebase is forbidden without a GitHub Advanced Security license. (undated) — [CodeQL CLI license](https://github.com/github/codeql-cli-binaries/blob/main/LICENSE.md)
- The CodeQL query and library repository is MIT (GitHub metadata). Its JavaScript `Concepts.qll` defines abstract concept classes such as `DatabaseAccess`, `FileSystemAccess`, `SystemCommandExecution`, `PersistentWriteAccess` and a `Cryptography` module. — [Concepts.qll](https://github.com/github/codeql/blob/main/javascript/ql/lib/semmle/javascript/Concepts.qll)
- ast-grep: MIT, Rust, tree-sitter based; 0.51.4 released 2026-12-12 (GitHub metadata). — [ast-grep](https://github.com/ast-grep/ast-grep)
- `@ast-grep/napi` ships the JavaScript-family languages; other languages need a parser package and one `registerDynamicLanguage` call per process. (undated) — [ast-grep JS API](https://ast-grep.github.io/guide/api-usage/js-api.html)
- tree-sitter: MIT, v0.27.3, 2026-12-14 (GitHub metadata). — [tree-sitter](https://github.com/tree-sitter/tree-sitter)
- comby: Apache-2.0, release 1.9.0 on 2026-12-21 (GitHub metadata). — [comby](https://github.com/comby-tools/comby)
- Application Inspector identifies features from well-known library and API calls, cites over 400 rule patterns, and has a `tagdiff` command comparing tag sets between two source paths. MIT; v1.10.5, 2026-11-13 (GitHub metadata). — [Application Inspector](https://github.com/microsoft/ApplicationInspector)
- Its rules are JSON with regex or string patterns, optional conditions, per-language targeting and stable tags. (undated wiki) — [Understanding Rules](https://github.com/microsoft/ApplicationInspector/wiki/3.-Understanding-Rules)
- Its default rule folders cover ai, cloud_services, components, cryptography, data_handling, data_types, frameworks, general, infrastructure, networkcomms, os and security_feature, among others (listing was cut at 90 entries). — [default rules](https://github.com/microsoft/ApplicationInspector/tree/main/AppInspector/rules/default)
- A sample rule tags any Python file containing the string `django`, case-insensitive, in code or comments, as `Data.DBMS.ORM.Django`. — [database.json](https://github.com/microsoft/ApplicationInspector/blob/main/AppInspector/rules/default/data_handling/database.json)

### Inferences
- What each engine needs: ast-grep, tree-sitter, comby and Semgrep/Opengrep work on changed files (parse base and head versions, keep matches that intersect changed lines). A bare diff hunk is often not parseable. CodeQL needs a database built from the full codebase.
- No pack found classifies code by design concept (idempotency, cache invalidation, expand and contract). The tool has to write its own concept rules. It can borrow the tag-tree idea from Application Inspector (MIT, with attribution) and the concept-class idea and library lists from CodeQL's MIT libraries.
- Keep engine license and rule license separate. Own rules in ast-grep YAML avoid both problems.
- Comparing matches in base and head gives "introduced / removed / modified", which is a better teaching trigger than "file mentions X".

### Gaps
- Comby maintenance beyond the release date was not checked.
- Whether Opengrep 2.x changed CLI or rule compatibility was not checked.
- I found no evidence on precision of Application Inspector tags.

## 2. Database migration analysis

### Takeaway
Squawk (Postgres SQL, no database needed) is the best fit as an optional external analyzer; its rule names map almost one to one onto concept cards. Atlas lint is now paywalled in the official binary and needs a dev database.

### Cited Findings
- Squawk lists 80 rules, including `require-concurrent-index-creation`, `adding-field-with-default`, `adding-not-nullable-field`, `changing-column-type`, `renaming-column`, `renaming-table`, `ban-drop-column`, `ban-drop-table`, `constraint-missing-not-valid`, `adding-foreign-key-constraint`, `require-lock-timeout`. (undated) — [Squawk rules](https://squawkhq.com/docs/rules)
- Squawk installs from npm (`squawk-cli`), lints SQL files locally, and has `--assume-in-transaction` for migration tools that wrap files. — [Squawk README](https://raw.githubusercontent.com/sbdchd/squawk/master/README.md)
- Squawk is dual Apache-2.0 / MIT (both LICENSE files in the repo root; GitHub reports Apache-2.0); v2.76.0 on 2026-12-22. — [sbdchd/squawk](https://github.com/sbdchd/squawk)
- strong_migrations (MIT, last push 2026-12-09) flags removing a column, changing a type, renaming a column or table, non-concurrent index creation, foreign key or check constraints added with validation, volatile defaults, setting NOT NULL, and more; backfills are not detected automatically. It runs inside Rails with Active Record against PostgreSQL, MySQL or MariaDB. — [strong_migrations](https://github.com/ankane/strong_migrations)
- Atlas v0.38 (2025-10-28) removed `atlas migrate lint` from the free Starter plan; the Apache-2.0 Community build keeps the older lint engine. (vendor statement about own product) — [Atlas v0.38](https://atlasgo.io/blog/2025/10/28/v038-analyzers-pii-and-migration-hooks)
- Current Atlas docs say linting requires Pro and every method needs a dev database (`--dev-url`); `--git-base` and `--latest N` restrict scope. — [Atlas lint](https://atlasgo.io/versioned/lint)
- Atlas check families: BC (backward incompatible), DS (destructive), MF (data dependent) are not Pro-marked; constraint deletion, concurrent index, blocking table change and transaction checks are Pro. — [Atlas analyzers](https://atlasgo.io/lint/analyzers)
- django-migration-linter flags NOT NULL without default, dropped columns or tables, renames, column alters, unique constraints, and irreversible `RunPython`. — [incompatibilities](https://github.com/David-Wobrock/django-migration-linter/blob/main/docs/incompatibilities.md)
- It is Apache-2.0, v7.0.0 on 2026-11-15 (GitHub metadata), and runs as a Django app. — [django-migration-linter](https://github.com/David-Wobrock/django-migration-linter)
- Prisma 8 labels each migration operation `additive`, `widening`, `data` or `destructive` in plan output and JSON. (vendor claim; post 2026-07-30, updated December 2026) — [Prisma blog](https://www.prisma.io/blog/stop-your-ai-agent-dropping-your-database)
- Prisma also documents data-protection policy settings `dataLoss` and `accessWidening`. (undated) — [Prisma database policies](https://www.prisma.io/docs/orm/migrations/database-policies)
- `drizzle-kit push --force` auto-accepts data-loss statements; `--verbose` prints SQL; `--explain` is a dry run. — [Drizzle push](https://orm.drizzle.team/docs/drizzle-kit-push)

### Inferences
- Diff-only works for newly added SQL migration files (the whole file is in the diff). Prisma and Drizzle generated SQL migrations can be passed to Squawk when the database is Postgres.
- Suggested card mapping: non-concurrent index or missing NOT VALID -> "locks and online schema change"; rename/drop/type change -> "expand and contract"; missing lock timeout -> "lock queueing and timeouts"; backfill (UPDATE/INSERT in a migration) -> "backfills: batching and idempotency".
- ORM migrations in Python or Ruby cannot be judged safely by text rules alone; emit a low-confidence "schema change" tag from keywords (`remove_column`, `RemoveField`) and offer the framework linter as an optional step that runs project code.

### Gaps
- Which SQL dialects Squawk parses beyond Postgres was not checked (assume Postgres only). MySQL-specific free linters were not surveyed.
- Whether drizzle-kit has its own migration safety check was not established.
- Prisma GitHub metadata shows release 7.10.1 (2026-10-19) as latest, while the vendor blog says npm installs Prisma 8. The conflict was not resolved.

## 3. API and contract compatibility checkers

### Takeaway
Every checker is a two-version comparison, so it needs base and head copies of the contract file (or a build), not just the diff. For protobuf, OpenAPI and GraphQL this is cheap and local; for TypeScript the practical signal is a committed API Extractor report changing.

### Cited Findings
- `buf breaking` compares against any Buf input, including a local git branch (`--against '.git#branch=main'`). Apache-2.0, v1.76.0, 2026-12-03. — [buf breaking](https://buf.build/docs/breaking/)
- Its categories run FILE (default), PACKAGE, WIRE_JSON, WIRE, from strictest to most lenient, separating generated-code breaks from wire breaks. — [buf rules](https://buf.build/docs/breaking/rules/)
- oasdiff (Apache-2.0, v1.46.0, 2026-12-16) compares OpenAPI specs across git revisions; a hosted review workflow is a paid product. — [oasdiff](https://github.com/oasdiff/oasdiff)
- GraphQL Inspector (MIT, active December 2026) classifies changes as breaking, dangerous or non-breaking; inputs are files, URLs or git references. — [Inspector diff](https://the-guild.dev/graphql/inspector/docs/commands/diff)
- API Extractor writes a committed `<package>.api.md` signature report that changes only when the public contract changes, not on body edits. MIT. — [API report](https://api-extractor.com/pages/overview/demo_api_report/), [license](https://github.com/microsoft/rushstack/blob/main/apps/api-extractor/LICENSE)
- cargo-semver-checks (Apache-2.0 per GitHub metadata, v0.52.0, 2026-12-02) is a semver checker for Rust crates. — [cargo-semver-checks](https://github.com/obi1kenobi/cargo-semver-checks)

### Inferences
- Path rules alone (`*.proto`, `openapi*.yaml`, `*.graphql`, `*.api.md`) identify "public contract touched" from the diff. The checker only upgrades that to "breaking", which is what should select the "backward compatible API changes" card and a harder question.
- A changed `.api.md` file is a free, diff-only, high-precision signal in repos that already use API Extractor.

### Gaps
- oasdiff's number of checks and which tools detect TypeScript breaking changes without a committed report were not established.

## 4. Infrastructure, Kubernetes and CI analysis

### Takeaway
Terraform plan JSON is the only reliable source for create, replace and destroy, and the tool should accept one the user supplies rather than run Terraform. For GitHub Actions, zizmor and actionlint run offline on changed workflow files.

### Cited Findings
- Plan JSON `actions` values are `no-op`, `create`, `read`, `update`, `delete`, and `["delete","create"]` or `["create","delete"]` for replace; `replace_paths` names the attributes that forced it; produced by `terraform show -json <planfile>`. (undated official docs) — [JSON output format](https://developer.hashicorp.com/terraform/internals/json-format)
- Checkov scans a plan JSON (`checkov -f tfplan.json`), needs `terraform init` and `plan` to create it, can enrich with the source directory, and warns that plans may hold secrets. Apache-2.0, 3.4.15, 2026-12-13. — [Checkov plan scanning](https://www.checkov.io/7.Scan%20Examples/Terraform%20Plan%20Scanning.html)
- TFLint inspects source files without a plan; mostly MPL-2.0 with some BUSL-1.1 files in its `terraform` package; v0.66.0, 2026-11-08. — [TFLint](https://github.com/terraform-linters/tflint)
- Conftest runs user policies over configuration files; Apache-2.0, v0.71.1, 2026-10-06. — [Conftest](https://github.com/open-policy-agent/conftest)
- Trivy (Apache-2.0, v0.77.0, 2026-12-01) scans Terraform configuration and plan JSON (search snippet only, low confidence). — [Trivy Terraform](https://trivy.dev/docs/dev/guide/coverage/iac/terraform/)
- Trivy's ecosystem was compromised in March 2026 (CVE-2026-33634): malicious v0.69.4 binaries and re-pointed `trivy-action` tags; the advisory says pin actions to full commit SHAs. (2026-03-21) — [advisory](https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23)
- actionlint: MIT, v1.7.12 (2026-03-30); checks syntax, expression types, action inputs, script injection and hard-coded credentials. — [actionlint](https://github.com/rhysd/actionlint)
- zizmor: MIT, v1.33.1 (2026-11-22); audits template injection, credential persistence, excessive permissions, impostor commits. — [zizmor](https://github.com/zizmorcore/zizmor)
- zizmor is offline by default when no token is set, takes single files or directories, and emits versioned JSON (`json-v1`). — [zizmor usage](https://docs.zizmor.sh/usage/)
- dyff (MIT, v1.12.0, 2026-04-26) is a semantic YAML diff; `dyff between` compares two local files (release data from GitHub metadata; behavior from a search snippet, low confidence). — [dyff README](https://raw.githubusercontent.com/homeport/dyff/main/README.md)
- kube-linter: Apache-2.0, v0.8.3, 2026-03-10 (GitHub metadata only; behavior not read). — [kube-linter](https://github.com/stackrox/kube-linter)

### Inferences
- Card triggers: replace/delete in a plan -> "stateful resources and replacement"; `permissions:` or IAM policy changes -> "least privilege"; `pull_request_target`, `uses:` with a tag -> "CI supply chain". The Trivy incident is a good sourced story for the pinning card.
- Without a plan, say so: "Terraform files changed; effect on live resources unknown".
- Never run `terraform init/plan` on an unreviewed branch: it downloads and executes providers and usually needs cloud credentials. Treat a supplied plan as sensitive and never send it to a model without redaction.

### Gaps
- Helm and Kustomize rendering was not researched. OpenTofu plan format parity was not verified against OpenTofu docs.

## 5. Architecture and dependency rule checkers; how tools map changes to areas

### Takeaway
Layer and component membership is only knowable when the repository declares it (boundary config, Nx projects, CODEOWNERS, workspace packages) or the user does. Existing tools map changes to areas almost entirely by path globs.

### Cited Findings
- dependency-cruiser (MIT, v18.9.1, 2026-12-08) validates the dependency graph against user rules and outputs JSON, dot, mermaid and more. — [dependency-cruiser](https://github.com/sverweij/dependency-cruiser)
- eslint-plugin-boundaries (MIT, v7.4.5, 2026-11-25) assigns folders to element types and files to categories by pattern. — [eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries)
- Nx computes affected projects and tasks from files changed between base and head; `--files` works without git; MIT. — [Nx affected](https://nx.dev/docs/features/ci-features/affected)
- ArchUnit (Apache-2.0, v1.5.1, 2026-09-25, Java) and ArchUnitTS by LukasNiessen (MIT, v2.6.0, 2026-12-21) express architecture rules as tests (GitHub metadata; behavior not read). — [ArchUnit](https://github.com/TNG/ArchUnit), [ArchUnitTS](https://github.com/LukasNiessen/ArchUnitTS)
- actions/labeler (MIT, v7.0.0, 2026-07-21) maps labels from globs (`any-glob-to-any-file` and three variants) and branch-name regexps in `.github/labeler.yml`. — [actions/labeler](https://github.com/actions/labeler)
- CODEOWNERS uses gitignore-style patterns; the last matching pattern wins; file lives in `.github/`, root or `docs/`. — [GitHub docs](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners)
- Danger JS (MIT, 14.2.2, 2026-12-22) exposes created, modified and deleted paths, per-file diffs and glob `fileMatch` to user rules. — [Danger reference](https://danger.systems/js/reference.html)
- CodeRabbit attaches natural-language instructions to path globs and can run user ast-grep rules. (vendor docs) — [path instructions](https://docs.coderabbit.ai/configuration/path-instructions)
- CodeRabbit labels findings with six categories: functional correctness; security and privacy; data integrity and integration; performance and scalability; stability and availability; maintainability and code quality. (vendor docs) — [findings](https://docs.coderabbit.ai/explain/findings)
- Linear shows a risk score with four levels and up to 8 named risk areas supplied by Linear Review or a connected tool; the page names no default areas and does not say how Linear Review computes them. (vendor docs) — [Linear Reviews](https://linear.app/docs/reviews)

### Inferences
- Read the repository's existing declarations as data: CODEOWNERS, labeler.yml, workspace/package manifests, Nx `project.json`, boundary element patterns. These give "component touched" without running anything.
- dependency-cruiser, ESLint, Danger and Nx configs can be executable JavaScript. Running them from the PR head would execute unreviewed code; load from the base branch and only with opt-in.
- A newly added import edge between two declared components (compare base and head import lists of changed files) is a strong, cheap "architecture" teaching trigger and needs no full graph.
- Vendor categories are about defect types, not concepts, so they do not replace a concept taxonomy.

### Gaps
- No review product was found that publishes a default sensitive-path list; CodeRabbit's default path filters page returned 404.

## 6. Model-based tagging: accuracy, failure modes, cost

### Takeaway
Measured accuracy depends heavily on the task: a narrow binary judgment with the commit message reaches about 0.88 F1, while open multi-class commit typing and design pattern recognition are far weaker. I found no study measuring "which engineering concepts does this PR touch", so model tags must be treated as unvalidated suggestions.

### Cited Findings
- Tangled-change detection (binary: is this method diff part of the bug fix; 1,764 Java method changes): zero-shot F1 with diff only 0.767 (gpt-5) and 0.732 (gpt-4o); with commit message 0.879 and 0.877; embeddings plus MLP 0.906 leave-one-out. A misleading commit message can sway the label; some models had recall above 0.9 with precision below 0.76. (arXiv 2505.08263 v3, 2025-2026) — [paper](https://arxiv.org/html/2505.08263v3)
- Conventional commit typing (3,200 commits from one repository, open models): best accuracy/F1 0.615/0.471 (Mistral-7B few-shot) and 0.575/0.547 (DeepSeek-R1-32B few-shot). (arXiv, 2026-05; one repo, small older models) — [paper](https://arxiv.org/html/2605.02033v1)
- Design patterns: a study of code LLMs reports their pattern understanding is limited (ICSE 2025 workshop). The "about 38.81% best classification accuracy over 12 patterns" figure came from a search snippet only (low confidence). — [arXiv 2501.04835](https://arxiv.org/abs/2501.04835)
- Architectural tactics: ChatGPT reached 28.25% precision for tactic detection on five large systems (search snippet only, low confidence, year not confirmed). — [record](https://core.ac.uk/outputs/672495453)
- Architectural decision violations (980 ADRs, 109 repos): accuracy strong where the decision is inferable from code, weaker for implicit or deployment-oriented ones; no percentages in the abstract. (arXiv, 2026-02) — [abstract](https://arxiv.org/abs/2602.07609)
- Related task, vulnerability finding at project scale: LLM and traditional tools both had very high false discovery rates (best about 85.3%), and LLM tools used up to hundreds of millions of tokens per project. 385 warnings were labeled by hand. (arXiv, 2026-01) — [paper](https://arxiv.org/html/2601.19239v1)

### Inferences
- Failure modes to design for: over-tagging, anchoring on the PR description or commit message (in agent-written PRs that text is produced by the same agent), and weakness on anything not visible in the hunk (deployment, organisation).
- A model may: tie an already triggered card to exact lines (verify the quoted lines exist), or propose an extra concept labelled "model suggestion". It may not remove a rule tag, lower review depth, or create graded questions on its own.
- Send one diff plus a closed list of concept ids per PR; this is bounded and cacheable, unlike agentic project-wide analysis.
- Build a small labelled set of real PRs and measure precision per concept before trusting either rules or model.

### Gaps
- No accuracy study of current frontier models for multi-label concept or risk-area tagging of PR diffs.
- No per-PR cost figure from a primary source.

## 7. Signals that need no language parsing, and how brittle they are

### Takeaway
Paths, file types, manifest entries and SQL/config keywords cover many concepts from the diff alone, but they detect mentions, not behavior. Show the evidence and a confidence level with every tag.

### Cited Findings
- Application Inspector, a mature library/keyword classifier, ships a rule that matches the bare string `django` in code or comments. — [database.json](https://github.com/microsoft/ApplicationInspector/blob/main/AppInspector/rules/default/data_handling/database.json)
- Labeler, CODEOWNERS and CodeRabbit path instructions all rely on path globs. — [labeler](https://github.com/actions/labeler), [CODEOWNERS](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners), [CodeRabbit](https://docs.coderabbit.ai/configuration/path-instructions)

### Inferences (all of this table is design judgment, not measured)

| Signal tier | Concepts it can trigger | Typical failure |
|---|---|---|
| Path and file type | migration, CI pipeline, IaC, dependency change, contract file, auth directory | misses unconventional layouts; false hits on fixtures, docs, vendored code |
| Manifest diff (package.json, lockfile, go.mod) | new dependency; queue, cache, auth, flag libraries | library added but unused; wrapped in an internal package |
| Added/removed import lines | cache, queue consumer, feature flag, auth | change uses a client imported elsewhere |
| SQL keywords and config keys (`BEGIN`, `FOR UPDATE`, `DROP`, `ttl`, `retries`, `permissions:`) | transaction, lock, cache expiry, retry, least privilege | comments, strings, unrelated identifiers |
| AST patterns on changed files (ast-grep) | retry loop without backoff, `Promise.all` over writes, transaction callback | language specific; misses helpers |
| Checker on base and head | breaking API change, unsafe migration | needs the tool installed and the right dialect |
| Model | idempotency, cache invalidation, race conditions | see section 6 |

- Confidence tiers: "confirmed" (checker or plan result), "likely" (path or AST), "possible" (keyword, import, model). Only the first two should drive review depth or the one written question; "possible" can show a card link.
- Strip comments and strings before keyword matching where a parser exists; exclude tests, fixtures and generated files by default but still account for those hunks.
- Removal matters: a deleted lock, check, retry cap or timeout is visible only in the "-" lines, so match both sides.
- Absence concepts (no idempotency key on a new consumer) cannot be proved by rules; phrase the card as a question.
- A per-repository override file (path -> concept) is cheaper and more precise than more clever heuristics.

### Gaps
- No published measurement of precision or recall for keyword or import-based concept tagging was found.
