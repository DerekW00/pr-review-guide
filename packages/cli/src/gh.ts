import { execFile } from "node:child_process";
import { parseSections, type ChangedFile, type FileStatus, type PrInfo, type PrRef, type PrState } from "@prg/core";
import { z } from "zod";

export type Runner = (
  args: readonly string[],
) => Promise<{ code: number; stdout: string; stderr: string }>;

export type GhErrorKind = "missing" | "auth" | "other";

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

export const ghRunner: Runner = async (args) => {
  if (!isReadOnly(args)) {
    throw new GhError("other", `refused to run a gh command that is not a read: gh ${args.join(" ")}`);
  }
  return new Promise((resolve, reject) => {
    execFile("gh", [...args], { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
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
const SEARCH_QUALIFIERS = ["author", "assignee", "review-requested", "reviewed-by"] as const;

const searchSchema = z.object({
  items: z.array(
    z.object({
      number: z.number().int(),
      created_at: z.string(),
      repository_url: z.string().regex(/\/repos\/[^/]+\/[^/]+$/),
    }),
  ),
});

type SearchItem = z.infer<typeof searchSchema>["items"][number];

async function search(run: Runner, qualifier: string, limit: number): Promise<SearchItem[]> {
  const query = encodeURIComponent(`is:pr ${qualifier}:@me`);
  const wanted = Math.min(limit, SEARCH_RESULT_CAP);
  const found: SearchItem[] = [];
  for (let page = 1; found.length < wanted; page++) {
    const path = `search/issues?q=${query}&sort=created&order=desc&per_page=${PAGE_SIZE}&page=${page}`;
    const { items } = await get(run, path, searchSchema);
    found.push(...items);
    if (items.length < PAGE_SIZE) break;
  }
  return found;
}

function toRef({ repository_url, number }: SearchItem): PrRef {
  const [owner = "", repo = ""] = repository_url.split("/").slice(-2);
  return { owner, repo, number };
}

export async function listMyPrs(run: Runner, limit: number): Promise<PrRef[]> {
  const found: SearchItem[] = [];
  for (const qualifier of SEARCH_QUALIFIERS) {
    found.push(...(await search(run, qualifier, limit)));
  }
  const unique = new Map(found.map((item) => [`${item.repository_url}#${item.number}`, item]));
  return [...unique.values()]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit)
    .map(toRef);
}

const pullSchema = z.object({
  state: z.enum(["open", "closed"]),
  created_at: z.string(),
  merged_at: z.string().nullable(),
  changed_files: z.number().int(),
  title: z.string(),
  head: z.object({
    ref: z.string(),
    sha: z.string(),
    repo: z.object({ owner: z.object({ login: z.string() }) }).nullable(),
  }),
  base: z.object({ ref: z.string() }),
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

export async function loadPr(run: Runner, ref: PrRef): Promise<{ pr: PrInfo; partial: boolean }> {
  const base = `repos/${ref.owner}/${ref.repo}/pulls/${ref.number}`;
  const pull = await get(run, base, pullSchema);

  const files: ApiFile[] = [];
  for (let page = 1; ; page++) {
    const batch = await get(run, `${base}/files?per_page=${PAGE_SIZE}&page=${page}`, filesSchema);
    files.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }

  const state: PrState = pull.merged_at === null ? pull.state : "merged";
  return {
    pr: {
      ref,
      title: pull.title,
      headOwner: pull.head.repo?.owner.login ?? null,
      headBranch: pull.head.ref,
      baseBranch: pull.base.ref,
      headSha: pull.head.sha,
      state,
      createdAt: pull.created_at,
      mergedAt: pull.merged_at,
      files: files.map(toChangedFile),
    },
    partial:
      pull.changed_files > files.length ||
      pull.changed_files > PAGE_SIZE ||
      files.some(isTruncated),
  };
}
