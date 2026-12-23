# Step 3 design: teaching cards in review

All numbers are first values. Five decisions shape the rest:

- A card is one design-review question. Broad topics are split; only their first decision ships now.
- Card rules live in their own pack (`rules/cards.json`, same `RulePack` format, `area` = card id) and never reach `triage`, so a card never changes a depth. A private card pack per repository, in the owner's config folder, overrides by rule id.
- Skim units show nothing. Standard units show card links only. Deep and Critical units (my reading of "highest-risk units") get one open card and at most one written prompt.
- Card events are new event types. They never change a hunk's status or the right to close a unit.
- A written prompt is only the area question, meeting 2 or meeting 3. The meeting 1 guess is optional, is never a skip and never counts in the cap.

## 1. The 12 first cards

1. `errors-swallowed-failure`: **When this fails, who finds out?** A catch that only logs or returns a default makes a failed action look like a success.
2. `retry-which-errors`: **Which failures may this code try again?** A retry helps only when the failure can pass by itself. Otherwise it adds load and delay.
3. `idempotency-repeat-is-safe`: **What happens when this runs twice with the same input?** Retries, queues and webhooks can deliver a request twice. A second run must not repeat the effect.
4. `timeout-on-outbound-call`: **How long may this call wait, and what happens then?** A call with no time limit holds a connection for as long as the other side stays silent.
5. `migration-old-code-still-runs`: **Can the previous release run on this schema?** During a deploy and after a rollback, old code uses the new schema. A one-step rename or drop breaks it.
6. `authz-which-rows`: **Which rows may this caller touch, and where is that enforced?** Sign-in proves who the caller is. Each query must still limit the rows to that caller's.
7. `schema-lock-blocks-writes`: **What does this statement lock, and for how long on the largest table?** A schema statement can block writes for as long as it scans or rewrites the table.
8. `race-check-then-write`: **What stops another request changing what this code just read?** Read, decide, write is right for one request and can be wrong for two at once.
9. `compat-old-readers-and-writers`: **Who uses this shape with code that this change does not update?** Clients, other services, queued messages and stored rows keep the old shape.
10. `rollout-how-to-stop`: **How do we stop this without a deploy, and what runs when it is off?** A change that reaches everyone at once can only be stopped by another release.
11. `evals-evidence-for-prompt-change`: **What shows that this prompt or tool-schema change did not make other cases worse?** A prompt edit changes behavior on every input, and no compiler sees it.
12. `test-what-would-fail`: **Which wrong version of the code would make this test fail?** A test proves only what its assertions can tell apart.

**Cards 1 to 6 ship first:**

1. Meetings 2 and 3 need a written prompt, which exists only on Deep and Critical units. Cards 6, 3 and 5 match inside the auth, money and stored-data areas, so they return where a prompt is allowed.
2. Cards 1, 2 and 4 have Strong or Moderate failure evidence in the report, match in any service code, and chain with card 3: a timeout causes a retry, a retry causes a repeat.
3. All six have line rules in file types the masker knows, so each hit shows a line.

Cards 7 to 12 wait: 7 is Postgres-only and shares hunks with 5; the dangerous case of 8 leaves no line; 9 and 11 match whole files; 10 is about an absent line; 11 and 12 have no checked primary source.

Gate before writing 7 to 12: replay the pack on the owner's last 100 PRs. A card that returns in fewer than 2 units within 30 days ships as a link.

## 2. Match rules

**Confirmed**: the matched line is itself the act the card asks about. **Likely**: the line is where the decision is normally made, so the question is worth asking even when the answer is "already fine".

Regex is raw source: double each backslash in JSON. `±` = `addedLine` and `removedLine`; `+` = `addedLine`; `-` = `removedLine`. `CODE` = `ts, tsx, js, jsx, mjs, cjs, py, go, java, rs`; `JS` = the first six. `T` = `skipTests: true`. Each head line: rule id, card id, label, then exts if any. The JSON pack is `rules/cards.json`.

