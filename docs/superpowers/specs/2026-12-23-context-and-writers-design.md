# Context for a change, and a choice of writer

Date: 2026-12-23. Status: draft for review.

Three changes to the page of one unit:

- **A. Context.** Before the guide, show why the change is made and where it sits in the system.
- **B. Writers.** Let the owner choose in the page which provider, which access (plan sign-in or API key) and which model writes the guide and the answers.
- **C. No token numbers.** The page stops showing token counts, character counts and the daily limit.

## Why

The guide tells the owner how to read the diff. It does not tell them what the change is for, which part of the system it is in, what depends on that part, or what happened there before. Reviewers ask for exactly this (rationale and code context are the most frequent information needs in code review studies). The owner often has this knowledge already, in the pull request description, in a tracker, or in their own notes and indexes. The tool does not show it.

The owner also has more than one model subscription. Today the route and the model are edited by hand in the settings file.

## Floors that stay

- Read only toward GitHub: `gh api --method GET` only.
- No verdict words, no score, no percentage. The tool never says why the author chose something.
- Text from a pull request, from a model or from a command renders as plain text. No HTML, no remote images, no Markdown engine.
- The tool stores no code text and no context text on disk.
- Nothing in a reviewed repository changes what the tool does. A command runs only when the owner's settings file names it.
- Facts about a private repository never go into this project's files, tests or fixtures.
- The settings file holds no API key. The page never reads, shows or stores a key.
- A model never gets tools. Text in a pull request cannot make a writer read a file or run a command. Where a provider cannot guarantee this, the page says so before the owner chooses it.

Two older sentences in the first design change: "No standing architecture map or repository wiki" becomes "The tool keeps no architecture map. It can show what the owner's own command returns." "Ticket text is not read" becomes "The tool reads no tracker. The owner's command can."

## A. Context

### What the owner sees

A section **About this change** between the header of the unit and the guide. It is there with and without a guide. Each part names its source.

1. **Why.** The description of each pull request of the unit, bottom of the stack first. Label: "From the pull request description, written by `<author>`. prg did not check it against the code." Headings, list items, paragraphs and code blocks keep their shape as plain text. HTML comments, images and other HTML are left out and counted ("2 images not shown"). The first 12 blocks show; "Show all" opens the rest. No description: "This pull request has no description."
2. **Changed areas.** One row for each area: path, number of files, lines added and removed, number of new files. An area is the first two path segments (one segment for a file at the root). Label: "From the changed file paths."
3. **Sections from the owner's command**, if the settings name one for this repository. Each section has a title, a source label and optional "as of" text, then short items with optional links. Label: "From your context command `<name>` · `<source>`".
4. **A failure line** in place of 3 when the command did not answer: reason and the first line of its error output. The rest of the page works.
5. A closing line: "Nothing in this section is sent to a model."

The section loads after the unit view, by its own request, so a slow command never delays the page. A "Run again" button repeats the command.

### Why a command, and not a built-in integration

The owner's knowledge of a private system lives outside this project: a tracker, a notes folder, a code index. An integration for each would put one company's tools into an open project, and would need write-capable credentials. A command keeps all of that on the owner's side. The project defines only a small JSON contract.

Alternatives that were set aside:

- A folder of Markdown files matched by path: cannot follow a ticket id, cannot ask an index, goes stale.
- Built-in tracker clients: scope, credentials, and a different one for each user.
- Let the model write the context: it would invent the reason for a change. That is the failure the first design forbids.

### Types (core, pure)

```ts
// types.ts, PrInfo gains
readonly author: string | null;
readonly body: string | null;
readonly labels: readonly string[];

// context.ts
export const CONTEXT_LIMITS = {
  body: 20_000, shownBlocks: 12, areas: 12,
  sections: 8, items: 12, title: 80, source: 80, asOf: 80, text: 600,
  links: 4, label: 60, url: 300, notes: 6, note: 300, stdout: 262_144,
} as const;

export type BodyBlock =
  | { readonly kind: "heading"; readonly text: string }
  | { readonly kind: "item"; readonly text: string; readonly depth: 0 | 1 | 2 }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "code"; readonly text: string };

export interface BodyView {
  readonly blocks: readonly BodyBlock[];
  readonly left: { readonly comments: number; readonly images: number; readonly html: number };
  readonly cut: boolean;
}
export function bodyView(body: string | null): BodyView | null;

export interface AreaView {
  readonly path: string;
  readonly files: number;
  readonly added: number;
  readonly removed: number;
  readonly newFiles: number;
}
export function areasOf(files: readonly ChangedFile[]): { readonly areas: readonly AreaView[]; readonly more: number };

export interface PrContext {
  readonly ref: string;
  readonly title: string;
  readonly author: string | null;
  readonly headBranch: string;
  readonly baseBranch: string;
  readonly labels: readonly string[];
  readonly description: BodyView | null;
}

export const ContextReply: z.ZodType<…>;   // the contract below, strict, with the limits above
export interface ContextSection { title; source; asOf?; items: readonly { text; links: readonly { label; url }[] }[] }

export type ExtraContext =
  | { readonly state: "none" }
  | { readonly state: "ok"; readonly command: string; readonly sections: readonly ContextSection[]; readonly notes: readonly string[] }
  | { readonly state: "failed"; readonly command: string; readonly reason: "not_found" | "timeout" | "exit" | "too_large" | "bad_output"; readonly detail: string };

export interface UnitContext {
  readonly prs: readonly PrContext[];
  readonly areas: readonly AreaView[];
  readonly moreAreas: number;
  readonly extra: ExtraContext;
}
```

`bodyView` guarantees: no `<` tag survives as markup (tags are removed and counted), bidi controls are escaped by the same function the page uses for all outside text, the result is at most `CONTEXT_LIMITS.body` characters and `cut` says when text was dropped. Its limit: it is not a Markdown parser. Tables, links and emphasis stay as the characters the author typed.

### The command contract

Settings, for each repository:

```json
"contextCommand": { "owner/repo": { "command": ["/abs/path/to/program", "arg"], "timeoutMs": 8000 } }
```

`command[0]` is an absolute or `~/` path. No shell. `timeoutMs` 500 to 30000, default 8000. Two entries that name the same repository in different letter case and differ: none is used and the page says so.

