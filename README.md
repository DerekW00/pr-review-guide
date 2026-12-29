# readyourdiff

**Learn from the code that AI writes for you.** A local page that guides you through a pull request, and asks you to explain it.

![A sample pull request: read a section, mark each change, answer a question, then return to the queue](docs/demo.gif)

```sh
npx readyourdiff demo
```

This opens a sample pull request in a local page. It needs Node 22.12 or later. It needs no GitHub sign-in and no API key, and it calls no model. The command prints an address: open it in your browser.

- **A reading order.** The core code comes first. Each section names one thing to find out.
- **Four honest marks.** You say "I can explain this" or "I have a gap" for each change. The tool keeps the record.
- **Questions before answers.** Each concept asks you first, then shows the answer with a link to the line.
- **A ranked queue.** It says what to read next, why, and for about how long.

It is for an early-career engineer who wants to understand what they ship while AI writes much of the code. The command is `prg`.

## What it does not do

- It gives no verdict. It does not say that a change is good or safe.
- It gives no score.
- It writes nothing to GitHub. It does not approve, comment, label or merge.
- It does not let a model lower a depth.
- It does not search for bugs.

## Requirements

- Node 22.12 or later.
- The GitHub CLI `gh`, signed in (`gh auth login`). You do not need it for the demo.
- To work on the source: pnpm. We use pnpm 12. The project does not pin a pnpm version.

## Install and first run

```sh
npm install -g readyourdiff
prg demo
```

The demo uses sample data and keeps your marks in a new temporary folder. It does not read or change your own settings. The guides of the demo were written by hand, although the page says that a model wrote them.

For your own pull requests, make `~/.config/prg/settings.json`. It says where to keep the record of each repository:

```json
{ "recordDirs": { "your-name/your-repo": "~/pr-records/your-repo" } }
```

Then run `prg queue`, or `prg open` for the page. For a guide, see "Model guide" and "Settings".

### From the source

The other examples in this file use the source. There, `pnpm -s prg` replaces `prg`. Get the source. Then run these commands in its folder.

```sh
pnpm install
pnpm -s prg queue --fixtures fixtures --config-dir ../prg-try
```

This builds the tool and prints a queue from sample data in `fixtures/`. It does not use GitHub.

To open one unit in the browser, first say where to keep its record:

```sh
mkdir -p ../prg-try
echo '{ "recordDirs": { "better-auth/better-auth": "~/prg-try-records" } }' > ../prg-try/settings.json
pnpm -s prg open 'better-auth/better-auth#13094' --fixtures fixtures --config-dir ../prg-try
```

The command prints a local address. Open it in your browser. Press Ctrl-C to stop.

For your own pull requests, add `recordDirs` to your settings file and run `pnpm -s prg queue`.

## Commands

A unit is one pull request, or one stack of pull requests. With `queue`, `open`, `study` and `guide`, `--fixtures <folder>` reads sample data instead of GitHub. `--config-dir <folder>` replaces `~/.config/prg`.

| Command | What it does | Example |
| --- | --- | --- |
| `demo` | Opens a sample unit with a guide. It uses no settings of yours. | `pnpm -s prg demo` |
| `queue` | Lists your open units, with the reason for the place of each and rough minutes. See "The order of the queue". It counts the units that you hid. | `pnpm -s prg queue` |
| `open [owner/repo#number]` | Starts the local page, at the queue or at one unit. | `pnpm -s prg open` |
| `study` | Starts the local page at a study session. | `pnpm -s prg study` |
| `serve` | Runs the page all the time, at an address that stays the same. See "Keeping the page on". | `pnpm -s prg serve` |
| `url [owner/repo#number \| study]` | Prints the address of the page that `serve` runs. | `pnpm -s prg url` |
| `today` | Prints one JSON line about what you did today. | `pnpm -s prg today` |
| `tune [--limit 100] [--rules <file>]` | Shows how the rules spread your recent pull requests over the depths. | `pnpm -s prg tune --limit 100` |
| `guide export <owner/repo#number>` | Prints the changes of one unit as JSON, for your coding agent. | `pnpm -s prg guide export 'better-auth/better-auth#13094' --fixtures fixtures --config-dir ../prg-try` |
| `guide import <file>` | Checks a guide file and stores it. | `pnpm -s prg guide import fixtures/guides/better-auth__better-auth__13094.json --fixtures fixtures --config-dir ../prg-try` |