```
errors-empty-catch  errors-swallowed-failure  Confirmed  JS  T
 + \bcatch\s*(?:\([^)]*\))?\s*\{\s*\}|\.catch\(\s*(?:\(\s*\w*\s*\)|\w+)\s*=>\s*(?:\{\s*\}|null|undefined)\s*\)
errors-catch-added  errors-swallowed-failure  Likely  JS, py  T
 + ^\s*\}?\s*catch\s*(?:\([^)]*\))?\s*\{\s*$|^\s*except\b[^:]*:
retry-setting  retry-which-errors  Likely  CODE  T
 ± \b(?:maxRetries|max_retries|retries|maxAttempts|max_attempts|retryCount|retry_count)\s*[:=](?!=)|\b(?:retry|withRetry|withRetries|pRetry|asyncRetry|backOff|shouldRetry|isRetryable)\(|^\s*@retry\b
idem-key  idempotency-repeat-is-safe  Confirmed  CODE, sql
 ± [Ii]dempoten|IDEMPOTEN
idem-handler-write  idempotency-repeat-is-safe  Likely  T
 paths **/{webhook,webhooks,jobs,workers,consumers,queues,subscribers}/**  **/*{webhook,Webhook,consumer,Consumer,worker,Worker}*.*
 + \.(?:create|createMany|insert|insertInto|save|sendMail|sendEmail|publish|enqueue|charge|capture|increment|decrement)\(
timeout-setting  timeout-on-outbound-call  Likely  CODE  T
 ± \b(?:timeout|timeoutMs|timeout_ms|requestTimeout|connectTimeout|connectionTimeout|socketTimeout|readTimeout|headersTimeout|bodyTimeout|deadline)\s*[:=](?!=)(?!\s*setTimeout\b)|\bAbortSignal\.timeout\(|\bcontext\.With(?:Timeout|Deadline)\(
migration-breaking-sql  migration-old-code-still-runs  Confirmed  sql
 + \b(?:DROP|drop)\s+(?:TABLE|table|COLUMN|column)\b|\b(?:RENAME|rename)\s+(?:TO|to|COLUMN|column)\b|\b(?:SET|set)\s+(?:NOT|not)\s+(?:NULL|null)\b|\b(?:ALTER|alter)\s+(?:COLUMN|column)\s+\S+\s+(?:(?:SET|set)\s+(?:DATA|data)\s+)?(?:TYPE|type)\b
migration-breaking-code  migration-old-code-still-runs  Likely  ts, js, mjs, cjs, py  T
 + \.(?:dropColumn|dropColumns|dropTable|renameColumn|renameTable)\(|\bop\.(?:drop_column|drop_table|rename_table)\(
authz-filter-removed  authz-which-rows  Likely  CODE, sql  T
 - \b(?:tenantId|tenant_id|orgId|org_id|organizationId|organization_id|workspaceId|workspace_id|ownerId|owner_id)\b
authz-query-in-handler  authz-which-rows  Likely  T
 paths **/{routes,api,handlers,controllers,resolvers,trpc}/**
 + \.(?:findUnique|findUniqueOrThrow|findFirst|findFirstOrThrow|findMany|findById|findOne|findByPk|updateMany|deleteMany)\(
locks-blocking-ddl  schema-lock-blocks-writes  Likely  sql
 + \b(?:CREATE|create)\s+(?:(?:UNIQUE|unique)\s+)?(?:INDEX|index)\s+(?!\s*(?:CONCURRENTLY|concurrently)\b)|\b(?:ADD|add)\s+(?:CONSTRAINT|constraint)\b(?!.*(?:NOT\s+VALID|not\s+valid))|\b(?:SET|set)\s+(?:NOT|not)\s+(?:NULL|null)\b|\b(?:ALTER|alter)\s+(?:COLUMN|column)\s+\S+\s+(?:(?:SET|set)\s+(?:DATA|data)\s+)?(?:TYPE|type)\b
race-transaction-or-lock  race-check-then-write  Likely  any  T
 ± \$transaction\(|\.transaction\(|\bisolationLevel\b|\.forUpdate\(|\bwith_for_update\(|\bselect_for_update\(|\btransaction\.atomic\b|\bBeginTx\(|\b(?:FOR|for)\s+(?:UPDATE|update|SHARE|share)\b|\b(?:SERIALIZABLE|serializable)\b
compat-contract-file  compat-old-readers-and-writers  Likely  path only
 paths **/{openapi,swagger}.{yaml,yml,json}  **/*.{proto,graphql,avsc}
compat-export-removed  compat-old-readers-and-writers  Likely
 paths **/index.{ts,js}
 - ^\s*export\b
rollout-flag  rollout-how-to-stop  Likely  CODE  T
 ± \b(?:isFeatureEnabled|is_feature_enabled|getFeatureFlag|useFeatureFlag\w*|useFlags?|boolVariation|stringVariation)\(|\b(?:featureFlags?|feature_flags?)\.\w+
evals-prompt-file  evals-evidence-for-prompt-change  Likely  path only
 paths **/{prompts,prompt_templates}/**  **/*.prompt.*  **/*{_prompt,-prompt,Prompt,_prompts,-prompts,Prompts}.{ts,js,py,md,txt,yaml,yml,json}
evals-tool-schema  evals-evidence-for-prompt-change  Likely  ts, tsx, js, mjs, py  T
 ± \b(?:systemPrompt|system_prompt|SYSTEM_PROMPT|inputSchema|input_schema|toolChoice|tool_choice)\b
test-weak-assert-js  test-what-would-fail  Likely
 paths **/*.{test,spec}.{ts,tsx,js,jsx,mjs,cjs}  **/__tests__/**
 + \.(?:toBeDefined|toBeTruthy|toBeFalsy|toMatchSnapshot|toHaveBeenCalled)\(\s*\)|\.not\.toThrow\(\s*\)
test-weak-assert-py  test-what-would-fail  Likely
 paths **/test_*.py  **/*_test.py  **/tests/**/*.py
 + ^\s*assert\s+[\w.]+(?:\s+is\s+not\s+None)?\s*$|\.assert_called\(\s*\)
```