The tool starts the program with an empty temporary working directory, the owner's environment without model keys (`ANTHROPIC_*`, `OPENAI_*`, `GEMINI_*`, `GOOGLE_API_KEY`, `CODEX_*`), and this JSON on stdin:

```json
{ "version": 1, "repository": "owner/repo", "unit": "owner/repo#12",
  "prs": [ { "number": 12, "url": "https://github.com/owner/repo/pull/12", "title": "…", "body": "…",
             "author": "…", "headBranch": "…", "baseBranch": "…", "labels": ["…"],
             "files": [ { "path": "…", "status": "added", "added": 10, "removed": 2 } ] } ] }
```

Pull request text reaches the program only on stdin, never as an argument. The program prints one JSON object:

```json
{ "version": 1,
  "sections": [ { "title": "Ticket", "source": "tracker, synced 2 h ago", "asOf": "optional",
                  "items": [ { "text": "…", "links": [ { "label": "…", "url": "https://…" } ] } ] } ],
  "notes": [ "index is 3 commits behind the base" ] }
```

Unknown keys, a wrong version, more than the limits, a URL that is not `https://`, output above 256 KiB, a non-zero exit or the timeout give `state: "failed"` with a reason. The tool kills the whole process group on timeout, on "Run again", when the request is dropped and when prg ends.

The answer is kept in memory for the loaded unit and its commits. It is not written to disk and not sent to a model.

### Server and page

- `gh.ts`: `pullSchema` also reads `body`, `user.login`, `labels[].name`. No new call. Fixtures and `fixtures-runner` gain the three fields (invented text only).
- `GET /api/unit/context?ref=…&again=0|1` returns `UnitContext`. Same token, Host and Origin checks as the other routes.
- `web`: `context-block.tsx`, shown by `unit-stream.tsx` above the guide. Links are `<a href target="_blank" rel="noreferrer">` and only for `https://` URLs that passed the check.

### What can go wrong, and what stops it

| Failure | Guard |
| --- | --- |
| The description claims something the code does not do | The label says prg did not check it. The guide is still written only from the diff. |
| Text in a description or in command output injects markup or a link | Plain text only; tags removed; `https://` only; content security policy unchanged; a test renders hostile text. |
| A repository makes the tool run a program | The command comes only from the owner's settings file. |
| A slow or broken command blocks review | Own request, timeout, failure line. |
| Private context leaks into the project | Fixtures use invented text; the adapter for a private system lives outside this repository. |
| Context text reaches a model or the disk | Not part of the model source; e2e check that no context text is written under the config and record folders. |

## A, final amendments after review

Reviewers attacked part A from four sides and a judge checked each claim against the code. Where this section and the text above differ, this section wins.

### Edits to the text above

1. **Floors that stay**, replace the first two bullets:
   - "prg itself is read only toward GitHub: `gh api --method GET` only."
   - "prg's own words, and the guide and answers it asks for, hold no verdict, score or percentage, and never say why the author chose something. Text quoted from the pull request or from the owner's command is shown as written, under its source."
2. **Floors that stay**, "stores no code text" bullet, begin with "prg stores". "A model never gets tools" bullet, add: "This covers the models that prg calls. It does not cover the owner's context command, which runs with the owner's full rights."
3. **Floors that stay**, replace the sentence on older text:
   - First design :30 and the ticket part of :111 change as already written. Keep "prg reads no local uncommitted work" in :111.
   - README :115 becomes "The page shows a short section about the change, then the guide."
   - README "Settings": the new key, its rules for repeated and renamed repositories, and "update prg on every machine before you add this key".
   - README "What leaves your machine": "Opening a unit of a repository with a `contextCommand` runs that program. It gets the titles, descriptions, authors, branches, commit ids and file paths. prg does not limit what it does with them. Check your employer's rules first."
   - `fixtures/README.md`: "`body` and `author` are left out, so the page shows no description."
4. **What the owner sees**, replace items 1 to 5 with section 3 below. Replace the last paragraph with: "The description and the folders come with the unit view. Only the command has its own request. If the page is still at the top when its answer arrives, the sections open. If the reader has scrolled, they arrive as one closed line, 'Context is ready (n sections)'. 'Run again' repeats the command and is disabled while it runs."
5. **Why a command**, replace the first alternative: "A folder of Markdown files matched by path: it can follow a ticket id, but it cannot compute what depends on the changed files. A command can read such a folder." Add: "Later: file history from GitHub, and the owner's own marks per folder."
6. **Types**:
   - `PrInfo` gains `author` and `body` only.
   - Remove `AreaView`, `areasOf`, `PrContext`, `UnitContext` and `shownBlocks`. Add the types in section 4.
   - Limits: `preview: 600, stackPreview: 200, folders: 12, detail: 300, stderr: 4096`.
7. **`bodyView` guarantees**, replace: "Outside code spans and fences it removes HTML comments, images and a fixed list of real HTML tag names, and counts them. Every other `<…>` stays as typed. Line breaks inside a text block stay. Bidi controls are escaped. The result is at most `CONTEXT_LIMITS.body` characters, and `cut` says when text was dropped. Safety comes from plain text nodes, not from the removal."
8. **Command contract, settings**:
   - Add optional `name` (at most 40 characters, default: the file name of `command[0]`). `~/` is expanded only in `command[0]`.
   - "The same key twice is refused, as for `modelRoute`."
   - "Two entries that differ only in letter case but not in value: none runs. If GitHub names another repository for any layer, or names none: none runs. The page says which."
9. **Command contract, environment**, replace the wildcard list: "without `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `OPENAI_API_KEY`, `CODEX_API_KEY`, `GEMINI_API_KEY` and `GOOGLE_API_KEY`. Base-URL and home variables stay, so a work gateway is not bypassed. This is not a sandbox."
10. **Command contract, stdin**: add `headSha` to each PR and `previousPath` to each file. Rename `added`/`removed` to `additions`/`deletions`. Remove `labels`. Change the example note to "index is 3 commits behind main".
11. **Command contract, failures**, replace the paragraph:
    - "An unknown key, a wrong version, a wrong shape, output that is not JSON, output above 256 KiB, a non-zero exit or the timeout give `failed`."
    - "Text over a limit is clipped with a mark. Extra items and bad links are dropped. prg adds a note for each kind."
    - "A link must parse with `new URL`, use `https:`, hold no user name, password, control or bidi character. prg uses the normalized address and shows the host beside the label."
    - "`detail` is one plain line of at most 300 characters: for `exit`, the last non-empty line of stderr; for `bad_output`, the field path and the kind of problem, never the output."