The two `guide` examples need `modelRoute` in `../prg-try/settings.json`. See "Settings".

`today` reads only your local records. The other examples without `--fixtures` read your own GitHub account. `tune` has no sample data: we tested it with a replacement for `gh` only. We ran the other commands with sample data. We did not run `gh auth login`.

## Keeping the page on

`open` makes a new secret address at each start. `serve` keeps one, so a bookmark still works after a restart. Set `port` in the settings file first, then let your system start `prg serve` (a systemd user service, or a launchd agent on a Mac). Bookmark the full address printed by `prg url` (with `#token=...`), not the bare origin printed by `prg serve`.

The secret is in `page-token` in the config folder, and only you can read that file. A person who has the address and can reach the port can use the page as you, so do not share it. To change it, stop `serve`, delete the file and start `serve` again. The page listens on this machine only.

If you signed in to Antigravity over SSH, its sign-in is in a file, and `agy` reads that file only when `SSH_CONNECTION` is set. A service does not have that variable. Add `Environment=SSH_CONNECTION=service` to the service.

## The order of the queue

The queue is one list. These rules decide the place of a unit, the first one first:

1. What waits: a ticket that is urgent, overdue or due by the end of tomorrow. Then a person who asked you directly for a review of their pull request. Then the rest. Ticket dates come only from the file in "Ticket dates".
2. The due date, the earliest first.
3. The depth, Critical first. A depth that you changed counts.
4. The number of pull requests that wait in the stack, more first.
5. The age, the oldest first.

In a stack, one pull request with a due ticket or a direct request is enough. Your marks and the minutes never change the order.

Each unit shows one reason, for example `due tomorrow (W-9)`, `mona asks for your review`, `3 PRs wait for this` or `open for 6 days`. `conflict` after it means that the bottom pull request has a merge conflict. It does not move the unit. If GitHub does not answer the search for direct requests, the list says so, and a request to one of your teams counts too.

On the page, the rows do not move by themselves. When you come back to the queue, each row keeps its place, units that are gone leave, and new units go to the end. If that is not the ranked order, the page says "The order changed." and "Show new order" sorts the list. "Refresh" always shows the ranked order.

The minutes say how long it takes to read all of the unit. At first they are a guess from size: the depth, the changed lines outside tests and generated files, and the number of pull requests. The tool rounds them up to a step, and above 90 it says `more than 90 min`. They do not say how much time the unit deserves.

When `prg` holds the reading time of 5 units of the same kind, from earlier days, the minutes also use your own time for the last 12 of them. Skim and Standard units are one kind, Deep and Critical units the other. A Deep or Critical unit never gets less than the guess from size. See "Reading time".

### Ticket dates

`prg` reads no tracker. A program of your own can write the dates to `queue-hints.json` in the record folder of the repository, for example each hour. `prg` only reads this file and never starts that program.

```json
{
  "version": 1,
  "readAt": "2026-12-25T09:00:00-08:00",
  "prs": {
    "55": { "label": "W-9", "due": "2026-12-26" },
    "61": { "label": "W-12", "urgent": true }
  }
}
```

- `readAt`: when your program read the tracker, with the time zone.
- `prs`: at most 500 pull requests, by number. Each has a `label` of at most 40 characters, and `due`, `urgent` or both.
- Without the file, no unit is due and the list says nothing about it.
- The file is not used when it has an unknown key or another mistake, is larger than 256 KiB, or has a `readAt` that is older than 48 hours or in the future. Then a line above the list says so, for example `Ticket dates not used: the file is from 21 Dec`.
- The file names no repository. If `recordDirs` gives one folder to more than one repository, the dates are not used, and a line says so. Give each repository its own folder.

