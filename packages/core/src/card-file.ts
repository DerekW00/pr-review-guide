import { parseDocument } from "yaml";
import { z } from "zod";
import { CardTextError, parseCardMarkdown, refuseHtml, scanFences, type CardBlock } from "./card-markdown.js";
import { overrideReason } from "./record.js";

export interface CardPoint {
  id: string;
  text: string;
}

export interface CardSource {
  title: string;
  url: string;
}

export interface Card {
  id: string;
  title: string;
  glance: string;
  version: number;
  status: "draft" | "approved";
  wave: 1 | 2;
  license: "CC-BY-4.0";
  apply: string;
  points: readonly CardPoint[];
  sources: readonly CardSource[];
  problem: readonly CardBlock[];
  notWhen: readonly CardBlock[];
  check: readonly CardBlock[];
}

export const textLine = overrideReason.superRefine((value, context) => {
  try {
    refuseHtml(value);
  } catch (error) {
    if (!(error instanceof CardTextError)) throw error;
    context.addIssue({ code: "custom", message: error.message });
  }
});

const FrontMatter = z.strictObject({
  id: textLine,
  title: textLine,
  glance: textLine,
  version: z.number().int().positive(),
  status: z.enum(["draft", "approved"]),
  wave: z.literal([1, 2]),
  license: z.literal("CC-BY-4.0"),
  apply: textLine,
  points: z
    .array(z.strictObject({ id: textLine, text: textLine }))
    .min(2)
    .max(4)
    .refine((points) => new Set(points.map((point) => point.id)).size === points.length, {
      message: "two points have one id",
    }),
  sources: z
    .array(z.strictObject({ title: textLine, url: textLine.regex(/^https:\/\/\S+$/, "not an https link") }))
    .min(1),
});

function readYaml(source: string): unknown {
  const document = parseDocument(source, { prettyErrors: false });
  const problem = document.errors[0] ?? document.warnings[0];
  if (problem) throw new CardTextError(`front matter: ${problem.message}`);
  try {
    return document.toJS({ maxAliasCount: 0 });
  } catch (error) {
    throw new CardTextError(`front matter: ${error instanceof Error ? error.message : "cannot be read"}`);
  }
}

function frontMatter(source: string): z.infer<typeof FrontMatter> {
  const result = FrontMatter.safeParse(readYaml(source));
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new CardTextError(`${issue?.path.join(".") || "front matter"}: ${issue?.message}`);
}

const HEADINGS = ["## Problem and solution", "## Does not apply when", "## Check in this diff"] as const;
const HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const UNDERLINE = /^ {0,3}(?:=+|-{2,})[ \t]*$/;

interface Section {
  heading: string;
  lines: string[];
}

function sectionBlocks({ heading, lines }: Section): CardBlock[] {
  const name = heading.replace(/^[ #]+/, "") || "text before the first section";
  const text = lines.join("\n");
  try {
    refuseHtml(text);
    if (scanFences(text).lines.some((each, index) => each.fence === "none" && UNDERLINE.test(each.line) && lines[index - 1]?.trim())) {
      throw new CardTextError("an underlined heading is not allowed");
    }
    return parseCardMarkdown(text);
  } catch (error) {
    if (!(error instanceof CardTextError)) throw error;
    throw new CardTextError(`${name}: ${error.message}`);
  }
}

function sections(body: string): [CardBlock[], CardBlock[], CardBlock[]] {
  const before: Section = { heading: "", lines: [] };
  const found: Section[] = [];
  for (const { line: text, fence } of scanFences(body).lines) {
    if (fence === "none" && HEADING.test(text)) found.push({ heading: text.trim(), lines: [] });
    else (found.at(-1) ?? before).lines.push(text);
  }

  const preamble = sectionBlocks(before);
  const blocks = found.map(sectionBlocks);
  if (preamble.length > 0) throw new CardTextError(`text before ${HEADINGS[0]} is not allowed`);
  HEADINGS.forEach((heading, index) => {
    const actual = found[index]?.heading;
    if (actual === undefined) throw new CardTextError(`${heading} is missing`);
    if (actual !== heading) throw new CardTextError(`section ${index + 1} must be "${heading}", found "${actual}"`);
    if (blocks[index]?.length === 0) throw new CardTextError(`${heading} is empty`);
  });
  const extra = found[HEADINGS.length];
  if (extra) throw new CardTextError(`"${extra.heading}": only three sections are allowed`);
  const [problem = [], notWhen = [], check = []] = blocks;
  return [problem, notWhen, check];
}

export function parseCardFile(source: string): Card {
  const file = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const parts = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(file);
  if (!parts) throw new CardTextError("front matter between --- lines is missing");
  const fields = frontMatter(parts[1] ?? "");
  const [problem, notWhen, check] = sections(file.slice(parts[0].length));
  return { ...fields, problem, notWhen, check };
}