Likely false hit, then why the label holds:

- `errors-empty-catch`: best-effort cleanup. The line itself discards the failure.
- `errors-catch-added`: a catch that rethrows. Every new catch decides what the caller sees.
- `retry-setting`: test-runner `retries:` in a config file. Names are exact; strings are masked.
- `idem-key`: a rename of key plumbing. The code names the decision.
- `idem-handler-write`: an in-memory `.create(` in a worker file. The path says "redelivered", the verb "effect".
- `timeout-setting`: UI durations. A changed or removed limit is the decision.
- `migration-breaking-*`: down migrations; a table created in the same unit. The SQL statement is the breaking step; a helper name proves less.
- `authz-filter-removed`: a reformatted line. A removed filter leaves no added line.
- `authz-query-in-handler`: public data; scoping in a lower layer. The answer then names that layer.
- `locks-blocking-ddl`: a new table; `NOT VALID` on the next line; not Postgres. Hence only Likely.
- `race-transaction-or-lock`: a transaction that only groups writes. The line sets scope and locking.
- `compat-*`: an additive or comment-only edit. Additive edits still raise the question.
- `rollout-flag`: a permanent plan switch. The off state still needs an answer.
- `evals-*`: CLI or UI "prompt" folders. Likely until the replay shows precision.
- `test-weak-assert-*`: an existence check before an exact assertion. Alone, it accepts many wrong results.

A file-level hit attaches to the file's first hunk. Do not widen a pattern for multi-line shapes (a log-only catch body, a call with no timeout). Those need ast-grep later.

## 3. Card content

[CHECK] marks a claim to verify before approval.

**1 `errors-swallowed-failure`**
- Not when: the failure is expected and has a designed fallback (a cache miss).
- Check: what the caller gets after the catch; which error kinds land in it.
- Apply: "This call fails for every request for one hour. What does the user see, and what tells the team?"
- Points: (a) what the caller receives after the catch; (b) whether that differs from a real success; (c) the signal that reaches a person, or none.
- Source: Yuan et al., OSDI 2014, https://www.usenix.org/conference/osdi14/technical-sessions/presentation/yuan

**2 `retry-which-errors`**
- Not when: another layer already retries; the work is not safe to repeat (card 3).
- Check: which errors or status codes reach the retry; what ends it.
- Apply: "The dependency answers every call with 'invalid request'. How many calls does one user action cause?"
- Points: (a) separates failures that can pass from permanent ones; (b) permanent ones fail at once; (c) a bound on attempts or total time.
- Source: Stoica et al., SOSP 2024, https://bastoica.github.io/files/papers/2024_sosp_wasabi.pdf . [CHECK] any list of retryable status codes against https://www.rfc-editor.org/rfc/rfc9110