## Hiding a unit

In the queue of the page, "Hide" takes a unit out of the list. "Undo" brings it back at once. Hidden units stay in a folded list at the end of the queue, with "Show again". You can still open a hidden unit from that list.

Hiding is only about your queue. It writes nothing to the record of the unit and it is not an end state. The choice is kept in `hidden.jsonl` in the config folder, with the names of the pull requests and no code. New commits do not bring a hidden unit back. A stack comes back when a pull request joins it that you did not hide.

## Depths

Fixed rules give each unit a depth: Skim, Standard, Deep or Critical. The rules look at paths, added lines and size. CI, sign-in and money changes start high. Each reason names a file, and a line where it can. You can change a depth, and you must give a reason. The page also lists what the tool did not check.

## Reading a unit

The page shows the changed parts (hunks) in a reading order. The marks always go to the current hunk, which has a coloured edge. Give each hunk one of four marks:

- **I can explain this**: you can say what it does and why.
- **I have a gap**: you read it, and something is still not clear.
- **skip**: you did not read it. The record says so.
- **not applicable**: it needs no reading, for example generated code.

After a mark, the page goes to the next hunk with no mark. With a guide, it stays in the section and stops at its end, where the mark keys do nothing. For half a second it takes no new mark, so a double click cannot mark two hunks. If the current hunk is not in view, a mark key only brings it into view.

You can take a mark back with `u` or "Undo". The record is append-only: it keeps the mark and adds that you took it back.

Click the bar of a hunk to hide or show its code. The bar stays at the top while you scroll in a long hunk. Click the name of a file to hide or show all its hunks in the section. An arrow at the start of a function or another block hides the lines of that block. `prg` finds blocks from the indentation, so this works without braces too. The hidden block says how many lines it has and how many of them changed. Long lines wrap; "Wrap lines" turns that off.

Code has syntax colors, in light and dark mode. A file type that `prg` does not know, a very large hunk or one with a very long line stays plain. A hunk shows only a part of a file, so a color can be wrong when the hunk starts inside a long text.

| Key | What it does |
| --- | --- |
| `j` / `k` | Next or previous hunk |
| `n` | Next hunk with no mark |
| `1` `2` `3` `4` | The four marks, in the order above |
| `u` | Take back a mark |
| `f` | Hide or show the code of the current hunk |
| `F` | Hide or show all code of the current section |
| `o` | Open or close the card |
| `a` | Ask about this hunk (only with the route `cli` or `api`) |
| `g` | Open the pull request of the current hunk on GitHub |
| `l` | Open its Linear review (only for repositories in `linearReview`) |
| `?` | Show the keys |

The keys do nothing while you type in a text field. In a live question, Enter sends it and Shift+Enter starts a new line.

Text that you did not save stays in the page only. It survives a visit to the queue. A reload or a closed tab deletes it, and the browser warns you first. Marks and saved answers are in the record.

## Cards and three meetings

A card teaches one decision, for example which errors to retry. A fixed rule links a card to changed lines.

1. First meeting: you can guess, then you read the card.
2. Second meeting: you see the earlier change beside the new one. You say what they share.
3. Third meeting: the card stays closed. You apply it.

The second and third meetings come after a gap of some days. You compare your answer with the points on the card. No model grades it. You can always skip, and the record shows the skip.

## Study mode

A session has up to 5 items. You can change this number with `study.items`, from 1 to 10. It uses cards that are due on changes that you already closed. It can add one new decision or one public case. A public case is a merged pull request in a public open-source repository.

## Model guide

The page shows a short section about the change, then the guide. The guide is open from the start, at every depth. You do not need to mark anything to see it. A model writes it, so you must turn on a route for each repository. Without a route, the page shows the changed code only.

A guide has these parts:

