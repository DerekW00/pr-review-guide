import { z } from "zod";
import { textLine } from "./card-file.js";
import { githubPrUrl } from "./pr-links.js";
import type { PrRef } from "./types.js";

const relativePath = textLine.refine((path) => !path.startsWith("/") && !path.split("/").includes(".."), {
  message: "not a relative path",
});

export const PublicCase = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  card: textLine,
  repo: z.string().regex(/^(?!\.+\/)[\w.-]+\/(?!\.+$)[\w.-]+$/, "not owner/name"),
  pr: z.int().positive(),
  headSha: z.string().regex(/^[0-9a-f]{40}$/),
  path: relativePath,
  line: z.int().positive(),
  side: z.enum(["old", "new"]),
  decision: textLine,
  look: textLine,
  limits: textLine.nullable(),
  license: textLine,
});
export type PublicCase = z.infer<typeof PublicCase>;

const CaseFile = z.strictObject({
  license: z.literal("CC-BY-4.0"),
  covers: textLine,
  cases: z.array(PublicCase).superRefine((cases, context) => {
    const ids = cases.map(({ id }) => id);
    const repeated = ids.findIndex((id, index) => ids.indexOf(id) !== index);
    if (repeated < 0) return;
    context.addIssue({ code: "custom", path: [repeated, "id"], message: "two cases have one id" });
  }),
});

export function parseCases(json: unknown): PublicCase[] {
  return CaseFile.parse(json).cases;
}

export function caseRef({ repo, pr }: Pick<PublicCase, "repo" | "pr">): PrRef {
  const [owner = "", name = ""] = repo.split("/");
  return { owner, repo: name, number: pr };
}

export function caseUrl(publicCase: Pick<PublicCase, "repo" | "pr">): string {
  return githubPrUrl(caseRef(publicCase));
}
