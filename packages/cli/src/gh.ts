import { execFile } from "node:child_process";
import {
  hunkTexts,
  parseFile,
  parseSections,
  type ChangedFile,
  type FileStatus,
  type HitSide,
  type HunkKey,
  type PrInfo,
  type PrRef,
  type PrState,
  type ReviewThread,
  type ThreadComment,
} from "@prg/core";
import { z } from "zod";

export type Runner = (
  args: readonly string[],
) => Promise<{ code: number; stdout: string; stderr: string }>;

export type GhErrorKind = "missing" | "auth" | "other";

export type SearchScope = "all" | "open";

export class GhError extends Error {
  override readonly name = "GhError";

  constructor(
    readonly kind: GhErrorKind,
    message: string,
  ) {
    super(message);
  }
}

const READ_PATH = /^(?:repos\/[\w.-]+\/[\w.-]+(?:\/[\w.-]+)*|search\/issues)(?:\?[\w.:@%+=&-]*)?$/;
const DOT_SEGMENT = /(?:^|\/)(?:\.|%2e){1,2}(?:\/|\?|$)/i;

function isReadOnly(args: readonly string[]): boolean {
  const [first, second, third, path, ...rest] = args;
  if (first === "auth") return second === "status" && args.length === 2;
  return (
    first === "api" &&
    second === "--method" &&
    third === "GET" &&
    path !== undefined &&
    rest.length === 0 &&
    READ_PATH.test(path) &&
    !DOT_SEGMENT.test(path)
  );
}

const GH_TIMEOUT_MS = 60_000;

export const ghRunner: Runner = async (args) => {
  if (!isReadOnly(args)) {
    throw new GhError("other", `refused to run a gh command that is not a read: gh ${args.join(" ")}`);
  }
  return new Promise((resolve, reject) => {
    const options = { maxBuffer: 64 * 1024 * 1024, timeout: GH_TIMEOUT_MS };
    execFile("gh", [...args], options, (error, stdout, stderr) => {
      const code = error === null ? 0 : error.code;
      if (typeof code === "number") resolve({ code, stdout, stderr });
      else if (code === "ENOENT") reject(new GhError("missing", "gh is not installed or not on PATH"));
      else reject(new GhError("other", error?.message ?? "gh did not finish"));
    });
  });
};

const AUTH_FAILURE = /not logged in|HTTP 401/i;

async function get<T>(run: Runner, path: string, schema: z.ZodType<T>): Promise<T> {
  const { code, stdout, stderr } = await run(["api", "--method", "GET", path]);
  if (code !== 0) {
    const kind = code === 4 || AUTH_FAILURE.test(stderr) ? "auth" : "other";
    throw new GhError(kind, stderr.trim().split("\n")[0] || `gh exited with code ${code}`);
  }
  try {
    return schema.parse(JSON.parse(stdout));
  } catch {
    throw new GhError("other", `gh returned an unexpected response for ${path}`);
  }
}

const PAGE_SIZE = 100;
const SEARCH_RESULT_CAP = 1000;
const REVIEW_REQUESTED = "review-requested:@me";
const DIRECT_ASKS = "is:open user-review-requested:@me";
const SEARCHES: Record<SearchScope, readonly string[]> = {
  all: ["author:@me", "assignee:@me", REVIEW_REQUESTED, "reviewed-by:@me"],
  open: ["is:open author:@me", "is:open assignee:@me", `is:open ${REVIEW_REQUESTED}`],
};

const searchSchema = z.object({
  incomplete_results: z.boolean(),
  items: z.array(
    z.object({
      number: z.number().int(),
      created_at: z.string(),
      repository_url: z.string().regex(/\/repos\/[^/]+\/[^/]+$/),
    }),
  ),
});

type SearchItem = z.infer<typeof searchSchema>["items"][number];

interface Found {
  readonly items: readonly SearchItem[];
  readonly incomplete: boolean;
}

async function search(run: Runner, terms: string, limit: number): Promise<Found> {
  const query = encodeURIComponent(`is:pr ${terms}`);
  const wanted = Math.min(limit, SEARCH_RESULT_CAP);
  const items: SearchItem[] = [];
  let incomplete = false;
  for (let page = 1; items.length < wanted; page++) {
    const path = `search/issues?q=${query}&sort=created&order=desc&per_page=${PAGE_SIZE}&page=${page}`;
    const answer = await get(run, path, searchSchema);
    items.push(...answer.items);
    incomplete ||= answer.incomplete_results;
    if (answer.items.length < PAGE_SIZE) break;
  }
  return { items, incomplete };
}

function toRef({ repository_url, number }: SearchItem): PrRef {
  const [owner = "", repo = ""] = repository_url.split("/").slice(-2);
  return { owner, repo, number };
}