- One sentence on why the change exists, when the pull request description says it. The page labels it, because nobody checked it against the code.
- A summary: what the whole change does and which part depends on which.
- Sections in reading order. The core code comes first. Tests, changesets, generated files, renames and docs come after it as supporting sections. Each section names one thing to find out, with a link to the line that answers it and a folded answer, then says what the code does. One section is open at a time. Its end names the next section on a button, with or without marks, and says that you can stop there. After its last mark, the page goes to that end.
- Up to 3 concepts: general engineering knowledge that this change is an example of. Each one stands at the end of a section and asks you a question first. "Show the answer" gives a few points to compare your answer with, then what the idea is, when it fails and where this change shows it. The explanation is general. It is not a fact about the repository.
- Context, and one question about the whole change. The page asks it at the top, and again where you end the unit.

When you come back, the page opens the section where you left, or the next one that you did not read to the end. One line says so, and "Start from the top" goes to section 1. Without reading times, the page opens the section with the first hunk that has no mark. The page also names the sections with risky code that you did not read to the end. See "Reading time".

You choose with `modelRoute` how a repository gets its guides:

| Route | Who writes the guide | What you need |
| --- | --- | --- |
| `cli` or `api` | The writer that you choose on the page: Claude, Codex or Antigravity | A plan sign-in or an API key. See "Choose the writer" |
| `agent` | Your coding agent, in a new session, when you ask it to follow `skills/prg-guide/SKILL.md` | Any coding agent |

`cli` and `api` both mean that live calls are allowed. They differ only in the writer that the page starts with: `cli` starts with Claude and your plan sign-in, `api` with Claude and an API key.

A program checks each guide before you see it. Each hunk must be in exactly one section, each cited line must be in the diff, and verdict words are refused. A concept that breaks one of these rules is left out, and the rest of the guide stays. The check cannot tell if an explanation is correct. The page says once, at the top of the guide, that a model wrote it. A guide can raise a depth with a cited line. It cannot lower one. When the pull request changes, the old guide is outdated and is not shown.

An older guide, without a summary and concepts, still opens.

## Live questions and live guide

With the route `cli` or `api`, you can let a model write the guide on the page. You can also ask a question about a hunk, its file or the whole unit. Both routes are off until you set one.

The first time, nothing is sent until you press "Write guide with …", save a writer or ask a question. After you press that button or save a writer, **opening a unit of that repository that has no guide, or an outdated one, sends its changed code and its descriptions to the model.** A unit that you have ended starts nothing by itself.

The guide goes on when you close or reload the page, and it is stored when it is ready. "Stop" ends it, and so do the end of `prg` and a route that you turn off. A second page of the same unit follows the same guide. Guides of up to three units are written at the same time, and the next one waits. For one set of commits, the page starts at most one guide by itself. A reload, a second tab or a restart of `prg` does not ask again, also when the first guide was stopped or failed. `guide-starts.jsonl` in the config folder keeps this. A call that the model did not accept does not count. The page asks again when you press the button, or when the pull request gets new commits.

### Choose the writer

The page shows a line such as "Writer: Claude · plan sign-in · claude-opus-5-6". "Change" opens the choice of provider, access and model. The page asks once for each repository and each new pair of provider and access before code goes there.

The choice is for one repository. It counts for the next guide and the next question. A running guide keeps its writer, and a question thread ends when the writer changes. A stored guide stays and names its writer until you write it again. If you change `modelRoute` between `cli` and `api`, the choice starts again.

Each access is ready after one step, on the machine where `prg` runs:

| Provider | Plan sign-in | API key |
| --- | --- | --- |
| Claude | Run `claude` and use `/login` | Set `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN`, or run `ant auth login` |
| Codex | Run `codex login` | Set `CODEX_API_KEY` or `OPENAI_API_KEY`. The first one wins |
| Antigravity | Run `agy` and sign in | Set `GEMINI_API_KEY` |

The programs `claude`, `codex` and `agy` must be on the `PATH` where you start `prg`. Claude with a key needs no program. Set a key before you start `prg`. "Check again" repeats the check of a sign-in. An access that is not ready cannot be chosen, and the page says why.

