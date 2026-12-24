import type { PrRef } from "./types.js";

export function githubPrUrl({ owner, repo, number }: PrRef): string {
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pull/${number}`;
}

export function githubFileUrl(ref: PrRef, _path: string): string {
  return `${githubPrUrl(ref)}/files`;
}

export function linearReviewUrl({ owner, repo, number }: PrRef): string {
  return `https://linear.review/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pull/${number}`;
}