export async function listMyPrs(
  run: Runner,
  limit: number,
  scope: SearchScope,
): Promise<{ refs: PrRef[]; requested: PrRef[]; incomplete: boolean }> {
  const searches: Found[] = [];
  const requested: PrRef[] = [];
  for (const terms of SEARCHES[scope]) {
    const found = await search(run, terms, limit);
    searches.push(found);
    if (terms.endsWith(REVIEW_REQUESTED)) requested.push(...found.items.map(toRef));
  }
  const unique = new Map(
    searches.flatMap(({ items }) => items).map((item) => [`${item.repository_url}#${item.number}`, item]),
  );
  const refs = [...unique.values()]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit)
    .map(toRef);
  return { refs, requested, incomplete: searches.some((each) => each.incomplete) };
}

export async function listDirectAsks(run: Runner, limit: number): Promise<PrRef[] | null> {
  try {
    const { items, incomplete } = await search(run, DIRECT_ASKS, limit);
    return incomplete ? null : items.map(toRef);
  } catch (error) {
    if (!(error instanceof GhError) || error.kind !== "other") throw error;
    return null;
  }
}

const pullSchema = z.object({
  state: z.enum(["open", "closed"]),
  created_at: z.string(),
  merged_at: z.string().nullable(),
  changed_files: z.number().int(),
  title: z.string(),
  body: z.string().nullish(),
  user: z.object({ login: z.string(), type: z.string().optional() }).nullish(),
  mergeable: z.boolean().nullish(),
  head: z.object({
    ref: z.string(),
    sha: z.string(),
    repo: z.object({ owner: z.object({ login: z.string() }) }).nullable(),
  }),
  base: z.object({ ref: z.string(), repo: z.object({ full_name: z.string().optional() }).optional() }),
});

const filesSchema = z.array(
  z.object({
    filename: z.string(),
    previous_filename: z.string().optional(),
    status: z.enum(["added", "removed", "modified", "renamed", "copied", "changed", "unchanged"]),
    additions: z.number().int(),
    deletions: z.number().int(),
    patch: z.string().optional(),
  }),
);

type ApiFile = z.infer<typeof filesSchema>[number];

const FILE_STATUS: Record<ApiFile["status"], FileStatus> = {
  added: "added",
  removed: "removed",
  modified: "modified",
  renamed: "renamed",
  copied: "added",
  changed: "modified",
  unchanged: "modified",
};

const commentsSchema = z.array(
  z.object({
    path: z.string(),
    line: z.number().int().nullish(),
    original_line: z.number().int().nullish(),
    side: z.enum(["LEFT", "RIGHT"]).nullish(),
    subject_type: z.enum(["line", "file"]).nullish(),
    user: z.object({ login: z.string() }).nullable(),
    body: z.string(),
    created_at: z.string(),
  }),
);

type ApiComment = z.infer<typeof commentsSchema>[number];

const DELETED_ACCOUNT = "ghost";

function placeOf(comment: ApiComment): Omit<ReviewThread, "comments"> {
  const { path } = comment;
  if (comment.subject_type === "file") return { path, line: null, side: "file", outdated: false };
  const side: HitSide = comment.side === "LEFT" ? "old" : "new";
  const current = comment.line ?? null;
  if (current !== null) return { path, line: current, side, outdated: false };
  return { path, line: comment.original_line ?? null, side, outdated: true };
}

function toThreads(comments: readonly ApiComment[]): ReviewThread[] {
  const threads = new Map<string, ReviewThread & { comments: ThreadComment[] }>();
  for (const comment of [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const place = placeOf(comment);
    const key = JSON.stringify(place);
    const thread = threads.get(key) ?? { ...place, comments: [] };
    thread.comments.push({
      author: comment.user?.login ?? DELETED_ACCOUNT,
      body: comment.body,
      createdAt: comment.created_at,
    });
    threads.set(key, thread);
  }
  return [...threads.values()];
}

function toChangedFile(file: ApiFile): ChangedFile {
  const status = FILE_STATUS[file.status];
  return {
    path: file.filename,
    previousPath: status === "renamed" ? (file.previous_filename ?? null) : null,
    status,
    patch: file.patch ?? null,
    additions: file.additions,
    deletions: file.deletions,
  };
}

function isTruncated(file: ApiFile): boolean {
  const shown = parseSections(file.patch ?? "").reduce(
    (total, section) => total + section.added.length + section.removed.length,
    0,
  );
  return shown < file.additions + file.deletions;
}

function pullPath({ owner, repo, number }: PrRef): string {
  return `repos/${owner}/${repo}/pulls/${number}`;
}

async function getAllPages<T>(run: Runner, path: string, schema: z.ZodType<T[]>): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const batch = await get(run, `${path}?per_page=${PAGE_SIZE}&page=${page}`, schema);
    items.push(...batch);
    if (batch.length < PAGE_SIZE) return items;
  }
}

export interface PrStanding {
  readonly repository: string | null;
  readonly headSha: string;
  readonly baseBranch: string;
  readonly state: PrState;
}

