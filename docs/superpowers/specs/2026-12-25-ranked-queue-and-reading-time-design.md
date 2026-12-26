# Ranked queue, reading time, and what adapts

Date: 2026-12-25. Status: built, except that the page does not send opened concepts yet (S5). Section 10 has the steps.

Labels: **[C]** read in the code. **[R]** computed with a script. **[J]** judgement.

**In one paragraph.** One list, ordered by who or what waits, then depth, then blocked PRs, then age. The minutes come from size at first, and from the reader's own time after 5 units of the same kind. The page returns to the last section, names risky sections that were not read to the end, and says when a concept was explained before. A habit never changes a depth, the order or what is on the page. The formulas are [J]. Only the reader's own data can prove them.

## 1. What the reader sees

`S1`, `S2` and so on are the steps in section 10.

**First day.** Nothing is known.

```
Queue                                    3 ended   Refresh
Times are rough: a guess from size.

1  Fix the date in the export file name                about 10 min
   due tomorrow (W-9)
   Skim · octo/widgets#55 · GitHub                             Hide
2  Rotate the sign-in keys                             about 40 min
   1 PR waits for this
   Critical · octo/widgets#50 · GitHub                         Hide
3  Change the upload table                              about 60 min
   open for 7 days · conflict
   Deep · octo/widgets#29 · GitHub                             Hide
```

```
Rotate the sign-in keys
Critical · about 40 min to read all of it · from size
prg keeps your reading time in ~/pr-records/widgets on my-server.   Turn off
```

The last line shows on each unit page with a guide until the first section is read to the end. After that it is only in the closed block "Reading time" at the end of the page.

**After 5 units, on the second visit to a unit.**

```
Queue, above the list:   Times are rough: from size and your own reading.
Queue, a Standard unit of 120 lines:   about 20 min        (it was 30)
Queue, a Critical unit of 90 lines:    about 40 min        (not changed)
```

```
Show the plan name in the header
Standard · about 20 min to read all of it · from size and your last 5 Skim and Standard units
You left at section 4 on 2026-12-23.   Start from the top
Not read to the end: 6. Key rotation (auth)
```

**After 30 units.** Same rows, no new parts. The minutes use the last 12 units of the same kind. A concept can carry one more line:

```
What stops a second worker from taking the same job?
Explained on 2026-12-11 in octo/widgets#47.      Show the answer
```

**The end of each section, at every stage and for everybody** (not an adaptation):

```
Next: Verification
You can stop here. Not read to the end: 2. Key rotation (auth)
```

- **The end must not depend on marks.** A reader who marks nothing must see it too.
- At most 3 titles in "Not read to the end", then `and 2 more`. At the end of a section the line names only sections before it. On a return it names all.
- Row: only the title of the bottom PR. The titles of a stack are on the unit page.

## 2. Ranking

Sort by these keys, in this order:

