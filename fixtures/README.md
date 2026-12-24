# Fixtures

`prs/` holds merged public pull requests as `PrInfo` JSON, fetched from the GitHub REST API. `body` and `author` are left out, so the page shows no description. The patch text belongs to the projects below and stays under their licenses. The `title` and `headOwner` fields are not GitHub data: they were written by hand, each title from the branch name and each head owner as the repository owner.

| File | Source | License | Copyright |
| --- | --- | --- | --- |
| `sql-migration.json` | https://github.com/triggerdotdev/trigger.dev/pull/4588 | [Apache-2.0](https://github.com/triggerdotdev/trigger.dev/blob/main/LICENSE) | 2023 Trigger.dev |
| `ci-workflow.json` | https://github.com/honojs/hono/pull/5670 | [MIT](https://github.com/honojs/hono/blob/main/LICENSE) | 2021-present Yusuke Wada and Hono contributors |
| `docs-only.json` | https://github.com/honojs/hono/pull/5527 | [MIT](https://github.com/honojs/hono/blob/main/LICENSE) | 2021-present Yusuke Wada and Hono contributors |
| `renamed-file.json` | https://github.com/cli/cli/pull/14116 | [MIT](https://github.com/cli/cli/blob/trunk/LICENSE) | 2019 GitHub Inc. |
| `stack-bottom-auth.json` | https://github.com/better-auth/better-auth/pull/13094 | [MIT](https://github.com/better-auth/better-auth/blob/main/LICENSE.md) | 2024-present Bereket Engida |
| `stack-top.json` | https://github.com/better-auth/better-auth/pull/13095 | [MIT](https://github.com/better-auth/better-auth/blob/main/LICENSE.md) | 2024-present Bereket Engida |

`stack-bottom-auth.json` is both the auth change and the lower layer of the two-PR stack: `stack-top.json` has its head branch as base branch.

`meetings/prs/` holds two open pull requests in the invented repository `octo/widgets`. They are not GitHub data: both were written for this project, and each adds a `catch` that does nothing.

`threads/` holds review comments in the shape of the GitHub REST API, one file for the PR fixture of the same name. They are not GitHub data: the logins and the comments are invented.

`cards/` holds four teaching cards in the card file format. They are test data written for this project, not the cards the tool ships, and their status fields are set for the tests.

`guides/` holds guides for two of the PR fixtures, one file for the unit named after its bottom PR. They were written by hand, not by a model. Their quotes are lines of those PR fixtures and stay under the same licenses.

`meetings/cases.json` holds two study cases in the public case format, and `meetings/case-prs/` holds their two pull requests, `note-lookup.json` in `octo/notes` and `rate-fetch.json` in `octo/rates`. The repositories and the code are invented. They are not GitHub data: all of it was written for this project.
