import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { PrInfo } from "@prg/core";
import { isMissingFile } from "./errors.js";
import type { Runner } from "./gh.js";

export interface FixturePr extends PrInfo {
  readonly comments: readonly object[];
  readonly reportedFiles?: number;
  readonly isPrivate?: boolean;
  readonly fullName?: string;
  readonly authorType?: "User" | "Bot";
  readonly mergeable?: boolean | null;
  readonly asks?: "you" | "team";
}

const PULL_PATH = /^\/repos\/([^/]+)\/([^/]+)\/pulls\/(\d+)(\/files|\/comments)?$/;
const COMPARE_PATH = /^\/repos\/([^/]+)\/([^/]+)\/compare\/[^/]+\.\.\.([^/]+)$/;
const FIXTURE_BASE_SHA = "0".repeat(40);

function pageOf<T>(all: readonly T[], query: URLSearchParams): T[] {
  const size = Number(query.get("per_page") ?? 30);
  const start = (Number(query.get("page") ?? 1) - 1) * size;
  return all.slice(start, start + size);
}

function searchAnswer(prs: readonly FixturePr[], query: URLSearchParams) {
  const terms = query.get("q")?.split(" ") ?? [];
  const found = prs.filter(
    (pr) =>
      (pr.state === "open" || !terms.includes("is:open")) &&
      (pr.asks === "you" || !terms.includes("user-review-requested:@me")) &&
      (pr.asks !== undefined || !terms.includes("review-requested:@me")),
  );
  return {
    incomplete_results: false,
    items: pageOf(found, query).map(({ ref, createdAt }) => ({
      number: ref.number,
      created_at: createdAt,
      repository_url: `https://api.github.com/repos/${ref.owner}/${ref.repo}`,
    })),
  };
}

function pullAnswer(pr: FixturePr) {
  return {
    title: pr.title,
    body: pr.body,
    user: pr.author ? { login: pr.author, type: pr.authorType ?? "User" } : null,
    mergeable: pr.mergeable ?? null,
    state: pr.state === "open" ? "open" : "closed",
    created_at: pr.createdAt,
    merged_at: pr.mergedAt,
    changed_files: pr.reportedFiles ?? pr.files.length,
    head: {
      ref: pr.headBranch,
      sha: pr.headSha,
      repo: pr.headOwner === null ? null : { owner: { login: pr.headOwner } },
    },
    base: {
      ref: pr.baseBranch,
      sha: FIXTURE_BASE_SHA,
      repo: { private: pr.isPrivate ?? false, full_name: pr.fullName ?? `${pr.ref.owner}/${pr.ref.repo}` },
    },
  };
}

function fileAnswers(pr: FixturePr) {
  return pr.files.map((file) => ({
    filename: file.path,
    ...(file.previousPath === null ? {} : { previous_filename: file.previousPath }),
    status: file.status,
    ...(file.patch === null ? {} : { patch: file.patch }),
    additions: file.additions,
    deletions: file.deletions,
  }));
}

function compareAnswer(prs: readonly FixturePr[], [, owner, repo, head]: RegExpExecArray) {
  const pr = prs.find(
    ({ ref, headSha }) => ref.owner === owner && ref.repo === repo && headSha === head,
  );
  return pr === undefined ? undefined : { files: fileAnswers(pr) };
}

function answer(
  listed: readonly FixturePr[],
  unlisted: readonly FixturePr[],
  { pathname, searchParams }: URL,
): unknown {
  if (pathname === "/search/issues") return searchAnswer(listed, searchParams);
  const prs = [...listed, ...unlisted];
  const compared = COMPARE_PATH.exec(pathname);
  if (compared !== null) return compareAnswer(prs, compared);
  const [matched, owner, repo, number, tail] = PULL_PATH.exec(pathname) ?? [];
  const pr = prs.find(
    ({ ref }) => ref.owner === owner && ref.repo === repo && String(ref.number) === number,
  );
  if (matched === undefined || pr === undefined) return undefined;
  if (tail === "/files") return pageOf(fileAnswers(pr), searchParams);
  if (tail === "/comments") return pageOf(pr.comments, searchParams);
  return pullAnswer(pr);
}

export function servePrs(prs: readonly FixturePr[], unlisted: readonly FixturePr[] = []): Runner {
  return async (args) => {
    const body = answer(prs, unlisted, new URL(args[3] ?? "", "https://api.github.com/"));
    return body === undefined
      ? { code: 1, stdout: "", stderr: "gh: Not Found (HTTP 404)" }
      : { code: 0, stdout: JSON.stringify(body), stderr: "" };
  };
}

async function readComments(path: string): Promise<readonly object[]> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as object[];
  } catch (error) {
    if (isMissingFile(error)) return [];
    throw error;
  }
}

async function readPrs(dir: string, folder: string): Promise<FixturePr[]> {
  const names = (await readdir(join(dir, folder))).filter((name) => name.endsWith(".json")).sort();
  return Promise.all(
    names.map(async (name): Promise<FixturePr> => {
      const pr = JSON.parse(await readFile(join(dir, folder, name), "utf8")) as PrInfo;
      return { ...pr, author: pr.author ?? null, body: pr.body ?? null, comments: await readComments(join(dir, "threads", name)) };
    }),
  );
}

async function readCasePrs(dir: string): Promise<FixturePr[]> {
  try {
    return await readPrs(dir, "case-prs");
  } catch (error) {
    if (isMissingFile(error)) return [];
    throw error;
  }
}

export async function fixturesRunner(dir: string): Promise<Runner> {
  const prs = await readPrs(dir, "prs");
  const open = prs.map((pr): FixturePr => ({ ...pr, state: "open", mergedAt: null }));
  return servePrs(open, await readCasePrs(dir));
}