| Key | Order |
| --- | --- |
| 1. What waits | **Due** (ticket urgent, overdue, or due by the end of tomorrow), then **asked** (a person asked the reader directly and a person wrote the PR), then the rest |
| 2. Due date | Only inside "due". Earliest first. Urgent with no date counts as today, urgent with a later date sorts by that date |
| 3. Depth | Critical, Deep, Standard, Skim (the reader's changed depth counts) |
| 4. PRs that wait | PRs in the unit minus 1. More first |
| 5. Age | `createdAt` of the oldest PR. Older first |
| 6. Id | Lower first |

- A stack is due or asked if one of its PRs is.
- Days are local days of the machine where `prg` runs.
- Depth is above stack size, because any stack would otherwise sit above a single Critical unit.
- PRs that wait are above age: a late change in the bottom PR has to be carried through all PRs above it [J]. Cost: big new stacks can hold back an old single unit **of the same depth**. Its row then says `open for 9 days`.
- Minutes, marks, reading time and opened units are not keys.

**The row shows one reason:** the first that is true.

| Reason | Text |
| --- | --- |
| Due | `due tomorrow (W-9)`, `due today (W-9)`, `overdue since 23 Dec (W-9)`, `urgent (W-9)` (no date, or a later date) |
| Asked | `mona asks for your review` |
| Waiting | `3 PRs wait for this`. For other reasons, the meta line shows `stack of 4` |
| Age | `opened today`, `open for 1 day`, `open for 6 days` |

One flag can follow: `· conflict`, when the bottom PR has `mergeable === false`. It never moves the unit, because GitHub answers `null` first and the value later.

**Worked example.** Today is 25 December. This is a table test [R].

| Place | Unit | Reason |
| --- | --- | --- |
| 1 | #55 Skim, ticket due 26 Dec | `due tomorrow (W-9)` |
| 2 | #52 Standard, PR by mona | `mona asks for your review` |
| 3 | #50 Critical, stack of 2, 23 Dec | `1 PR waits for this` |
| 4 | #38 Critical, 19 Dec | `open for 6 days` |
| 5 | #41 Deep, stack of 4, 22 Dec | `3 PRs wait for this` |
| 6 | #29 Deep, 18 Dec, conflict | `open for 7 days · conflict` |
| 7 | #47 Standard, 23 Dec | `open for 2 days` |
| 8 | #60 Skim, dependency bot, team asked, 25 Dec | `opened today` |

Without ticket data: `#52 #50 #38 #41 #29 #47 #55 #60` [R].

**Be honest about the effect.** On a day with no ticket data and no colleague asking, keys 1 and 2 are empty. The list is then depth, stack size, age. Ticket data is what makes the order depend on context.

**Signals**

| Signal | Source | Extra requests |
| --- | --- | --- |
| Asked directly | One search: `is:open user-review-requested:@me`, for the queue only | 1 |
| Person or bot | `user.type === "User"` in `/pulls/N` | 0 |
| Conflict | `mergeable` in `/pulls/N` | 0 |
| Due | `queue-hints.json`, section 10 | 0 |

- If the new search fails: use the result of `review-requested:@me`, say `asks you or your team`, and show `Direct review requests not read` above the list.
- An agent that uses a normal user account looks like a person. Known limit.
- Keep `mergeable` out of `PrStanding`: `stands()` compares that object, and a guide would stop with "moved" [C].

**The list must not move by itself.** A return to the queue loads again. The rule for an automatic load: rows on the screen keep their place, gone units leave, new units go to the end. If that differs from the ranked order, show `The order changed.  Show new order`. The button uses the data already loaded. "Refresh" always shows the ranked order. "Hide" removes a row and does not sort again.

## 3. Measuring active time

**The clock** (`reading-clock.ts`, pure: inputs and times in, seconds out)

- It runs when the page is visible, has focus, a guide is open in the model order, and neither the outline drawer nor a dialog covers the code. Without a guide, nothing is measured in version 1.
- Input: scroll, key, click, pointer move. Each gap between two inputs counts `min(gap, 120 s)`. Losing focus or visibility ends the gap at that moment.
- Why 120 [J]: a still screen of code can take minutes, and a shorter limit makes a careful reader look fast. A walk to the kitchen adds at most 2 minutes. Too long is the safe mistake here.
- A gap belongs to the section that was on the reading line (`readIdOnLine`) at its start. Above the first section it is `top`. Do not use `stopOnLine`: it is `null` while a hunk can be marked [C].
- `endSeen`: the bottom of the "Next" button of the section (without one: of the section) was above the bottom of the free screen area. A section that was jumped over in one step does not count, because its end was never on the screen. An end that is there for one frame only does not count.

**A section counts as read to the end** when `endSeen` is true **and** it has at least `max(5, logic lines)` seconds. There is one rule for learning and for the "Not read to the end" line. A section that has more logic lines now than at its last time message does not count, and its end must be seen again.

**Sending.** The page keeps new seconds in memory. It sends them when the section changes, when a section has just been read to the end, each 60 s while active, and when the page is hidden (`fetch` with `keepalive`). A failed send stays in memory and goes with the next one. An answer lost on the way can count up to about 60 s twice. Accept that. No error is shown.

**Storage.** One small file per unit, **in the record folder of its repository**, beside the record:

`<recordDir>/octo__widgets__12.time.json`, mode 0600

```json
{
  "version": 1,
  "unit": "octo/widgets#12",
  "depth": "Standard", "lines": 120, "prs": 1,
  "last": { "pr": 12, "path": "src/a.ts", "contentHash": "0123456789abcdef", "occurrence": 0 },
  "sections": [
    { "first": null, "lines": 0, "seconds": 40, "endSeen": true, "day": "2026-12-26" },
    { "first": { "pr": 12, "path": "src/a.ts", "contentHash": "0123456789abcdef", "occurrence": 0 },
      "lines": 42, "seconds": 95, "endSeen": true, "day": "2026-12-26" }
  ],
  "concepts": [{ "name": "Partial index", "day": "2026-12-26" }]
}
```

- The name is the path of the record with `.jsonl` replaced by `.time.json`, so a stack keeps its file when its bottom PR merges. **It must not end in `.jsonl`:** `readRecords` reads each such file and refuses unknown events [C].
- A section is known by its first hunk (`first`; `null` is `top`). No commit id: new commits do not throw away what was read. A changed first hunk starts a new entry.
- `last`: the last section that reached 20 s in total, or that got 20 s or more in one message. A short look back does not move it.
- `lines`, `depth` and `prs` are filled in by the server, never by the page.
- It holds paths, hashes, seconds, days and concept names. No clock time, no code, no question, no answer, no typed text.
- Limits: 500 sections and 200 concepts (oldest day leaves first), 256 KiB. Write to a temporary file, then rename, one write at a time per file.
- A broken or unknown file counts as no data. It is not overwritten. It never stops the queue or a unit.

**Off and delete.** `reading-time.json` in the config folder: `{ "version": 1, "on": false }`. No file means on. A broken file means **off**. Off means: nothing is measured, read or shown. The block "Reading time" names the host and the folder and has two buttons: "Turn off" and "Delete all reading times". Delete removes only files that match `<owner>__<repo>__<number>.time.json` in the record folders, and drafts of them that a stopped write left. If a file or a folder stays, the answer is an error that names it, and the rest is deleted. Deleting a file by hand works too.

The words are "reading time on this page". The page sees presence, not attention.

## 4. Estimator

One figure: how long to read all of it. It does not say how much time the unit deserves.

```
size(lines) = max(0.8 × lines^0.7, 0.15 × lines)            0.15 min a line = 400 lines an hour
guess       = start + 2 × (PRs − 1) + size(lines)
start       = Skim 1, Standard 5, Deep 10, Critical 15      once per unit, not per PR
```

`lines` are today's logic lines over the whole unit. The two size parts cross near 265 lines [R].

**Learning.** There are two kinds of unit, and they never share data: **light** (Skim, Standard) and **heavy** (Deep, Critical).

A unit counts when its sections that were read to the end hold at least half of its logic lines, it has more than 0 logic lines, and its last day is before today.

```
real = seconds of "top" and of the sections read to the end, in minutes
part = start + 2 × (PRs − 1) + size(lines) × (lines in those sections ÷ lines, at most 1)
y    = ln(real ÷ part), kept between −ln 8 and +ln 8

n = units of this kind, the last 12 at most
n < 5:   minutes = guess
n ≥ 5:   x = guess × e^c,   c = min(ln 3, n ÷ (n + 2) × median(y))
         light:  minutes = max(x, 0.15 × lines, 1)
         heavy:  minutes = max(x, guess)
```

- **Heavy units never get shorter than the guess.** Fast scrolling must not make a Critical unit look small.
- **No unit goes below 400 lines an hour.** So a very fast reader sees figures that are too long. That is on purpose.
- Shown figure: the next step **up** in 1, 2, 3, 5, 7, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 90. Above 90: `more than 90 min`.
- Say `from size` when `n < 5` or when a heavy unit stays at its guess. Else say `from size and your last 5 Skim and Standard units` (or `Deep and Critical units`).

**Test cases** [R]

| Unit, no data | Today | Guess | Shown |
| --- | --- | --- | --- |
| Skim, 20 lines | 3 to 6 | 7.5 | 10 |
| Standard, 120 | 18 to 36 | 27.8 | 30 |
| Critical, 90 | 20 to 45 | 33.7 | 40 |
| Deep, 300 | 45 to 90 | 55.0 | 60 |
| Critical, stack of 5, 60 in all | 100 to 225 | 37.1 | 40 |
| Critical, stack of 3, 300 in all | 60 to 135 or more | 64.0 | 75 |
| Deep, 1,000 | 150 to 300 | 160.0 | more than 90 |

Five light units, each read in full: Standard 120 in 12 min, Skim 20 in 4, Standard 60 in 9, Standard 200 in 20, Skim 40 in 5. `y` = −0.84, −0.63, −0.75, −0.63, −0.84. Median −0.75, c = 5/7 × −0.75 = −0.54.

| Next unit | Guess | Minutes | Shown |
| --- | --- | --- | --- |
| Standard, 60 | 19.1 | 11.2 | 12 |
| Skim, 20 | 7.5 | 4.4 | 5 |
| Standard, 120 | 27.8 | 18.0 (the 400-lines limit; the formula alone gives 16.3) | 20 |
| Critical, 90 | 33.7 | 33.7 (no heavy unit counts yet) | 40 |

| Other cases | Result |
| --- | --- |
| 12 heavy units, all y = −1, Deep 300 | 55.0, shown 60, `from size` |
| 5 heavy units, all y = 0.4, Deep 300 | 73.2, shown 75 |
| Fifth light unit takes 400 min in place of 5 | Standard 120 stays 18.0 |
| 120 lines, half read at the same speed | same y as read in full |

**Check it after 20 counted units**, once, with a script on the files: is the median of |ln(real ÷ shown)| at least 15% better than with the guess alone? If not, remove the learning and keep the guess.

## 5. What adapts in version 1

| | Signal | Rule | Line shown | Undo |
| --- | --- | --- | --- | --- |
| 1. Resume | `last` | Open that section. If it was read to the end, open the next one that was not, and say `You read section 4 to the end on 2026-12-23. This is section 5.` If its first hunk is gone, open the first section not read to the end. Without time data, today's rule stays | `You left at section 4 on 2026-12-23.` | `Start from the top` |
| 2. Risky and not read | Sections read to the end | List flagged sections that were not. Shown on return and at each section end | `Not read to the end: 6. Key rotation (auth)` | Read it |
| 3. Minutes | Section 4 | Section 4 | `from size and your last 5 …` | Turn off, or delete |
| 4. Explained before | The answer of a concept stayed open for 5 s | A concept with the same name (no case, no punctuation) in a later guide gets one line with the last date and unit. Nothing folds | `Explained on 2026-12-11 in octo/widgets#47.` | Turn off, or delete |

- **Flagged section:** it holds a line that a rule hit at Deep or Critical (`hitDepth`), or the line cited for a raised depth. Rules decide this.
- Resume uses the last place also when some hunks have marks. Else one stray mark sends the reader back to section 1 each time.
- The place is worked out once, when the unit opens, and stays still during the visit.
- No. 4 depends on the model using the same name twice. That is not checked yet. A miss shows nothing, so it is safe. If the check finds that fewer than 4 of 5 obvious pairs match, the prompt needs a fixed list of names first.

## 6. Floors and the test for each

| Floor | Test |
| --- | --- |
| A habit never changes a depth, rule hits, order, sections, hunks or marks | For 200 random time files: `UnitView` without `reading` and `minutes` is equal to the view with no file. The same for the ids and order of `QueueView.items` |
| The order cannot use minutes | `RankKeys` has no such field. A type test: `rankUnits` takes `RankKeys` only |
| A habit never shortens a Deep or Critical unit | Random `y` lists: `minutes >= guess` |
| A risky section does not leave the list after a glance | 1 s with the end seen, or 10 min without it: still listed |
| `mayMark` is untouched | No change in `current-hunk.ts`. `mark-safety.test.tsx` passes unchanged. After a resume, `1` marks only a hunk that `mayMark` allows |
| No code text and nothing typed in the file | Strict schema. An e2e test puts a marker word in the code, a question and an answer, then searches the file for it |
| Nothing goes to a model or to the context command | Prompt and context input are the same bytes with and without time files |
| Nothing in browser storage | The existing test style: `localStorage`, `sessionStorage` and `indexedDB` are not used in the new files |
| Only GET to GitHub | `READ_PATH` unchanged. The new search passes it |
| No score or claim | The new texts hold none of: `%`, score, streak, learned, understand, faster, slower, only, safe, ready |

## 7. Types and routes

```ts
// core/src/estimate.ts, pure
export interface UnitSize { readonly depth: Depth; readonly lines: number; readonly prs: number }
export interface ReadUnit { readonly kind: "light" | "heavy"; readonly y: number; readonly day: string }
export interface Minutes { readonly shown: number | "over_90"; readonly units: number } // units 0 = from size
export function sizeGuess(size: UnitSize): number;
export function readUnits(files: readonly TimeFile[], today: string): readonly ReadUnit[];
export function minutesFor(size: UnitSize, read: readonly ReadUnit[]): Minutes;
export function minutesText(minutes: Minutes): string;                 // "about 40 min"

// core/src/reading-time.ts
export const TimeFile = z.strictObject({ /* section 3 */ });
export function isReadToEnd(section: { lines: number; seconds: number; endSeen: boolean }): boolean;
export function addTime(file: TimeFile, added: readonly AddedTime[], day: string): TimeFile;
export function readingView(file: TimeFile | null, view: UnitView, flagged: readonly Flagged[], kept: KeptTime): ReadingView;

export interface ReadingView {
  readonly keptIn: { readonly host: string; readonly folder: string };
  readonly unreadable?: true;                                          // the time file cannot be read: the page measures nothing
  readonly readBefore?: true;                                          // a section of any unit was read to the end
  readonly resume: { readonly stopId: string; readonly leftAt: number | null; readonly day: string } | null;
  readonly flagged: readonly { readonly stopId: string; readonly area: string }[];
  readonly readStops: readonly string[];
  readonly explained: readonly { readonly conceptId: string; readonly day: string; readonly unit: string }[];
}

// core/src/day.ts
export type QueueReason =
  | { readonly kind: "due"; readonly label: string; readonly due: string | null; readonly inDays: number }
  | { readonly kind: "asked"; readonly by: string | null }        // null: "asks you or your team"
  | { readonly kind: "waiting"; readonly prs: number }
  | { readonly kind: "age"; readonly days: number };
export interface RankKeys {
  readonly id: string; readonly depth: Depth; readonly createdAt: string;
  readonly reason: QueueReason; readonly waiting: number;
}
export function rankUnits<T extends RankKeys>(units: readonly T[]): T[];
export function queueReasonText(row: { reason: QueueReason; conflict: boolean }): string;
export function keepOrder<T extends { id: string }>(onScreen: readonly T[], ranked: readonly T[]): T[];
```

- `QueueUnit` = `RankKeys` + `prs`, `links`, `overridden`, `conflict: boolean`, `minutes: Minutes`. `QueueView` gets `askedUnread: boolean` and optional `ticketNotices`, the lines about ticket dates that were not used.
- `UnitView` gets `minutes` and an optional `reading` (absent when off). `TimeBand` is gone.
- `LoadedPr` gets `conflict` and `byPerson`. In `pullSchema`, `mergeable` and `user.type` are optional, so old fixtures still parse.

| Route | Body | Answer |
| --- | --- | --- |
| `POST /api/unit/time` | `{ ref, sections: [{ first: PartKey \| null, seconds: 1..600, endSeen }] (max 50), concepts: [conceptId] (max 5) }` | `{ reading: ReadingView \| null }` |
| `POST /api/reading-time` | `{ "on": boolean }` or `{ "delete": "all" }` | `{}` |

- The server finds the guide section whose first hunk is `first` and works out its lines. If there is none, it leaves the item out and does not fail.
- The time route does not go through `inTurn`: a time message must not wait behind a mark. It has its own write queue. That queue is one for all time files, the switch and "Delete all", so no earlier write lands after "Turn off" or "Delete all" is answered. This holds in one process. Two `prg` processes can lose a time message of each other, and one can still write just after the other has answered.
- It uses `current(ref)`, so it loads from GitHub only after a restart of `prg`.

## 8. Older prg, and no data

| New thing | An older `prg` |
| --- | --- |
| `*.time.json` in a record folder | Ignores it. It reads only `.jsonl` there [C] |
| `queue-hints.json` in a record folder | Ignores it, same reason |
| `reading-time.json` in the config folder | Never opens it |
| Settings, record events, stored guides | No change, so nothing can be refused |

- An older `prg` shows the old times and the old order. Nothing breaks, and no time is measured there.
- Two machines have two sets of files unless the owner syncs the record folder. A sync keeps the last writer. The files are hints, so that is acceptable.
- If the record folder is a git repository, the time files are in it. The README must say so, with the ignore line `*.time.json*`, which also covers a draft.
- No data, a broken file, or off: minutes from size, today's first open hunk, no extra line.
- A later version of the file (`"version": 2`) counts as no data and is not overwritten. "Delete all" leaves it, and a broken file, in place and names them.
- One load reads at most 200 time files, the ones written last.

## 9. Left out

| Left out | Reason |
| --- | --- |
| "Do first" and "Later" | In a short list the reader can open any row |
| Started, marks or opened as a rank key | It would let a habit move the order |
| Failed checks | In a public sample most open PRs had one, so it orders nothing |
| Drafts, labels, milestones | Agent PRs are often drafts. Labels and milestones mean something else in each repository |
| A second branch on a stack (`needs #41 first`) | Rare. It stays its own unit |
| Stopping points from habit | A fixed end at each section does the same, and the learned number sinks by itself |
| Fewer questions when ignored | It teaches less to the person who needs it. An unopened question costs one line |
| Folding concepts, asking them again on a schedule | It needs data on opened answers first |
| A speed per depth, a range, a trend, a "time left" | Too little data, or close to a score |
| Time without a guide, time on GitHub or Linear | No sections there. The page cannot see other sites |
| A `prg usage` command | The files are short and readable |
| Any habit in a prompt | It would leave the machine and make guides outdated |

## 10. Steps

| Step | What | State |
| --- | --- | --- |
| **S0** | Pure parts with the tables above as tests: estimate, time file, clock, order | Built |
| **S1** | Order, reasons, guess in minutes, still list | Built |
| **S2** | Clock on the page, time file, two routes, the block "Reading time" | Built |
| **S3** | Resume, and "Not read to the end" | Built |
| **S4** | Learned minutes | Built |
| **S5** | "Explained on", after the check of the names | The server and the line on the page are built. The page sends no opened concepts yet, so the line does not show. The check of the names is open |
| **S6** | Ticket dates | Built |

- **The risky step is S3.** It changes which hunk is current when a unit opens, and marks go to the current hunk. `mayMark` stays as it is.
- The second risk is S2: it writes into the record folder. A test must show that an append to the record and a time write at the same moment leave both files whole.

**S6, the file.** `queue-hints.json` in the record folder of the repository. A program of the owner writes it, for example each hour. `prg` only reads it and never starts that program.

```json
{ "version": 1, "readAt": "2026-12-25T09:00:00-08:00",
  "prs": { "55": { "label": "W-9", "due": "2026-12-26" }, "61": { "label": "W-12", "urgent": true } } }
```

`label` has at most 40 characters. At least one of `due` and `urgent` must be there. At most 500 PRs and 256 KiB, strict keys. Missing: no line. Broken, or `readAt` older than 48 hours or in the future: not used, and `Ticket dates not used: the file is from 21 Dec` above the list. Labels go through `showBidi` and `plainLine`.

- The day in that line comes from `readAt`. If `readAt` cannot be read, it is the day of the last write of the file.
- The keys are PR numbers and the file names no repository. If `recordDirs` gives the same folder to more than one repository, the dates are not used, and the line says so.