**3 `idempotency-repeat-is-safe`**
- Not when: the effect is the same by nature (upsert by a natural key).
- Check: which effects happen per run; whether the duplicate check is a constraint or a read followed by a write.
- Apply: "The sender times out after this handler committed, and sends again. What exists twice?"
- Points: (a) the effects that would repeat; (b) a key the sender creates once per intent, not per attempt; (c) an atomic duplicate check.
- Source: https://www.rfc-editor.org/rfc/rfc9110#section-9.2.2 . [CHECK] "delivers more than once" per sender named.

**4 `timeout-on-outbound-call`**
- Not when: the call is in-process; the caller's deadline is already passed in.
- Check: the limit and where it is set; why a limit was raised or removed.
- Apply: "The dependency accepts the connection and never answers. What is held, and for how long?"
- Points: (a) the limit and its place; (b) it is below the caller's limit; (c) what is released or returned when it fires.
- Source: https://grpc.io/docs/guides/deadlines/ . [CHECK] the default timeout of each client named.

**5 `migration-old-code-still-runs`**
- Not when: the table is created in this unit; a down migration.
- Check: which deployed code uses the changed column; whether migration or code deploys first.
- Apply: "The migration has run and the new code is rolled back. Which query fails?"
- Points: (a) old-code reads and writes of the changed object; (b) the deploy order; (c) add first, remove in a later release.
- Source (link only): https://martinfowler.com/bliki/ParallelChange.html

**6 `authz-which-rows`**
- Not when: the data is public by design; a lower layer scopes every query.
- Check: where the id in the query comes from; the owner or tenant condition in the same query.
- Apply: "A user of tenant A sends this request with an id of tenant B. What comes back?"
- Points: (a) the id comes from the request and is not trusted; (b) the tenant condition and where it is enforced; (c) the tenant comes from the server-side session.
- Source (link only): https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/

**7 `schema-lock-blocks-writes`** (Postgres; the card says so)
- Not when: the table is new or stays small; another engine.
- Check: an index without `CONCURRENTLY`; a constraint without `NOT VALID`.
- Apply: "This runs on a 200-million-row table under traffic. Which requests wait?"
- Points: (a) what is blocked; (b) the time grows with table size; (c) the online form, or why it is not needed.
- Sources: https://www.postgresql.org/docs/current/sql-createindex.html , https://www.postgresql.org/docs/current/sql-altertable.html . [CHECK] every lock statement on the card.

**8 `race-check-then-write`**
- Not when: one writer by design; the condition is inside one atomic statement.
- Check: the read the write depends on; a row lock or conditional write.
- Apply: "Two requests run this for the same row at the same moment. What is the final state?"
- Points: (a) the read the write relies on; (b) [CHECK] a transaction at the default level does not by itself prevent this; (c) the guard.
- Source: https://www.postgresql.org/docs/current/transaction-iso.html

**9 `compat-old-readers-and-writers`**
- Not when: the shape is private to one deployable and is not stored or queued.
- Check: a removed, renamed or newly required field; users outside the repository.
- Apply: "A client built last month and a job queued yesterday both run after this deploy. What breaks?"
- Points: (a) readers and writers not updated here, including stored data; (b) old code with new data works; (c) new code with old data works.
- Sources: https://protobuf.dev/programming-guides/proto3/#updating ; https://google.aip.dev/180

**10 `rollout-how-to-stop`**
- Not when: no behavior changes; a schema step (card 5).
- Check: the switch around the new path; its default.
- Apply: "Ten minutes after release this path fails for every user. What is the fastest action that stops it?"
- Points: (a) the stop action and how long it takes; (b) the default and where it is set; (c) the off path is still tested.
- Source (link only): https://martinfowler.com/articles/feature-toggles.html

**11 `evals-evidence-for-prompt-change`**
- Not when: the text never reaches a model.
- Check: cases run before and after; callers that use the old tool shape.
- Apply: "This edit fixes the reported case. Name one kind of input that worked before and may fail now."
- Points: (a) a case set and a before-and-after comparison; (b) it includes earlier good cases; (c) [CHECK] more than one run per case where output varies.
- Source: find source.

