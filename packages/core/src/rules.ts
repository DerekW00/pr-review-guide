import { z } from "zod";
import { parseSections } from "./diff.js";
import { globToRegExp } from "./glob.js";
import { isMaskable, maskLine } from "./mask.js";
import { isTestPath } from "./triage.js";
import { DEPTHS, MATCH_LABELS, type AreaHit, type ChangedFile, type Hunk } from "./types.js";

const pattern = z.string().transform((source, context) => {
  try {
    return new RegExp(source);
  } catch {
    context.addIssue({ code: "custom", message: "not a regular expression" });
    return z.NEVER;
  }
});

const glob = z.string().min(1).transform((source, context) => {
  try {
    return globToRegExp(source);
  } catch {
    context.addIssue({ code: "custom", message: "not a valid glob" });
    return z.NEVER;
  }
});

const Rule = z
  .strictObject({
    id: z.string().min(1),
    area: z.string().min(1),
    label: z.enum(MATCH_LABELS),
    reason: z.string().min(1),
    paths: z.array(glob).min(1).optional(),
    exts: z.array(z.string().min(1)).min(1).optional(),
    addedLine: pattern.optional(),
    removedLine: pattern.optional(),
    skipTests: z.boolean().optional(),
  })
  .refine((rule) => rule.paths ?? rule.exts ?? rule.addedLine ?? rule.removedLine, {
    message: "a rule needs paths, exts, addedLine or removedLine",
  });

export const RulePack = z.strictObject({
  areaDepths: z.record(z.string().min(1), z.enum(DEPTHS)).optional(),
  rules: z.array(Rule),
});
export type RulePack = z.infer<typeof RulePack>;
type Rule = RulePack["rules"][number];

export function parseRulePack(json: unknown): RulePack {
  return RulePack.parse(json);
}

function extension(path: string): string {
  return /\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? "";
}

function selects(rule: Rule, { path, previousPath }: ChangedFile): boolean {
  const paths = previousPath === null ? [path] : [path, previousPath];
  return (
    (rule.paths?.some((glob) => paths.some((each) => glob.test(each))) ?? true) &&
    (rule.exts?.includes(extension(path)) ?? true)
  );
}

function sectionKey({ oldRange, newRange }: Pick<Hunk, "oldRange" | "newRange">): string {
  return `${oldRange.start}:${newRange.start}`;
}

function lineHits(rule: Rule, file: ChangedFile, hunks: readonly Hunk[]): AreaHit[] {
  const ext = extension(file.path);
  const label = isMaskable(ext) ? rule.label : "Possible";
  const wanted = new Set(hunks.filter((hunk) => hunk.path === file.path).map(sectionKey));
  const sections = parseSections(file.patch ?? "").filter((section) =>
    wanted.has(sectionKey(section)),
  );

  return sections.flatMap((section) =>
    [
      { regex: rule.addedLine, lines: section.added, side: "new" as const },
      { regex: rule.removedLine, lines: section.removed, side: "old" as const },
    ].flatMap(({ regex, lines, side }) =>
      lines
        .filter(({ text }) => regex?.test(maskLine(text, ext)))
        .map(({ line }) => hit(rule, label, file.path, line, side)),
    ),
  );
}

function hit(
  rule: Rule,
  label: AreaHit["label"],
  path: string,
  line: number,
  side: AreaHit["side"],
): AreaHit {
  return { area: rule.area, label, path, line, side, ruleId: rule.id, reason: rule.reason };
}

function inTests({ path, previousPath }: ChangedFile): boolean {
  return isTestPath(path) && (previousPath === null || isTestPath(previousPath));
}

export function matchRules(
  files: ChangedFile[],
  hunks: Hunk[],
  pack: RulePack,
): AreaHit[] {
  return files.flatMap((file) =>
    pack.rules
      .filter((rule) => selects(rule, file))
      .flatMap((rule) => {
        const hits =
          rule.addedLine || rule.removedLine
            ? lineHits(rule, file, hunks)
            : [hit(rule, rule.label, file.path, 0, "file")];
        return rule.skipTests && inTests(file) ? hits.map((each) => ({ ...each, label: "Possible" as const })) : hits;
      }),
  );
}
