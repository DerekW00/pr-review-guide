import type { AboutView, ContentHash, HunkView, LayerView, QueueUnit, QueueView, ReviewThread, UnitView, WriterView } from "@prg/core";

export const WRITER: WriterView = {
  choice: { provider: "claude", access: "key", model: null },
  name: "Claude",
  paidBy: "the key in ANTHROPIC_API_KEY",
  chosen: true,
};

export const queueView: QueueView = {
  items: [
    {
      id: "octo/widgets#7",
      depth: "Deep",
      timeBand: { lowMinutes: 20, highMinutes: 40 },
      minutes: { shown: 15, units: 0 },
      createdAt: "2026-12-20T10:00:00Z",
      prs: [{ ref: { owner: "octo", repo: "widgets", number: 7 }, title: "Rotate session keys" }],
      links: { github: "https://github.com/octo/widgets/pull/7" },
      overridden: false,
      conflict: false,
      reason: { kind: "age", days: 5 },
      waiting: 0,
    },
    {
      id: "octo/widgets#9",
      depth: "Standard",
      timeBand: { lowMinutes: 30, highMinutes: 50 },
      minutes: { shown: 30, units: 0 },
      createdAt: "2026-12-21T10:00:00Z",
      prs: [{ ref: { owner: "octo", repo: "widgets", number: 9 }, title: "Add retry to the sync job" }],
      links: { github: "https://github.com/octo/widgets/pull/9" },
      overridden: false,
      conflict: false,
      reason: { kind: "age", days: 4 },
      waiting: 0,
    },
  ],
  hidden: [],
  closedUnits: 0,
  unread: 0,
  searchIncomplete: false,
  askedUnread: false,
};

function rankedUnit(number: number, title: string, fields: Partial<QueueUnit>): QueueUnit {
  return {
    id: `octo/widgets#${number}`,
    depth: "Standard",
    timeBand: { lowMinutes: 1, highMinutes: 3 },
    minutes: { shown: 30, units: 0 },
    createdAt: "2026-12-23T10:00:00Z",
    prs: [{ ref: { owner: "octo", repo: "widgets", number }, title }],
    links: { github: `https://github.com/octo/widgets/pull/${number}` },
    overridden: false,
    conflict: false,
    reason: { kind: "age", days: 2 },
    waiting: 0,
    ...fields,
  };
}

export const rankedView: QueueView = {
  ...queueView,
  closedUnits: 3,
  items: [
    rankedUnit(55, "Fix the date in the export file name", {
      depth: "Skim",
      minutes: { shown: 10, units: 0 },
      reason: { kind: "due", label: "W-9", due: "2026-12-26", inDays: 1 },
    }),
    rankedUnit(50, "Rotate the sign-in keys", {
      depth: "Critical",
      minutes: { shown: "over_90", units: 0 },
      prs: [
        { ref: { owner: "octo", repo: "widgets", number: 50 }, title: "Rotate the sign-in keys" },
        { ref: { owner: "octo", repo: "widgets", number: 51 }, title: "Use the new keys" },
      ],
      reason: { kind: "waiting", prs: 1 },
      waiting: 1,
    }),
    rankedUnit(29, "Change the upload table", {
      depth: "Deep",
      minutes: { shown: 60, units: 0 },
      createdAt: "2026-12-18T10:00:00Z",
      reason: { kind: "age", days: 7 },
      conflict: true,
    }),
  ],
};

export const unitView: UnitView = {
  id: "octo/widgets#7",
  depth: "Deep",
  ruleDepth: "Deep",
  override: null,
  timeBand: { lowMinutes: 20, highMinutes: 40 },
  minutes: { shown: 15, units: 0 },
  layers: [
    {
      ref: { owner: "octo", repo: "widgets", number: 7 },
      links: { github: "https://github.com/octo/widgets/pull/7" },
      title: "Rotate session keys",
      commit: "0123456789abcdef0123456789abcdef01234567",
      depth: "Deep",
      timeBand: { lowMinutes: 20, highMinutes: 40 },
      hits: [],
      logicLines: 2,
      sizeDecides: true,
      notChecked: [],
      stops: [
        {
          id: "not-placed",
          title: "Not placed",
          hunks: [
            {
              part: { pr: 7, path: "src/session.ts", contentHash: "0123456789abcdef" as ContentHash, occurrence: 0 },
              oldRange: { start: 1, count: 1 },
              newRange: { start: 1, count: 1 },
              text: "@@ -1 +1 @@\n-const ttl = 60;\n+const ttl = 30;",
              status: "open",
              threads: [],
            },
          ],
        },
      ],
      otherThreads: [],
    },
  ],
  openHunks: 1,
  endState: null,
};