**What we tested:** key access ran only against a fake server on this machine, never with a real key. The automated tests of plan access use replacements for the three programs.

With a command line, the tool starts it once for each guide try and each question:

- It runs in a new private folder with an empty working folder. The folder is removed after the call. The code goes to its input, not to its command line. It gets only the environment variables that it needs, so a key does not reach a plan call.
- Before each call, the tool checks that the sign-in is the one you chose. If not, it sends nothing.
- Claude runs without tools. Codex keeps one tool that `prg` cannot remove, a question to you. It fails here. Antigravity keeps one tool that `prg` cannot remove, for background tasks. It has none to work on. For each version of `codex` and `agy`, `prg` checks this once against its own server on this machine, with a fake key, before it offers that provider. If the check fails, that provider is not offered.
- The time limit is 15 minutes for a guide and 5 minutes for a question. `model.fallback` has no effect.
- Codex gives its answer whole, at the end. It repeats a cut request by itself, so one call can be billed more than once.
- A follow-up sends the earlier answers as text. The model does not get its earlier thinking back.

**Changed for users of `cli`:** the tool no longer reads your user settings of Claude Code. A Claude Code that works through Bedrock, Vertex, a gateway or `apiKeyHelper` is refused as a plan sign-in. Use Claude with an API key instead. There, `ANTHROPIC_BASE_URL` still counts.

For every writer:

- What is sent: the changed code of the whole unit, or of the file or the hunk if you choose that or the unit is too large, the file paths, commit ids and line numbers, the rule hits, and your question. The paths and line ranges of the other hunks go too. So do the earlier turns of the same thread, and the text of a question that the tool has asked you and that is still open. A guide, and a question about the whole unit, also send the first 4,000 characters of each pull request description. "What was sent", below each answer, says how much.
- The model gives no verdict. The page hides a sentence that holds a verdict word, and it marks a cited line that was not sent. A follow-up question sends the earlier answers in full, hidden sentences too.
- What is kept: the record gets one event for each question, with the place, the scope and the turn. It holds no question and no answer. A thread is only in the memory of `prg`. It ends after 8 answers, after 30 minutes without a question, when the pull request changes, or when you stop `prg`. A guide that passes the check is stored in the config folder, like an imported one.
- A guide has length limits for each text. A guide that fails the check gets one more try. On that second try, a guide that is only too long is accepted, up to a wider limit, for example 600 characters for the summary instead of 280. If the second answer cannot be used, the first guide is kept when it was only too long. Otherwise nothing is stored and the page says why. `guide import` uses the shorter limits only.
- Daily limit: there is none unless you set `model.dailyTokens`. It counts the tokens of calls with an API key. If the provider reports none, the tool counts an estimate. For a plan sign-in, the limit of the provider applies. `prg` cannot see paid extra usage or credits on a plan. `0` blocks every call, with a plan too. Up to three questions about different code and three guides of different units run at the same time. The tool does not cut a running call, so the calls that run at that moment can pass the limit.

## Settings

The settings file is `~/.config/prg/settings.json`. It is optional, but the tool needs `recordDirs` to open a unit.

```json
{
  "preset": "learn",
  "recordDirs": { "better-auth/better-auth": "~/pr-records/better-auth" },
  "activeCards": ["race-check-then-write"],
  "study": { "items": 3 },
  "modelRoute": { "better-auth/better-auth": "agent" }
}
```

To allow live guides and questions for one repository, starting with your plan sign-in of Claude Code:

```json
{
  "recordDirs": { "better-auth/better-auth": "~/pr-records/better-auth" },
  "modelRoute": { "better-auth/better-auth": "cli" },
  "model": { "id": "claude-opus-5-6", "askEffort": "low", "guideEffort": "medium" }
}
```