function standingOf({ base, head, state, merged_at }: z.infer<typeof pullSchema>): PrStanding {
  return {
    repository: base.repo?.full_name ?? null,
    headSha: head.sha,
    baseBranch: base.ref,
    state: merged_at === null ? state : "merged",
  };
}

export async function loadStanding(run: Runner, ref: PrRef): Promise<PrStanding> {
  return standingOf(await get(run, pullPath(ref), pullSchema));
}

const COMMIT_SHA = /^[0-9a-f]{7,64}$/;
const NO_SUCH_COMMIT = /HTTP (?:404|422)/;

const COMPARE_FILE_CAP = 300;

const baseShaSchema = z.object({ base: z.object({ sha: z.string() }) });
const compareSchema = z.object({ files: filesSchema });

function textOfHunk(file: ChangedFile, part: HunkKey): string | undefined {
  const index = parseFile(file).findIndex(
    (hunk) =>
      hunk.path === part.path &&
      hunk.contentHash === part.contentHash &&
      hunk.occurrence === part.occurrence,
  );
  return hunkTexts(file)[index];
}

async function comparedFiles(
  run: Runner,
  { owner, repo }: PrRef,
  base: string,
  commit: string,
  wanted: string,
): Promise<ApiFile[]> {
  const { files } = await get(run, `repos/${owner}/${repo}/compare/${base}...${commit}`, compareSchema);
  if (files.length >= COMPARE_FILE_CAP && !files.some((file) => file.filename === wanted)) {
    throw new GhError("other", `the comparison is cut at ${COMPARE_FILE_CAP} files`);
  }
  return files;
}

export async function loadHunkAt(
  run: Runner,
  ref: PrRef,
  commit: string,
  part: HunkKey,
): Promise<string | null> {
  if (!COMMIT_SHA.test(commit)) return null;
  try {
    const { base } = await get(run, pullPath(ref), baseShaSchema);
    const files = await comparedFiles(run, ref, base.sha, commit, part.path);
    return files.map((file) => textOfHunk(toChangedFile(file), part)).find((text) => text !== undefined) ?? null;
  } catch (error) {
    if (error instanceof GhError && error.kind === "other" && NO_SUCH_COMMIT.test(error.message)) {
      return null;
    }
    throw error;
  }
}

const casePullSchema = z.object({
  base: z.object({ sha: z.string(), repo: z.object({ private: z.boolean() }) }),
  head: z.object({ sha: z.string() }),
});

export async function loadHunkAtLine(
  run: Runner,
  ref: PrRef,
  commit: string,
  at: { readonly path: string; readonly line: number; readonly side: "old" | "new" },
): Promise<{ text: string; headSha: string } | null> {
  if (!COMMIT_SHA.test(commit)) return null;
  try {
    const { base, head } = await get(run, pullPath(ref), casePullSchema);
    if (base.repo.private) return null;
    const files = await comparedFiles(run, ref, base.sha, commit, at.path);
    const found = files.find((file) => file.filename === at.path);
    if (!found) return null;
    const file = toChangedFile(found);
    const index = parseSections(file.patch ?? "").findIndex((section) => {
      const { start, count } = at.side === "old" ? section.oldRange : section.newRange;
      return at.line >= start && at.line < start + count;
    });
    const text = hunkTexts(file)[index];
    return text === undefined ? null : { text, headSha: head.sha };
  } catch (error) {
    if (error instanceof GhError && error.kind === "other" && NO_SUCH_COMMIT.test(error.message)) {
      return null;
    }
    throw error;
  }
}

export async function loadThreads(run: Runner, ref: PrRef): Promise<ReviewThread[]> {
  return toThreads(await getAllPages(run, `${pullPath(ref)}/comments`, commentsSchema));
}

export interface LoadedPr {
  readonly pr: PrInfo;
  readonly partial: boolean;
  readonly repository: string | null;
  readonly conflict: boolean;
  readonly byPerson: boolean;
}

export async function loadPr(run: Runner, ref: PrRef): Promise<LoadedPr> {
  const base = pullPath(ref);
  const pull = await get(run, base, pullSchema);
  const files = await getAllPages(run, `${base}/files`, filesSchema);

  const { repository, headSha, baseBranch, state } = standingOf(pull);
  return {
    pr: {
      ref,
      title: pull.title,
      author: pull.user?.login ?? null,
      body: pull.body ?? null,
      headOwner: pull.head.repo?.owner.login ?? null,
      headBranch: pull.head.ref,
      baseBranch,
      headSha,
      state,
      createdAt: pull.created_at,
      mergedAt: pull.merged_at,
      files: files.map(toChangedFile),
    },
    partial:
      pull.changed_files > files.length ||
      pull.changed_files > PAGE_SIZE ||
      files.some(isTruncated),
    repository,
    conflict: pull.mergeable === false,
    byPerson: pull.user?.type === "User",
  };
}