**12 `test-what-would-fail`**
- Not when: a smoke test whose stated purpose is "it runs".
- Check: value or only existence; whether the behavior under test is mocked.
- Apply: "Change the function to return a wrong but well-formed result. Which line of this test catches it?"
- Points: (a) one wrong implementation the test must reject; (b) a comparison with a specific expected value; (c) the mocked parts are not the behavior under test.
- Source: find source (start: DeMillo, Lipton, Sayward, 1978).

## 4. Three meetings: state machine

State is per card, computed by folding the events of every record folder in settings. Stages: 0 new, 1, 2, 3 retired. Gaps: 3 days after meeting 1, 7 days after meeting 2 (`gapDays: [3, 7]`).

Meeting 1: an optional one-line guess at the card's title question, then the full card. Meeting 2: the anchor hunk beside the new hunk, "What do these two changes share?", then the points to tick. Meeting 3: the card stays closed, its apply question is asked about this diff, then the points.

- **Full card opened at stage 0** (any unit): stage 1. This hunk is the anchor for the comparison. Later openings: no effect.
- **Meeting 2 or 3 self-marked with all points ticked**, on or after the due date, in another unit than the last meeting, card not opened before the answer: stage + 1.
- **Self-marked gap** (a point missing): the full card opens. Stage becomes 1, so the next meeting is a comparison. Due in 3 days.
- **Answered after opening the card, or not self-marked**: recorded as such. No stage change.
- **Skip**: recorded. No stage change. Counts in the cap. Not offered again that day. Two skips in a row: no offers for 14 days, and the page says so.
- **Not applicable**: recorded with the rule id. No stage change. The match leaves this unit. No refill, no cap refund.
- **Stage 3**: retired. Matches become links. The page says "three meetings recorded", never "learned".

Meeting 2 takes the anchor hunk only from the same record folder, by its commit. If the commit is gone or the anchor is in another folder, the tool says so and shows the closed card with its apply question.

Rule demotion: when 2 of the last 5 showings of a rule in one repository were marked not applicable, that rule is a link there, and the page says why.

**Record events.** All carry the existing part fields (`partFields`). No field holds code.

- `card_matched` (new): `card`, `rule`, `label`. Once per unit, card and part; Confirmed and Likely only.
- `card_shown` (extend): `card`, `cardVersion`, `rule`, `label`, `meeting` (1, 2, 3), `view` (`glance`, `full`, `compare`, `closed`), `why` (`due`, `shipped`, `new`, `owner`).
- `card_guessed` (new): `card`, `words`.
- `prompt_offered` (extend): `prompt` (`area` or `card`), `area` or `card`, `meeting` for a card.
- `prompt_answered` (new): as `prompt_offered`, plus `words`, `earlier` (unit, pr, path, contentHash, occurrence, commit, range, or null), `earlierMissing` (`commit_gone`, `other_folder` or null).
- `prompt_skipped` (new): as `prompt_offered`.
- `card_self_marked` (new): `card`, `cardVersion`, `meeting`, `points` (point id to true or false).
- `card_not_applicable` (new): `card`, `rule`.

Do not reuse `answered`, `self_marked`, `skipped` or `not_applicable` for cards. Those mark a hunk.

## 5. Selection

`selectForUnit` is a pure function in `core`. Inputs: `now`; the unit (id, depth, record folder, card matches with stop index and part); the area due for "what is this part for?", or none; card states; `shippedNoAnswer` per card (units with `card_matched` and `unit_closed` in the last 30 days and no `prompt_answered` for it); `promptsToday` (distinct units with `prompt_offered` today, local date); settings.

1. Teaching off or Skim: nothing. Standard: links only.
2. The prompt slot is free when `promptsToday < cap` and this unit has had no prompt. One prompt per unit, ever.
3. A due area question takes a free slot. It is due once per repository and area: the offer ends it, answered or skipped.
4. Candidates: Confirmed or Likely matches of active cards that are not retired, snoozed, skipped today, marked not applicable here, or in their gap. One match per card: Confirmed first, then earliest stop.
5. Tiers: (1) due; (2) new, with `shippedNoAnswer` of 2 or more; (3) new. With no free slot, tier 1 is dropped: a due meeting waits.
6. Tie-breaks: tier 1 by earliest due date; tier 2 by higher count; then Confirmed before Likely; then earliest stop in reading order; then card id.
7. The first candidate is the unit's one open card, shown at its stop as the glance line. Meeting 1 adds a guess field only when the slot is free, and does not use the slot. Meetings 2 and 3 use it. Other matches go to a closed list.