- `preset` is `ship` (no teaching), `learn` (default) or `study` (more prompts).
- Six cards are active from the start (`authz-which-rows`, `errors-swallowed-failure`, `idempotency-repeat-is-safe`, `migration-old-code-still-runs`, `retry-which-errors`, `timeout-on-outbound-call`). `activeCards` adds others (`compat-old-readers-and-writers`, `evals-evidence-for-prompt-change`, `race-check-then-write`, `rollout-how-to-stop`, `schema-lock-blocks-writes`, `test-what-would-fail`).
- `linearReview` lists repositories as `"owner/repo"` names, and the page shows a link to the Linear review of their pull requests (the case of the name does not matter; the default is none).
- `port` sets a fixed port for the local page. Use it when you reach the page through an SSH tunnel. Without it, the system picks a free port.
- `contextCommand` names, for a repository, a program that adds sections to the page. See "Context command". The case of the name does not matter. If two entries name the same repository, none runs, also when they are equal. The tool refuses a settings file that has exactly the same key twice in `contextCommand`. If GitHub has renamed or moved the repository, or does not name it, the program does not run and the page says why. Update `prg` on every machine before you add this key: an older `prg` refuses a settings file that has it.
- `modelRoute` has one value for each repository. The default is `off`.
  - `off`: no guide and no questions.
  - `agent`: you can export a unit and import a guide that your own agent wrote. The tool makes no call.
  - `cli`: the same as `agent`, and the tool may send changed code of this repository to the writer that you choose on the page. The page starts with Claude and your plan sign-in.
  - `api`: the same as `cli`, but the page starts with Claude and an API key.
  - The case of the name does not matter. If two entries name the same repository, one `off` turns it off. If they differ in another way, the value is `agent`. The tool refuses a settings file that has exactly the same key twice in `modelRoute`.
  - If GitHub has renamed or moved the repository, the entry of the old name does not count. The tool tells you the new name.
- `model` is only for the routes `cli` and `api`. All its fields are optional.
  - `id`: the model for Claude, when you choose no other on the page. The default is `claude-opus-5-6`. This model needs 30-day data retention. If your organization has zero data retention, use `claude-opus-5-5`. The models of Codex and Antigravity come from their command lines.
  - `askEffort` (default `medium`) and `guideEffort` (default `medium`): `low`, `medium`, `high`, `xhigh` or `max`. If the model does not have that effort, the tool uses a lower one.
  - `dailyTokens`: the most tokens for calls with an API key in one local day. Without it, there is no limit. The tool checks it before each call. `0` blocks all calls, with a plan too.
  - `maxContextChars`: the most characters of code in one call, default 240,000.
  - `fallback`: with `default`, the API can use another model when this one declines. `off` stops that. Only for Claude with an API key.
- The settings file holds no API key, and the tool refuses one there. For Claude with an API key, the key comes from the environment or from your Anthropic profile: `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`. The SDK also follows its other variables, for example `ANTHROPIC_BASE_URL`, which changes where the code goes. The tool shows the host when it is not `api.anthropic.com`, and it refuses `http` except on this machine.
- The tool refuses a setting that it does not know.
- You can add private rules in `~/.config/prg/rules/<owner>__<repo>.json`.

## Context command

You often know why a change is made from places that this project does not read: a tracker, your notes, a code index. You can give `prg` a program of your own that reads them. The page shows what it prints.

```json
{
  "contextCommand": {
    "octo/widgets": { "command": ["~/bin/widgets-context", "--short"], "name": "widgets", "timeoutMs": 8000 }
  }
}
```

- `command`: the program and its arguments. The program is an absolute or `~/` path. `~/` is expanded only there. No shell runs.
- `name` (optional, at most 40 characters): shown on the page. The default is the file name of the program.
- `timeoutMs` (optional): 500 to 30000, default 8000.

