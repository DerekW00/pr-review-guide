# pr-review-guide

A local tool that helps you read your own pull requests. The command is `prg`.

It is for an early-career engineer who wants to understand what they ship while AI writes much of the code. You do not have time to read every change closely. The tool shows which changes need your time, keeps a record of what you read, and teaches the engineering decisions behind the changes.

## What it does not do

- It gives no verdict. It does not say that a change is good or safe.
- It gives no score.
- It writes nothing to GitHub. It does not approve, comment, label or merge.
- It does not let a model lower a depth.
- It does not search for bugs.

## Requirements

- Node 22.12 or later.
- pnpm. We use pnpm 12. The project does not pin a pnpm version.
- The GitHub CLI `gh`, signed in (`gh auth login`). You do not need it to try the fixtures.

## Install and first run

Get the source. Then run these commands in its folder.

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
| `queue` | Lists your open units, deepest first, and shows what fits your day. | `pnpm -s prg queue` |
| `open [owner/repo#number]` | Starts the local page, at the queue or at one unit. | `pnpm -s prg open` |
| `study` | Starts the local page at a study session. | `pnpm -s prg study` |
| `today` | Prints one JSON line about what you did today. | `pnpm -s prg today` |
| `tune [--limit 100] [--rules <file>]` | Shows how the rules spread your recent pull requests over the depths. | `pnpm -s prg tune --limit 100` |
| `guide export <owner/repo#number>` | Prints the changes of one unit as JSON, for your coding agent. | `pnpm -s prg guide export 'better-auth/better-auth#13094' --fixtures fixtures --config-dir ../prg-try` |
| `guide import <file>` | Checks a guide file and stores it. | `pnpm -s prg guide import fixtures/guides/better-auth__better-auth__13094.json --fixtures fixtures --config-dir ../prg-try` |

The two `guide` examples need `modelRoute` in `../prg-try/settings.json`. See "Settings".

`today` reads only your local records. The other examples without `--fixtures` read your own GitHub account. `tune` has no sample data: we tested it with a replacement for `gh` only. We ran the other commands with sample data. We did not run `gh auth login`.

## Depths

Fixed rules give each unit a depth: Skim, Standard, Deep or Critical. The rules look at paths, added lines and size. CI, sign-in and money changes start high. Each reason names a file, and a line where it can. You can change a depth, and you must give a reason. The page also lists what the tool did not check.

## Reading a unit

The page shows the changed parts (hunks) in a reading order. The marks always go to the current hunk, which has a coloured edge. Give each hunk one of four marks:

- **I read and can explain this**: you can say what it does and why.
- **I have a gap here**: you read it, and something is still not clear.
- **skip**: you did not read it. The record says so.
- **not applicable**: it needs no reading, for example generated code.

After a mark, the page goes to the next hunk with no mark. For half a second it takes no new mark, so a double click cannot mark two hunks. If the current hunk is not in view, a mark key only brings it into view.

You can take a mark back with `u` or "Undo". The record is append-only: it keeps the mark and adds that you took it back.

| Key | What it does |
| --- | --- |
| `j` / `k` | Next or previous hunk |
| `n` | Next hunk with no mark |
| `1` `2` `3` `4` | The four marks, in the order above |
| `u` | Take back a mark |
| `o` | Open or close the card |
| `a` | Ask about this hunk (only with the route `api`) |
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

## Model guide (optional)

This route is off. You turn it on for each repository with `modelRoute`. Then you ask your own coding agent, in a new session, to follow `skills/prg-guide/SKILL.md`. The agent exports the unit, writes a guide and imports it.

The import checks that the guide places each change once and that each cited line exists. The page labels this text "Written by a model". On a Deep or Critical unit, the guide stays closed until you answer or skip a written prompt, or mark a part. A guide can raise a depth with a cited line. It cannot lower one.

## Live questions and live guide (optional)

With the route `api`, the tool calls the Claude API itself. You can ask a question about a hunk, its file or the whole unit, and the answer comes while the model writes it. You can also let the tool write the guide. This route is off.

1. Turn it on for one repository: set `"modelRoute": { "<owner>/<repo>": "api" }`. See "Settings".
2. Sign in with `ant auth login`, or set `ANTHROPIC_API_KEY`, and start `prg` again. The tool never reads or stores the key.

- What is sent: the changed code of the hunk, the file or the unit that you ask about, the file paths, commit ids and line numbers, the rule hits, and your question. The paths and line ranges of the other hunks go too. So do the earlier turns of the same thread, and the text of a question that the tool has asked you and that is still open. A guide sends the whole unit. The first line of an answer says how much was sent.
- On a Deep or Critical unit, a question covers at most one file until you answer or skip a written prompt, or mark a part.
- The model gives no verdict. The page hides a sentence that holds a verdict word, and it marks a cited line that was not sent. A follow-up question sends the earlier answers in full, hidden sentences too.
- What is kept: the record gets one event for each question, with the place, the scope and the turn. It holds no question and no answer. A thread is only in the memory of `prg`. It ends after 8 answers, after 30 minutes without a question, when the pull request changes, or when you stop `prg`. A guide that passes the check is stored in the config folder, like an imported one.
- Daily limit: `model.dailyTokens` counts all tokens that the API reports. One question and one guide can run at the same time. The tool does not cut a running call, so one call can pass the limit. If a question and a guide start together, they can pass it by one more call.

