import { describe, expect, it } from "vitest";
import { githubFileUrl, githubPrUrl, linearReviewUrl } from "./pr-links.js";

const ref = { owner: "octo", repo: "widgets", number: 12 };

describe("pull request links", () => {
  it("points at GitHub, its changed files and the Linear review", () => {
    expect(githubPrUrl(ref)).toBe("https://github.com/octo/widgets/pull/12");
    expect(githubFileUrl(ref, "src/a.ts")).toBe("https://github.com/octo/widgets/pull/12/files");
    expect(linearReviewUrl(ref)).toBe("https://linear.review/octo/widgets/pull/12");
  });

  it.each([
    ["//evil.test", "widgets"],
    ["octo@evil.test", "widgets?x=1#y"],
    ["a b", "c/../../d"],
    ["\\\\evil.test", "%2f"],
    ["javascript:alert(1)", "wid\u202egets"],
  ])("keeps the host and encodes the odd names %j %j", (owner, repo) => {
    const odd = { owner, repo, number: 12 };
    for (const [url, host] of [
      [githubPrUrl(odd), "github.com"],
      [githubFileUrl(odd, "a"), "github.com"],
      [linearReviewUrl(odd), "linear.review"],
    ] as const) {
      const parsed = new URL(url);
      expect([parsed.protocol, parsed.host, parsed.username]).toEqual(["https:", host, ""]);
      expect(url).not.toMatch(/[?#@]/);
      expect(url.startsWith(`https://${host}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pull/12`)).toBe(true);
    }
  });
});