`prg` starts the program in an empty temporary folder, which it removes afterwards. The program gets your environment without `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `OPENAI_API_KEY`, `CODEX_API_KEY`, `GEMINI_API_KEY` and `GOOGLE_API_KEY`. Base-URL and home variables stay, so a work gateway is not bypassed. This is not a sandbox: the program runs with your full rights.

The program reads one JSON object on its input. Pull request text reaches it only there, never as an argument.

```json
{
  "version": 1,
  "repository": "octo/widgets",
  "unit": "octo/widgets#12",
  "prs": [
    {
      "number": 12,
      "url": "https://github.com/octo/widgets/pull/12",
      "title": "Retry a failed upload",
      "body": "Fixes the lost uploads.",
      "author": "octocat",
      "headBranch": "retry-upload",
      "baseBranch": "main",
      "headSha": "0123456789abcdef0123456789abcdef01234567",
      "files": [
        { "path": "src/upload.ts", "previousPath": null, "status": "modified", "additions": 10, "deletions": 2 }
      ]
    }
  ]
}
```

`body` and `author` can be `null`. The pull requests of a stack come bottom first. The program prints one JSON object and ends with code 0:

```json
{
  "version": 1,
  "sections": [
    {
      "title": "Ticket",
      "source": "tracker, synced 2 h ago",
      "asOf": "2026-12-22",
      "items": [{ "text": "Uploads fail on a slow network.", "links": [{ "label": "ticket", "url": "https://example.com/t/1" }] }]
    }
  ],
  "notes": ["index is 3 commits behind main"]
}
```

`asOf` is optional. The limits are 8 sections, 12 items in a section, 4 links in an item and 6 notes. A title, a source and `asOf` have at most 80 characters, an item 600, a link label 60, a link address 300 and a note 300.

- An unknown key, a wrong version, a wrong shape, output that is not JSON, output above 256 KiB, an exit code that is not 0 or the timeout give a failure line on the page.
- Text over a limit is cut with a mark. Extra items and bad links are left out. `prg` adds a note for each kind.
- A link must use `https:` and hold no user name, password, control or bidi character. The page shows its host beside the label.
- For an exit code that is not 0, the failure line shows the last line of the error output that is not empty.

`prg` keeps the last good answer of each unit in memory only, and uses it until the command or its input changes, or you press "Run again". One run exists at a time for the same input. `prg` kills the process group of the program at the deadline, when the page stops waiting, after the program ends, and when `prg` ends. A child that starts its own session can survive.

### Rules for the author of a command

- All input is written by strangers. Never put it in a shell, or in a prompt for a model that has tools.
- Pass paths after `--`, and do not open paths built from the input.
- Take ticket ids from the branch or title before the description.
- Keep the program outside every repository you review.
- Put the reason first, then the place in the system. The first two sections open by themselves.
- Say in `source` how an item was matched. If nothing matched, say what you looked for.
- Write "no package imports it (runtime calls not checked)", not "nothing depends on it".
- Leave out earlier review findings.

## Where your data is

- Records: in the folder that `recordDirs` names. Each unit has an event file and a Markdown page. `queue-hints.json` there is yours: `prg` only reads it.
- Reading time: `*.time.json` files beside the records. See "Reading time".
- Study log, stored guides and private rules: in the config folder.
- `model-usage.jsonl` in the config folder: the time and the token counts of each model call, and nothing else.
- `writers.json` in the config folder: the writer of each repository, and the providers that you confirmed for it. It holds no key.
- `writer-checks.json` in the config folder: the versions of `codex` and `agy` that passed the tool check.
- `hidden.jsonl` in the config folder: the pull requests that you hid or showed again, and when.
- `guide-starts.jsonl` in the config folder: the unit, the commit ids and the time of each guide that the tool started.

Update `prg` on every machine that shares these files: an older `prg` cannot read a guide that names its provider and access.

### Reading time

`prg` can keep how long each section of a guide was on the page. It keeps one small file for each unit, in the record folder of the repository, for example `octo__widgets__12.time.json`. Your account alone can read the file.

- It holds the unit, its depth, its number of lines and pull requests, and for each section the path and hash of its first hunk, the seconds, whether its end was on the screen, and the day.
- It holds no code, no question, no answer and nothing that you typed. No model and no context command gets it.
- It is about time on the page, not about attention.
- The page measures while a guide is open in the order from the model, and while its window is in front. It sends the seconds to `prg` on this machine.
- A section is read to the end when its end was on the screen and you were on it for at least 5 seconds, and for at least one second for each changed line outside tests and generated files.
- Until you read a first section to the end, the top of each unit with a guide says where the times are kept, with "Turn off".
- To turn it off, open "Reading time" at the end of the page of a unit and press "Turn off". Then `prg` measures, reads and shows nothing of it, for all units. "Turn on" is in the same place. The switch is `reading-time.json` in the config folder: `{ "version": 1, "on": false }`. If `prg` cannot read that file, reading time is off.
- "Delete all reading times", in the same place, asks once more and then deletes the files of all units in all record folders. Your marks stay.
- You can delete the files by hand. `prg` does not write over or delete a file that it cannot read, or one from a later version. After "Delete all reading times", the page names each file that stays.
- If the record folder is a git repository, the files are in it. To leave them out, add the line `*.time.json*` to its `.gitignore`. The last `*` is for a draft that stays when `prg` stops in the middle of a write.

### Code text

The tool stores no code text. The private folder of a command line exists for one call only. A record holds file paths, commit ids, hashes, line numbers, card ids and your own words. The tool reads code from GitHub again when it shows it.

The output of `guide export` does contain code and the descriptions. So can the file that your agent writes. The tool does not keep either one. Delete them when you finish.

## What leaves your machine

- The tool reads from GitHub through `gh`, with GET requests only.
- The local page listens on `127.0.0.1` and needs a token.
- The tool calls a model only for a repository that you set to `cli` or `api`. It does so when you ask a question and when you ask for a guide. After you have pressed the guide button or saved a writer for that repository, it also does so when you open a unit that has no valid guide.
- Then the changed code, the file paths, the rule hits and your questions go to the provider of the writer that the page names. A guide request and a unit-wide question also send the first 4,000 characters of each pull request description, without its HTML comments. A file or hunk question does not:

| Provider | With a plan sign-in | With an API key |
| --- | --- | --- |
| Claude | Anthropic, through `claude` on this machine | Anthropic, or the host in `ANTHROPIC_BASE_URL`. The page shows that host |
| Codex | OpenAI, through `codex` on this machine | OpenAI, through `codex` on this machine |
| Antigravity | Google, through `agy` on this machine | Google, through `agy` on this machine |

- A plan call is paid by that sign-in. A key call is billed to the key. The page names the variable, and never shows or stores the key.
- To check a sign-in or list models, the tool runs status commands of `claude`, `codex` and `agy`. It sends no code with them.
- With `off` and `agent`, the tool calls no model. `guide export` runs only when you run it or ask your agent to run it. If an agent reads the output, the agent sends it to its model provider.
- Check your employer's rules before you use `agent`, `cli` or `api` on work code.
- Opening a unit of a repository with a `contextCommand` runs that program. It gets the titles, descriptions, authors, branches, commit ids and file paths. `prg` does not limit what it does with them. Check your employer's rules first.
- `prg` does not send the output of your command to a model. It does not write that output or the description to disk. The guide on disk can hold one sentence that a model wrote from the description.

## Publishing

`pnpm -s package` builds the npm package in `npm/`. `npm publish ./npm` sends it. The version is in `package.json`.

## State of the project

The project is early. The 12 cards are drafts until the project owner approves them. The page marks a draft card. Expect changes to commands and file formats.

## Licenses

- Code: MIT, see [LICENSE](LICENSE).
- Card texts: CC BY 4.0, see [cards/LICENSE](cards/LICENSE).
- Case notes: CC BY 4.0, see [cases/LICENSE.md](cases/LICENSE.md). Linked code keeps its own license.
- Some fixtures contain code from public repositories. See [fixtures/LICENSES.md](fixtures/LICENSES.md).