Printed text, always with the cause `Matched line {n}: {rule reason} ({label}, rule {id}).`:

- `Due: you read this card on {date} at {path} (#{pr}). Meeting {m} of 3.`
- `New to you: {k} units you closed in the last 30 days had this decision and no answer.`
- `New to you: first match in reading order.`
- `No written question here: this unit's question is about "{area}".` or `No written question here: today's {cap} are used.`
- On a link: `Returns after {date}.` or `Due. Waits for a unit with a free question.`

**Four days** (cap 2; last month the owner closed 3 units with new catch blocks and no answer):

- **Mon.** U1, Critical, first auth unit, cards 1 and 6 match: the area question takes the slot (1 of 2). Card 1 is tier 2 and beats card 6: glance, no guess field. Opened: stage 1. U2, Deep, `DROP COLUMN`, area already asked: card 5 with a guess, then the full card: stage 1. U3, Standard, `retries:`: link only. U4, Skim: nothing.
- **Tue.** U5, Critical, first money unit: area question (1 of 2); card 3 opened: stage 1. U6, Deep, cards 1 and 4: card 1 is in its gap, a link; card 4 with a guess: stage 1.
- **Thu.** U7, Deep, card 1 due: meeting 2 (1 of 2), the U1 hunk beside this one. 2 of 3 points ticked: gap, due Sun. U8, Deep, card 5 due: meeting 2 (2 of 2), all points: stage 2, due next Thu. U9, Critical, card 6 new: cap used, so glance, no guess. Marked not applicable: recorded, no refill.
- **Next Fri.** U10, Deep, card 5 due: meeting 3 (1 of 2), card closed, all points: retired. U11, Deep, cards 3 (due since last Fri) and 1 (due since Sun): card 3 is longer overdue: meeting 2 (2 of 2). Skipped: recorded. Card 1 is a link that waits.

## 6. Why a user would turn it off, and what prevents it

1. **It asks on busy days and on small changes.** Skim shows nothing and Standard shows links. The cap counts offers, so two skips end the day's questions. Two skips of a card in a row silence it for 14 days.
2. **The card is about code where the decision is not present.** Every card shows the matched line, rule and label. "Not applicable" is one click, costs nothing, and after 2 of 5 turns that rule into a link. Strings, comments and test files do not raise a card.
3. **It feels like a grade, or it repeats what the owner knows.** No score, no "learned", no model. A gap only opens the card and sets a new date. After three meetings the card is a link.

## Not confirmed

- Whether these decisions return often enough. No replay was run.
- Rule precision on real PRs. The pack ran only on 66 synthetic lines, against `packages/core/dist` (`mask.js` there is older than `mask.ts`).
- That the new event types leave `deriveState` unchanged. I traced the code and ran no test.
- Every [CHECK] line. No source was opened: URLs come from the report or from memory.
- The form of meetings 2 and 3 if the paper test cuts the written prompt.

## Card file format

One Markdown file per card, `cards/<id>.md`. YAML front matter, strict: `id`, `title`, `glance`, `version` (1), `status` (`draft` or `approved`), `wave` (1 or 2), `license` (`CC-BY-4.0`), `apply`, `points` (2 to 4 of `{id, text}`), `sources` (1 or more of `{title, url}`). Then exactly three sections: `## Problem and solution`, `## Does not apply when`, `## Check in this diff`. Plain Markdown: paragraphs, lists, inline code and fenced code, no HTML.

- A `draft` card shows the label "Draft: not yet read and approved by you". Only the owner sets `approved`.
- Wave 1 is cards 1 to 6. A wave 2 card shows as a link until the owner turns it on in settings (`activeCards`).

## Rulings by the controller, 22 December 2026

- The paper test is not run. The written prompt is built with a setting that turns it off (`promptCap: 0`), and then meetings 2 and 3 show without a text field.
- All 12 cards are written now. Wave 2 waits as links instead of not being written.
