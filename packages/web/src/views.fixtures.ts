import type { ContentHash, QueueView, UnitView } from "@prg/core";

export const queueView: QueueView = {
  dailyMinutes: 60,
  items: [
    {
      id: "octo/widgets#7",
      depth: "Deep",
      timeBand: { lowMinutes: 20, highMinutes: 40 },
      createdAt: "2026-12-20T10:00:00Z",
      prs: [{ ref: { owner: "octo", repo: "widgets", number: 7 }, title: "Rotate session keys" }],
      fits: true,
    },
    {
      id: "octo/widgets#9",
      depth: "Standard",
      timeBand: { lowMinutes: 30, highMinutes: 50 },
      createdAt: "2026-12-21T10:00:00Z",
      prs: [{ ref: { owner: "octo", repo: "widgets", number: 9 }, title: "Add retry to the sync job" }],
      fits: false,
    },
  ],
  closedUnits: 0,
  unread: 0,
  searchIncomplete: false,
};

export const unitView: UnitView = {
  id: "octo/widgets#7",
  depth: "Deep",
  ruleDepth: "Deep",
  override: null,
  timeBand: { lowMinutes: 20, highMinutes: 40 },
  layers: [
    {
      ref: { owner: "octo", repo: "widgets", number: 7 },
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