12. **Command contract, process**, add:
    - "prg drains stderr and keeps the last 4 KiB. It ignores stdin errors. It kills the group as soon as stdout passes its cap."
    - "At the deadline it kills the group with SIGKILL, destroys the pipes and answers, also when the program has not closed them. It kills the group after a normal exit too, and when prg ends. A child that starts its own session can survive."
13. **Command contract, memory**, replace: "prg keeps the last good answer of each unit in memory, under a hash of the command and its exact input. One run exists per key. Later requests join it, 'Run again' included. It is killed when the last waiter leaves. A failure is not kept. The route does not wait in the queue for marks."
14. **Command contract**, add **Rules for the author of a command**:
    - All input is written by strangers. Never put it in a shell, or in a prompt for a model that has tools.
    - Pass paths after `--`, and do not open paths built from the input.
    - Take ticket ids from the branch or title before the description.
    - Keep the program outside every repository you review.
    - Put the reason first, then the place in the system. The first two sections open by themselves.
    - Say in `source` how an item was matched. If nothing matched, say what you looked for.
    - Write "no package imports it (runtime calls not checked)", not "nothing depends on it".
    - Leave out earlier review findings.
15. **Server and page**, replace:
    - "`pullSchema` also reads `body` and `user.login`, both optional. `fixtures-runner` defaults both to null."
    - "`GET /api/unit/context?ref=…&again=0|1` returns `CommandAnswer`. Unexpected errors on this path are logged as stack frames only."
    - "The page uses a separate `ContextApi` with an abort signal."
16. **What can go wrong**:
    - Markup row: replace "tags removed" with "plain text nodes; links parsed and shown with their host".
    - "A repository makes the tool run a program" row: add "The README says to keep the program outside reviewed repositories."
    - Last row: "The e2e check uses sentinel words in the description and in the command output. It looks for them in the config folder, the record folder, the terminal output and the model source."
17. **Add "Deliverable outside this repository"**: "The owner's private adapter, accepted against three real pull requests. Section order: Why, Where it sits and what uses it, Project, Before this."

### The section as the owner sees it (final)

It sits between the unit header and the guide, under the heading **About this change**.

1. **Description. Open, short.**
   - One PR: up to the second heading or 600 characters, whichever comes first. A stack: 200 characters per PR, bottom first. "Show all" is closed.
   - Label: "Description of #12, opened by `<login>`. A person, an agent or a bot may have written it. prg did not check it against the code."
2. **Changed folders. One open line.** "`packages/a/src` 8 files (6 new) · `apps/b` 2 files". The first 4 show; the rest are closed.
3. **From your command.** Present only when the settings name one. The first two sections are open; the others and the notes are closed.
   - While it runs: one line, "Asking `<name>`…".
   - Label: "From your context command `<name>` · `<source>`. prg did not write or check it. It may include model text."
   - Below it: "prg does not send the description or this output to a model. It cannot see what your command does."
4. **Failed or refused. One line** in place of 3, with "Run again" for a failure.

Then the guide, as today.

### Types and build split (final)

**Step 0, alone and first.** Types and stubs only: `core/src/context.ts`, `core/src/index.ts`, `types.ts`, `views.ts`, and every `PrInfo` literal in the tests so that typecheck passes. `gh.ts` maps both new fields to null for now.

```ts
// PrInfo
readonly author: string | null;
readonly body: string | null;

interface FolderView { path: string; files: number; newFiles: number }  // path "" = top folder
interface DescriptionView { pr: number; author: string | null; preview: BodyView | null; full: BodyView | null }
type CommandState =
  | { state: "none" }
  | { state: "refused"; reason: "two_entries" | "other_repository" }
  | { state: "set"; name: string; key: string };
interface AboutView { descriptions: readonly DescriptionView[]; folders: readonly FolderView[]; moreFolders: number; command: CommandState }
// UnitView gains: about?: AboutView

type CommandAnswer =
  | { state: "ok"; key: string; sections: readonly ContextSection[]; notes: readonly string[] }
  | { state: "failed"; key: string; reason: "not_found" | "timeout" | "exit" | "too_large" | "bad_output"; detail: string };

bodyView(body: string | null): BodyView | null
bodyPreview(view: BodyView, chars: number): BodyView
foldersOf(files: readonly ChangedFile[]): { folders: readonly FolderView[]; more: number }
aboutOf(prs: readonly PrInfo[], command: CommandState): AboutView
readReply(stdout: string): { ok: true; sections; notes } | { ok: false; detail: string }
```

`foldersOf` groups by at most two directory segments, never the file name. It shows each group's deepest common directory and counts distinct paths.

**Then three pieces at once:**

- **Piece 1, core and GitHub read.** New `body-view.ts`, `folders.ts`, `context-reply.ts` and their tests; `gh.ts`, `gh.test.ts`, `fixtures-runner.ts`, `fixtures/README.md`.
- **Piece 2, command and server.** `settings.ts`, new `process-group.ts` (extracted from `cli-client.ts`), new `context-command.ts`, `workbench.ts` (adds `about` in `viewOf`, computes the key, adds the `context` method), `server.ts`, their tests, new `context.e2e.ts`, `README.md`, and first design :30 and :111.
- **Piece 3, web.** `api.ts` (optional signal on `createSender`), new `context-api.ts`, new `context-block.tsx` and test, `unit-screen.tsx`, `unit-stream.tsx`, `app.tsx`, `main.tsx`, `unit.css`, `views.fixtures.ts`.

**Contract between pieces 2 and 3:**
- `GET /api/unit/context?ref=<encoded owner/repo#n>&again=0|1` with the token header returns 200 and `CommandAnswer`. Errors are `{error}` with 400, 401, 409 or 502. It returns 409 when `about.command.state` is not `set`.
- `ContextApi.context(id: string, again: boolean, signal: AbortSignal): Promise<CommandAnswer>`, passed as the optional `App` prop `context`.
- The page asks when `about.command.key` changes, and drops an answer whose key differs. The key changes only with the command or its input, so a mark does not run the command again.
- `BodyView` text is already bidi-escaped. The page applies `showBidi` to all other strings.