## Settings

The settings file is `~/.config/prg/settings.json`. It is optional, but the tool needs `recordDirs` to open a unit.

```json
{
  "dailyMinutes": 45,
  "preset": "learn",
  "recordDirs": { "better-auth/better-auth": "~/pr-records/better-auth" },
  "activeCards": ["race-check-then-write"],
  "study": { "items": 3 },
  "modelRoute": { "better-auth/better-auth": "agent" }
}
```

To let the tool call the Claude API for one repository:

```json
{
  "recordDirs": { "better-auth/better-auth": "~/pr-records/better-auth" },
  "modelRoute": { "better-auth/better-auth": "api" },
  "model": { "id": "claude-opus-5-6", "askEffort": "low", "guideEffort": "medium", "dailyTokens": 200000 }
}
```

- `preset` is `ship` (no teaching), `learn` (default) or `study` (more prompts).
- Six cards are active from the start. `activeCards` adds others.
- `port` sets a fixed port for the local page. Use it when you reach the page through an SSH tunnel. Without it, the system picks a free port.
- `modelRoute` has one value for each repository. The default is `off`.
  - `off`: no model text.
  - `agent`: you can export a unit and import a guide that your own agent wrote. The tool makes no call.
  - `api`: the same as `agent`, and the tool may send changed code of this repository to the Claude API.
  - The case of the name does not matter. If two entries name the same repository, one `off` turns it off. If they differ in another way, the value is `agent`. The tool refuses a settings file that has exactly the same key twice in `modelRoute`.
  - If GitHub has renamed or moved the repository, the entry of the old name does not count. The tool tells you the new name.
- `model` is only for the `api` route. All its fields are optional.
  - `id`: the model. The default is `claude-opus-5-6`. This model needs 30-day data retention. If your organization has zero data retention, use `claude-opus-5-5`.
  - `askEffort` (default `low`) and `guideEffort` (default `medium`): `low`, `medium`, `high`, `xhigh` or `max`.
  - `dailyTokens`: the limit for one local day, default 1,000,000. The tool checks it before each call. `0` blocks all calls.
  - `maxContextChars`: the most characters of code in one call, default 240,000.
  - `fallback`: with `default`, the API can use another model when this one declines. `off` stops that.
- The settings file holds no API key, and the tool refuses one there. The Anthropic SDK finds the key itself: `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`. The SDK also follows its other variables, for example `ANTHROPIC_BASE_URL`, which changes where the code goes. The tool shows the host when it is not `api.anthropic.com`, and it refuses `http` except on this machine.
- The tool refuses a setting that it does not know.
- You can add private rules in `~/.config/prg/rules/<owner>__<repo>.json`.

## Where your data is

- Records: in the folder that `recordDirs` names. Each unit has an event file and a Markdown page.
- Study log, stored guides and private rules: in the config folder.
- `model-usage.jsonl` in the config folder: the time and the token counts of each API call, and nothing else.

The tool stores no code text. A record holds file paths, commit ids, hashes, line numbers, card ids and your own words. The tool reads code from GitHub again when it shows it.

The output of `guide export` does contain code. So can the file that your agent writes. The tool does not keep either one. Delete them when you finish.

## What leaves your machine

- The tool reads from GitHub through `gh`, with GET requests only.
- The local page listens on `127.0.0.1` and needs a token.
- The tool calls a model only for a repository that you set to `api`, and only when you ask a question or ask for a guide. Then the changed code, the file paths, the rule hits and your questions go to the Claude API, or to the host that the Anthropic SDK is set to.
- With `off` and `agent`, the tool calls no model. `guide export` runs only when you run it or ask your agent to run it. If an agent reads the output, the agent sends it to its model provider.
- Check your employer's rules before you use `agent` or `api` on work code.

## State of the project

The project is early. The 12 cards are drafts until the project owner approves them. The page marks a draft card. Expect changes to commands and file formats.

## Licenses

These are the proposed licenses.

- Code: MIT, see [LICENSE](LICENSE).
- Card texts: CC BY 4.0, see [cards/LICENSE](cards/LICENSE).
- Case notes: CC BY 4.0, see [cases/LICENSE.md](cases/LICENSE.md). Linked code keeps its own license.
- Some fixtures contain code from public repositories. See [fixtures/LICENSES.md](fixtures/LICENSES.md).