function hunk(pr: number, path: string, hash: string, text: string, threads: readonly ReviewThread[] = []): HunkView {
  return {
    part: { pr, path, contentHash: hash as ContentHash, occurrence: 0 },
    oldRange: { start: 12, count: 1 },
    newRange: { start: 12, count: 1 },
    text,
    status: "open",
    threads,
  };
}

export function thread(path: string, author: string, body: string): ReviewThread {
  return {
    path,
    line: 12,
    side: "new",
    outdated: false,
    comments: [{ author, body, createdAt: "2026-12-21T10:00:00Z" }],
  };
}

const bottomLayer: LayerView = {
  ref: { owner: "octo", repo: "widgets", number: 7 },
  links: { github: "https://github.com/octo/widgets/pull/7" },
  title: "Rotate session keys",
  commit: "0123456789abcdef0123456789abcdef01234567",
  depth: "Critical",
  timeBand: { lowMinutes: 20, highMinutes: 45 },
  hits: [
    { area: "auth", label: "Confirmed", path: "src/session.ts", line: 12, side: "new", ruleId: "a", reason: "session lifetime" },
    { area: "money", label: "Likely", path: "src/price.ts", line: 3, side: "old", ruleId: "b", reason: "price removed" },
    { area: "ci", label: "Possible", path: ".github/ci.yml", line: 0, side: "file", ruleId: "c", reason: "workflow file" },
  ],
  logicLines: 61,
  sizeDecides: false,
  notChecked: [
    "img/logo.png: no patch text from GitHub (binary, too large, or a rename with no change)",
    "review threads: could not be read from GitHub",
  ],
  stops: [
    {
      id: "auth",
      title: "auth",
      hunks: [
        hunk(7, "src/session.ts", "1111111111111111", "@@ -12 +12 @@\n-const ttl = 60;\n+const ttl = 30;", [
          thread("src/session.ts", "mona", "Why shorter?"),
        ]),
      ],
    },
    {
      id: "not-placed",
      title: "Not placed by a rule",
      hunks: [hunk(7, "src/util.ts", "2222222222222222", "@@ -12 +12 @@\n-old\n+new")],
    },
  ],
  otherThreads: [thread("src/elsewhere.ts", "hubot", "Unrelated note")],
};

const topLayer: LayerView = {
  ref: { owner: "octo", repo: "widgets", number: 8 },
  links: { github: "https://github.com/octo/widgets/pull/8" },
  title: "Use the new keys",
  commit: "fedcba9876543210fedcba9876543210fedcba98",
  depth: "Skim",
  timeBand: { lowMinutes: 1, highMinutes: 3 },
  hits: [],
  logicLines: 4,
  sizeDecides: true,
  notChecked: [],
  stops: [
    {
      id: "not-placed",
      title: "Not placed by a rule",
      hunks: [hunk(8, "src/use.ts", "3333333333333333", "@@ -12 +12 @@\n-a\n+b")],
    },
  ],
  otherThreads: [],
};

export const stackView: UnitView = {
  id: "octo/widgets#7",
  depth: "Critical",
  ruleDepth: "Critical",
  override: null,
  timeBand: { lowMinutes: 21, highMinutes: 48 },
  minutes: { shown: 30, units: 0 },
  layers: [bottomLayer, topLayer],
  openHunks: 3,
  endState: null,
};

const aboutBody: NonNullable<AboutView["descriptions"][number]["full"]> = {
  blocks: [
    { kind: "heading", text: "Why" },
    { kind: "text", text: "Sessions stay open too long on shared machines." },
    { kind: "item", text: "Shorten the lifetime", depth: 0 },
  ],
  left: { comments: 0, images: 0, html: 0 },
  cut: false,
};

export const aboutView: AboutView = {
  descriptions: [{ pr: 7, author: "mona", preview: aboutBody, full: aboutBody }],
  folders: [{ path: "src", files: 1, newFiles: 0 }],
  moreFolders: 0,
  command: { state: "set", name: "notes", key: "key-1" },
};