The private adapter can start after step 0, in its own place outside the repo. The e2e run needs all three pieces.


## B. Writers

### What the owner sees

On the unit page, in the panel that starts a guide and beside the question box, one line: **Writer: Claude · plan sign-in · opus** with a "Change" button. "Change" opens three choices:

1. **Provider:** Claude, Codex, Antigravity. Each says where the code goes (Anthropic, OpenAI, Google).
2. **Access:** "Plan sign-in" (the provider's own command line, with the sign-in the owner already has) or "API key" (a key from the environment that prg was started with). Each says if it is ready, and if not, the one step that makes it ready ("Run `codex login` in a terminal", "Start prg with `CODEX_API_KEY` set"). prg never shows, reads into the page or stores a key.
3. **Model:** the list the provider's command line reports, plus "default of the provider". No model id is fixed in prg's code.

The first time a repository changes to another provider, the page asks once: "The changed code of `owner/repo` will go to OpenAI through your Codex sign-in. Check your employer's rules." with "Use Codex" and "Cancel".

A provider whose command line keeps a tool that prg cannot remove says so in the list: "Codex keeps one tool that prg cannot remove. In prg's tests it cannot read files or run commands."

The choice is for one repository. It applies to the next guide and the next question. A stored guide stays and still names its writer.

The page can change the writer only for a repository that the settings file already allows live model calls for (`modelRoute` `cli` or `api`). `off` and `agent` stay a decision made in the settings file; the page says which line to add.

### Types (core)

```ts
export const PROVIDERS = ["claude", "codex", "antigravity"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const ACCESSES = ["plan", "key"] as const;
export type Access = (typeof ACCESSES)[number];

export const WriterChoice = z.strictObject({
  provider: z.enum(PROVIDERS),
  access: z.enum(ACCESSES),
  model: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/).nullable(),
});
export type WriterChoice = z.infer<typeof WriterChoice>;

export interface AccessView { readonly access: Access; readonly ready: boolean; readonly how: string | null }
export interface ProviderView {
  readonly provider: Provider;
  readonly name: string;          // "Claude"
  readonly goesTo: string;        // "Anthropic"
  readonly accesses: readonly AccessView[];
  readonly models: readonly string[];
  readonly keptTool: string | null;
}
export interface WritersView {
  readonly choice: WriterChoice;
  readonly canChange: boolean;    // false when the settings file has the route off or agent
  readonly providers: readonly ProviderView[];
}
export const WriterRequest = z.strictObject({ ref: z.string(), choice: WriterChoice, confirmed: z.boolean() });
```

Guarantee: a `WriterChoice` is the only thing that selects a client, so a call cannot go to a provider that the choice does not name. Limit: it does not prove the sign-in behind that provider is the plan and not a key; each client checks that itself (below).

### Where the choice lives

- `settings.json` keeps `modelRoute`. `cli` means Claude with plan sign-in, `api` means Claude with an API key, as today. These are the defaults when the page has made no choice. `model.id` loses its `claude-` rule and is the default model for Claude only.
- The page's choices go to a new file `writers.json` in the config folder, mode 0600, one entry for each repository (lower case), written whole through a temporary file and a rename. prg never rewrites `settings.json`.
- `GET /api/writers?ref=…` returns `WritersView`. `POST /api/writers` takes `WriterRequest`; 409 when `canChange` is false, when the access is not ready, or when the provider is new for the repository and `confirmed` is false.

### Clients

One `ModelClient` (the existing interface) for each provider and access. The guide check, the one retry, the question thread and the "one guide for one set of commits" rule do not change.

| Choice | How the call is made |
| --- | --- |
| Claude, plan | The existing command-line client. The child environment loses `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_PROFILE`, `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY`. The first event must report that no key is in use; if it reports a key or a Console sign-in, the call is stopped and the page says the plan sign-in is not the one in use. |
| Claude, key | The existing SDK client. |
| Codex, plan | `codex exec --json --skip-git-repo-check --ephemeral --ignore-user-config --ignore-rules -s read-only`, approvals never, web search off, project documents off, every tool feature disabled, a model catalog file that sets every model to no shell and no tools, the system text as a model instructions file, `-m <model>`, the effort as `model_reasoning_effort`, `--output-schema` for the guide, the prompt on stdin. `CODEX_HOME` is a folder that prg owns and that holds only a link to the owner's sign-in file, so no global instruction file is read. `CODEX_API_KEY` and `CODEX_ACCESS_TOKEN` are removed from the child environment. `forced_login_method` is never passed: it can delete the saved sign-in. |
| Codex, key | The same, with `CODEX_API_KEY` in the child environment, taken from `CODEX_API_KEY` or `OPENAI_API_KEY` of prg's own environment. |
| Antigravity, plan | `agy --input-format stream-json --output-format stream-json --agent <name> --disable-slash-commands --no-server --model <model> --print-timeout <t>`, in an empty working folder that holds one agent file (no default parts, no tools, or only `finish` when a schema is wanted; the file body is the system text), with a private settings folder that holds only links to the sign-in files, so no MCP server, hook or instruction file starts. The answer is read from `structured_output` when a schema is used. |
| Antigravity, key | The same, with the provider setting for one run and `GEMINI_API_KEY` in the child environment. |

Every command-line client: no shell, an empty temporary working folder, the prompt only on stdin with `@` escaped, the whole process group killed on stop, on timeout and when prg ends, and a hard time limit. Text streams when the provider streams (Claude, Antigravity); Codex gives the answer whole.

Each client maps the provider's failures to the existing error codes (not installed, not signed in, key refused, unknown model, rate or plan limit, network). The page never shows the provider's raw status text.

**Ready or not** is found without a model call: `claude auth status`, `codex login status`, `agy login --status` (exit code only), and the presence of the key variable in prg's environment. Results are kept for one minute.

**Models** come from `codex debug models` and `agy models`. For Claude the list is the aliases the command line accepts plus the id in the settings file. The lists are kept for ten minutes.

**Effort:** the settings keep `guideEffort` and `askEffort`. Each client maps them to what its model accepts, lowering to the nearest level it supports.

### Tools: what is true for each provider

| Provider | Tools left | Proof kept in the tests |
| --- | --- | --- |
| Claude | None (one output tool when a schema is used) | Existing |
| Codex | One (`request_user_input`), which fails in this mode | A test starts the client with a fake `codex` and asserts every flag; a second test runs the real command line, when it is installed, against a local fake model server that asks for a shell call and a file read, and asserts both are refused and that a canary file's content is not in the request |
| Antigravity | One (`manage_task`), with nothing to manage | The same two tests with `agy` |

The second kind of test also sends a prompt that holds `@/path/to/canary` and asserts that the canary's content does not reach the request. If that test fails for a provider, that provider is not offered.

### C. No token numbers

The page no longer shows: tokens of a guide or an answer, "Today: n of m tokens", characters sent, characters written. The line before sending keeps what is sent and to whom: "Goes to OpenAI through your Codex sign-in: 9 hunks · gpt-… (medium)".

`model.dailyTokens` stays as a guard for API-key access only, where each token is paid. It is not shown. When it stops a call, the error says so and names the setting. Plan access has no token guard; the provider's own limit applies and its message is shown as "the plan limit of the provider is reached".

### What can go wrong, and what stops it

| Failure | Guard |
| --- | --- |
| A "plan" call is billed to a key or a Console organisation | Key and profile variables removed from the child; Claude's first event is checked; Codex key variables removed; never `forced_login_method` |
| Text in a pull request makes a writer read files or run commands | Tools off by flags, owned home folders, empty working folder, `@` escaped, the real-binary tests above; the kept tool is named in the page |
| The owner's global agent instructions or MCP servers leak into a call or change it | Owned `CODEX_HOME`; private Antigravity settings folder; Claude's existing flags |
| A saved sign-in is damaged | Sign-in files are linked, never copied or written by prg; no login or logout command is ever run |
| Work code goes to a provider the owner did not mean | Choice for each repository; one confirmation for a new provider; `off` only in the settings file |
| A provider's command line changes its flags | Flag tests; a failed start shows "this version of `codex` is not supported" with the version; the other providers keep working |
| A key reaches the page, a log or a file | Keys are read only from prg's environment into the child environment; tests grep responses, logs and the config folder for a sentinel key |

## B and C, final amendments after review

Reviewers attacked parts B and C from four sides and a judge checked each claim against the code and the command lines. Where this section and the text above differ, this section wins.

### Edits to the text above

**Floors that stay**
1. "The tool stores no code text…": add "The private folders that Codex and Antigravity need exist for one call and are removed after it."
2. "A model never gets tools": add "prg checks this for each version of `codex` and `agy` against its own local test server before it offers that provider."

**B, What the owner sees**

3. Replace the first line example with "**Writer: Claude · plan sign-in · claude-opus-5-6**". Add "While a guide runs, the line names the writer of that run."
4. Item 2, replace with: "**Access:** 'Plan sign-in' or 'API key'. Each names what pays: 'the sign-in of `codex` on the machine where prg runs', or the variable or profile, such as `OPENAI_API_KEY`, 'billed for each call'. If it is not ready, one sentence says why and what to run on that machine. 'Check again' repeats the check. prg never shows, reads into the page or stores a key."
5. Item 3, replace with: "**Model:** the list that the provider's command line reports for this access. For Claude: the model of the settings file, and with plan sign-in also `opus`, `sonnet`, `haiku`. The page always shows a concrete id and the effort that will be used."
6. Replace the confirmation paragraph with: "The page asks once for each repository and each pair of provider and access: 'Send code of `owner/repo` to OpenAI? prg uses your Codex sign-in on the machine where it runs. It also sends code by itself when you open a unit that has no guide. Check your employer's rules.' For a key: 'The key in `OPENAI_API_KEY` is billed for each call.'"
7. Add: "**First use.** Until the owner has pressed 'Write a reading guide' or saved a writer for a repository, prg starts nothing by itself there. The page says: 'Nothing is sent until you press the button. After that, prg starts guides for `owner/repo` by itself.' The press counts as the confirmation for the writer that the line names."
8. Replace the kept-tool sentence with: "Codex keeps one tool that prg cannot remove, a question to you. It fails here." and "Antigravity keeps one tool that prg cannot remove, for background tasks. It has none to work on."
9. Replace "It applies to the next guide… names its writer" with: "It applies to the next guide and the next question. A running guide keeps its writer. A question thread ends when the writer changes. A stored guide names its writer. A new guide replaces it; the button says 'Write it again with Codex' and the line below says 'This replaces the guide by Claude.'"

**B, Types:** replace the block with section 3 below. In "Limit", replace "each client checks that itself (below)" with "each provider module checks that before every call".

**B, Where the choice lives**

10. Replace "`model.id` loses its `claude-` rule and is the default model for Claude only" with "`model.id` keeps its `claude-` rule and is for Claude only."
11. Add to the `writers.json` bullet: "An entry holds the choice, the efforts of its model, the confirmed pairs, and the `modelRoute` value it was made under. If that value differs now, the entry does not count. If the file cannot be read, prg makes no call and says so. prg reads the file again before each write, and writes one at a time."
12. Replace the routes bullet with the contract in section 3.
13. Add: "prg reads the choice once for each guide job or question. Every request carries the choice that the page showed; if it is not the current one, the answer is 409 and nothing is sent. Each call still checks that the repository's `modelRoute` is `cli` or `api`."

**B, Clients**

14. Replace the table with the six entries of section 4.
15. Replace "Every command-line client: …" with: "Every command-line client: no shell; an environment built from a list of allowed names, never the whole environment; one new folder with mode 0700 for each call, removed after it and swept at start when its process is gone; an empty working folder; the prompt only on stdin, with `@` escaped before any JSON encoding; the process group killed on stop, on timeout and when prg ends. Time limits: 15 minutes for a guide, 5 for a question. Codex gives the answer whole; the page shows the elapsed time."
16. Add: "**Before each call** prg runs the sign-in check with the environment, home and flags of the call. If it does not name exactly the expected method, nothing is sent."
17. Add: "**During the call** prg reads the events. A tool step, an unknown kind of step, an unexpected tool in Claude's first event, or a sign-in that is no longer a link ends the call, and the answer is discarded."
18. Add: "**`start`** means that the call may have been billed. If a call ends without a clear refusal from the provider, the client sends `start` before it throws, so that a reload does not pay again."
19. Replace "maps … to the existing error codes" with: "… to the existing codes and three new ones: `writer_changed`, `writer_not_ready`, `timed_out`. The shared texts name no provider."
20. **Ready or not**, replace with: "Found without a model call, by the texts in section 4, never by the exit code alone. The status text can hold an email or part of a key, so it is never logged or passed on. The page's result is kept for one minute; a call never uses it."
21. **Models**, replace with: "`codex debug models`: the entries with `visibility: list`, and for a key also `supported_in_api`. `agy models`, run with the settings of the access: the ids that end in `-low`, `-medium`, `-high` or `-xhigh`, shown once without that ending. The first entry is the default. Kept for ten minutes."
22. **Effort**, add: "For Antigravity the effort is the ending of the model id."

**B, Tools**

23. Replace the "Proof" column for Codex and Antigravity, and the paragraph below the table, with: "**The tool check.** For each version of `codex` and `agy` on a machine, prg starts the real command line once against its own server on 127.0.0.1, with the arguments of a call, a fake key and an empty home. The provider is offered only if a request arrived, the request holds the test prompt, the offered tools are exactly `request_user_input`, or `manage_task` (and `finish` with a schema), and the content of a canary file named with `@` is absent. The result is kept in `writer-checks.json` by version. Limit: it uses a fake key, so it does not see features that only a plan sign-in turns on. The event check covers part of that. The tests run the same check, plus forced tool calls. A skipped real-binary test is reported as skipped, not as passed."

**C**

24. Add: "Only the rendering changes. Frames, `UnitView` and the usage file keep their numbers."
25. Replace the second paragraph with: "`model.dailyTokens` limits calls with a key. Usage lines gain `access`; lines without it count. `0` blocks every call, for a plan too. A key call counts as sent characters / 4 until the provider reports usage, and the estimate stays when none arrives. It is dropped when the provider refused the call. The error names the setting. For a plan the provider's own limit applies. prg cannot see paid extra usage or credits on a plan; the README says so."

**What can go wrong**

26. Row 1, guard: "Exact sign-in check before each call; allowed-names environment; Claude without user settings and with an empty Anthropic profile folder; private home without a sign-in for key runs; never `forced_login_method`."
27. Row "saved sign-in is damaged", add: "`auth.lock` is linked too, so prg and the owner's sessions share one lock."
28. Row "command line changes its flags", replace with: "The tool check runs again for each new version and fails closed: 'prg could not confirm that this version of `codex` (x.y) runs without tools. The other writers still work.'"

**README, in the same change**
- `cli` and `api` now mean "live calls allowed"; the page picks the company.
- `cli` no longer reads the user settings of Claude Code. A Claude Code that works through Bedrock, Vertex, a gateway or `apiKeyHelper` is refused; use `api`.
- New files `writers.json` and `writer-checks.json`.
- Update prg on every machine: an older prg cannot read a guide with the new origin fields.
- Lines to change: 17-19, 124-130, 138, 142-165, 195-208, 211-220, 224-231. Also `no-route-box.tsx:34-37`.

### Types and route contract (final)

```ts
// core/src/writer.ts
export const PROVIDERS = ["claude", "codex", "antigravity"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const ACCESSES = ["plan", "key"] as const;
export type Access = (typeof ACCESSES)[number];

export const WriterChoice = z.strictObject({
  provider: z.enum(PROVIDERS),
  access: z.enum(ACCESSES),
  model: z.string().regex(/^(?!sk-)[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/).nullable(),
}).refine((c) => c.model !== null || c.provider === "claude", "a model is needed");
export type WriterChoice = z.infer<typeof WriterChoice>;   // null = model.id of the settings file
export type WriterPair = `${Provider}:${Access}`;

export interface ModelChoice { readonly id: string | null; readonly label: string; readonly efforts: readonly Effort[] }
export type AccessView = {
  readonly access: Access;
  readonly goesTo: string;   // "OpenAI, through your Codex sign-in"; a gateway shows its host
  readonly paidBy: string;   // "your Codex sign-in" | "the key in OPENAI_API_KEY"
} & ({ readonly ready: true; readonly models: readonly ModelChoice[] }
   | { readonly ready: false; readonly why: string });
export interface ProviderView {
  readonly provider: Provider;
  readonly name: string;
  readonly keptTool: string | null;
  readonly accesses: readonly AccessView[];
}
export interface WritersView {
  readonly choice: WriterChoice;
  readonly chosen: boolean;                    // false: default from modelRoute, no automatic start
  readonly confirmed: readonly WriterPair[];
  readonly providers: readonly ProviderView[];
}
export const WriterRequest = z.strictObject({ ref: z.string(), choice: WriterChoice, confirmed: z.boolean() });
export interface WritersSaved { readonly writers: WritersView; readonly view: UnitView }
export const WRITER_REFUSALS = ["route_off", "not_ready", "needs_confirmation", "unknown_model"] as const;

// core/src/model.ts
// AskRequest and LiveGuideRequest gain:  writer: WriterChoice        (required)
// MODEL_ERRORS gains: "writer_changed", "writer_not_ready", "timed_out"
export interface WriterView { readonly choice: WriterChoice; readonly name: string; readonly paidBy: string; readonly chosen: boolean }
// ModelView gains: writer: WriterView. Its model and efforts are the resolved ones; host = goesTo.
// frame.host = goesTo. GuideFrame gains one frame: { type: "joined", writer: WriterView, model, effort, host }.
// It comes first when a page joins a running guide of another writer, so that the page names the one that writes.

// core/src/guide.ts, GuideOrigin gains (route stays: plan -> "cli", key -> "api")
provider: z.enum(PROVIDERS).optional(), access: z.enum(ACCESSES).optional(),

// cli/src/writer.ts
export interface Writer {
  readonly choice: WriterChoice;
  readonly model: string;          // concrete, agy without the effort ending
  readonly askEffort: Effort;      // already lowered to what the model supports
  readonly guideEffort: Effort;
  readonly goesTo: string;
  readonly paidBy: string;
}
// LiveSource: `writer: Writer` replaces `route`. Clients read the writer only from request.source.

export interface ProviderKit {
  readonly provider: Provider;
  readonly name: string;
  readonly keptTool: string | null;
  access(access: Access, options: { again: boolean; settings: Settings }): Promise<AccessView>;  // no model call
  client(onUsage: (usage: TokenUsage) => void): ModelClient;  // checks the sign-in itself before sending
}

// cli/src/writers-store.ts, writers.json, mode 0600
interface WritersFile { version: 1; repositories: Record<string /* lower case */, {
  route: "cli" | "api"; choice: WriterChoice; efforts: readonly Effort[]; confirmed: readonly WriterPair[] }> }
export function writerFor(configDir: string, settings: Settings, ref: PrRef): Promise<{ writer: Writer; chosen: boolean }>;

// cli/src/model-usage.ts: UsageLine gains access: z.enum(ACCESSES).optional()
```

**Routes** (same token, Host and Origin checks)

| Request | Answer |
|-|-|
| `GET /api/writers?ref=…&again=0\|1` | 200 `WritersView`. May start status commands. 409 `{error, code:"route_off"}` for `off` and `agent` |
| `POST /api/writers`, body `WriterRequest` | 200 `WritersSaved`. 409 `{error, code}` with one of `WRITER_REFUSALS`. `needs_confirmation` when the pair is not confirmed and `confirmed` is false |
| `POST /api/model/ask`, `/api/model/guide` | As today, plus 409 `writer_changed` when `writer` is not the current choice, and 409 `writer_not_ready` |

- `automatic: true` without a counting entry gives 409 `writer_not_ready`; nothing is sent.
- A guide request that is not automatic, with the default writer and no entry, creates the entry and confirms that pair.
- `GET /api/unit` only reads `writers.json`. It never starts a command.

**Client event rules:** `start` comes before any `text`; `end.model` is the concrete id; `ModelRefusal` carries the provider's own wording. Codex sends `start` at the first `agent_message` or `reasoning` item, at `turn.completed`, or before an unclear failure.

### Command line and environment for the six choices (final)

**Common.** `RUN` = `mkdtemp(<os tmpdir>/prg-writer-<pid>-)`, mode 0700. `RUN/work` is the empty cwd.

`BASE_ENV`, copied only when set:
```
PATH HOME USER LOGNAME SHELL TMPDIR LANG LC_ALL LC_CTYPE TZ XDG_RUNTIME_DIR DBUS_SESSION_BUS_ADDRESS
HTTP_PROXY HTTPS_PROXY ALL_PROXY NO_PROXY http_proxy https_proxy all_proxy no_proxy
SSL_CERT_FILE SSL_CERT_DIR NODE_EXTRA_CA_CERTS
```
`SCHEMA` = `z.toJSONSchema(json, {target:"draft-7"})` without `$schema`.

**1. Claude, plan**
```
env:   BASE_ENV + ANTHROPIC_CONFIG_DIR=RUN/anthropic (empty) + CLAUDE_CONFIG_DIR only if the owner set it
check: claude --setting-sources "" auth status
       authMethod=="claude.ai" && apiProvider=="firstParty" && !apiKeySource && subscriptionType is a non-empty string
call:  claude --print --output-format stream-json --verbose --include-partial-messages --no-session-persistence
       --safe-mode --strict-mcp-config --setting-sources "" --tools "" --model M --effort E --system-prompt S
       [--json-schema SCHEMA]                      # prompt on stdin
init:  apiKeySource "none"; tools within {StructuredOutput}; mcp_servers []
```
Proven: the check on the Mac, and the flags without a schema against a fake server. **Unproven:** a real plan call with `--setting-sources ""`; the second machine.

**2. Claude, key:** the existing SDK client.
```
ANTHROPIC_API_KEY set:          new Anthropic({ ...options, apiKey: KEY, authToken: null })
else ANTHROPIC_AUTH_TOKEN, else the profile:   as today
ready: one of the three is present; paidBy names it; goesTo keeps the host rule and the https rule
```
**Unproven:** any call with a real key.

**3. Codex, plan**
```
RUN/home/auth.json -> ${CODEX_HOME:-~/.codex}/auth.json      RUN/home/auth.lock -> …/auth.lock
env:   BASE_ENV with HOME=RUN/home + CODEX_HOME=RUN/home + CODEX_CA_CERTIFICATE if set
       # with the owner's HOME, codex puts a skill of ~/.agents/skills in the request when the text has its $name
check: codex login status        # stderr has the line "Logged in using ChatGPT"
files: RUN/system.md, RUN/schema.json,
       RUN/catalog.json = `codex debug models`, every model set to: tool_mode="direct", multi_agent_version=null,
       apply_patch_tool_type=null, experimental_supported_tools=[], supports_search_tool=false, shell_type="disabled"
call:  codex exec --json --skip-git-repo-check --ephemeral --ignore-user-config --ignore-rules -s read-only
  -c 'approval_policy="never"' -c 'web_search="disabled"' -c project_doc_max_bytes=0
  -c include_permissions_instructions=false -c include_environment_context=false
  -c include_apps_instructions=false -c include_collaboration_mode_instructions=false
  -c skills.include_instructions=false -c skills.bundled.enabled=false -c 'history.persistence="none"' -c agents.enabled=false
  -c 'model_catalog_json="RUN/catalog.json"' -c 'model_instructions_file="RUN/system.md"'
  --disable <each of: shell_tool unified_exec code_mode_host multi_agent multi_agent_v2 apps plugins remote_plugin
    hooks browser_use browser_use_external browser_use_full_cdp_access in_app_browser computer_use image_generation
    view_image goals sleep_tool memories tool_suggest skill_mcp_dependency_install workspace_dependencies
    request_permissions_tool shell_snapshot>
  -m M -c 'model_reasoning_effort="E"' [--output-schema RUN/schema.json] -        # prompt on stdin
usage: input = input_tokens - cached_input_tokens; cacheRead = cached_input_tokens; output = output_tokens
after: RUN/home/auth.json must still be a link; if not, stop offering this access and say so
```
`M` must be in the catalog. Never pass `forced_login_method`. Proven: the check with a linked home; the argv, `WireGuide` as schema and the tool list against a fake server. **Unproven:** a real call from the linked home; a token refresh through the link; a home in `/tmp` on the second machine (the probe saw a PATH-alias warning there).

**4. Codex, key**
```
env:   BASE_ENV with HOME=RUN/home + CODEX_HOME=RUN/home (no link) + CODEX_API_KEY=(CODEX_API_KEY, else OPENAI_API_KEY)
ready: the variable is present; paidBy names the variable that was read
call:  as 3
```
**Unproven:** a real key.

**5. Antigravity, plan**
```
RUN/work/.agents/agents/prgtext.md:
---
name: prgtext
description: text only
excludeDefaultComponents: true
tools: []                # [finish] when a schema is used
mainAgent: true
subagent: false
---
<system text>

RUN/g/antigravity-cli/: links to antigravity-oauth-token-unified and the "…-unified-session" file of
  ~/.gemini/antigravity-cli, each only if it exists. Take the exact second name from the second machine; the probe shortens it.
env:   BASE_ENV + AGY_CLI_DISABLE_AUTO_UPDATE=1
check: agy --gemini_dir=RUN/g login --status        # stdout ends with "(Google OAuth)."
call:  agy --gemini_dir=RUN/g --input-format stream-json --output-format stream-json --agent prgtext
       --disable-slash-commands --no-server --model <stem>-<effort> --print-timeout 15m|5m [--json-schema SCHEMA]
stdin: {"event":"user","message":{"role":"user","content":"<escaped prompt>"}}     # one line
read:  init.agent=="prgtext"; structured_output with a schema, else the text deltas;
       a second user_input step ends the call as schema_failed; never use init.tools
usage: input = input_tokens; cacheRead = cache_read_tokens; output = output_tokens + thinking_tokens
```
prg's own timer fires 5 s after `--print-timeout`. Proven: the check on the Mac; tool list and events against a fake server in key mode. **Unproven:** `tools: []` and the full `WireGuide` on a plan; the links on the second machine under the allowlist; what a token refresh does to the links.

**6. Antigravity, key:** as 5, with these differences.
```
env:   BASE_ENV with HOME=RUN/home (empty) + AGY_CLI_DISABLE_AUTO_UPDATE=1 + GEMINI_API_KEY; no sign-in links
flag:  --settings '{"modelProvider":"gemini"}' before any subcommand and in the call
check: … login --status  ->  "Signed in via Gemini API key (GEMINI_API_KEY)."
models: agy --gemini_dir=… --settings '{"modelProvider":"gemini"}' models    # another list, no claude-*
```
The same `<stem>-<effort>` ids work here (ran; the effort arrived as `thinkingLevel`). Without the key agy refuses to start. **Unproven:** a real key.

**Tool check (3 to 6):** the key form, plus `-c 'openai_base_url="http://127.0.0.1:PORT/v1"'` for Codex or `GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:PORT` for agy. The server speaks HTTP/1.1 and answers an upgrade request with 426. These base-URL settings never appear in a real call.

### Build split (final)

**First:** part A's branch `ctx` has 10 uncommitted files. Commit and merge it. B starts from that point.

**Beside step 0: piece C (web, rendering only).** `live-format.ts`, `generate-guide.tsx`, `ask-box.tsx`, `use-ask.ts`, `drafts.tsx`, `day-usage.ts` and their tests. Merge it before piece 5 starts.

**Step 0, alone:**
- core: new `writer.ts`; `model.ts`, `guide.ts`, `index.ts`.
- cli: `writer.ts` (types, a stub `writerFor` that uses the route), `model-client.ts` (only `LiveSource.writer` and `liveSource`), `model-failure.ts` (neutral texts, new codes).
- cli, with real bodies and tests: `writer-run.ts` (env list, `RUN` folder, sweep, line reader, time limit), `proof-server.ts` (loopback server that records requests), `process-group.ts` (takes the folder to remove).
- The test literals that stop compiling.

**Then five pieces at once:**

| Piece | Files |
|-|-|
| 1 Codex | new `codex-kit.ts`, `codex-client.ts`, fake codex fixtures, tests |
| 2 Antigravity | new `agy-kit.ts`, `agy-client.ts`, fake agy fixtures, tests |
| 3 Claude | new `claude-kit.ts`; `cli-client.ts`, `model-client.ts` (SDK body), `fake-cli.fixtures.ts` (`init` with `apiKeySource`, `tools`, `mcp_servers`), tests |
| 4 Desk and routes | new `writers-store.ts`, `writers-desk.ts`; `writer.ts` body, `settings.ts`, `server.ts`, `open.ts`, `workbench.ts`, `live-model.ts`, `live-guide.ts`, `live-ask.ts`, `model-desk.ts`, `model-usage.ts`, tests |
| 5 Web (after C) | new `writers-api.ts`, `writer-line.tsx` and test; `app.tsx`, `main.tsx`, `unit-screen.tsx`, `unit-stream.tsx`, `generate-guide.tsx`, `ask-box.tsx`, `use-ask.ts`, `guide-section.tsx`, `no-route-box.tsx`, `live.css`, `views.fixtures.ts` |

**Last, one hand:** `README.md`, the e2e test, the real-binary tests, then section 6.

**Contracts**
- 1, 2, 3 to 4: `ProviderKit`. Piece 4 works against a fake kit. A kit never reads `writers.json`. Piece 4 never builds an argv or a child environment.
- 4 to 5: the types and routes of section 3. Piece 5 works against a fake `WritersApi`, passed as an optional `App` prop.
- Shared rule: a kit's `client` runs its own sign-in check, so a missed check in the desk cannot send code.

**Tests that must exist**
- Sentinel keys in all variables never reach a child that should not have them, a response, a log or the config folder.
- A stored Codex key is not "plan". A Claude profile, helper or Bedrock setting is not "plan".
- A request with an old writer sends nothing. `automatic` without an entry sends nothing.
- A Codex timeout does not start again on reload.
- `RUN` is gone after success, stop and timeout.

