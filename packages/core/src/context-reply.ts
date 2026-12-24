import { z } from "zod";
import { headOf } from "./body-view.js";
import { CONTEXT_LIMITS, type ContextLink, type ContextSection, type ReplyRead } from "./context.js";

const Link = z.strictObject({ label: z.string(), url: z.string() });
const Item = z.strictObject({ text: z.string(), links: z.array(Link).optional() });
const Section = z.strictObject({
  title: z.string(),
  source: z.string(),
  asOf: z.string().optional(),
  items: z.array(Item),
});
const Reply = z.strictObject({
  version: z.literal(1),
  sections: z.array(Section),
  notes: z.array(z.string()).optional(),
});

const CLIPPED = "prg clipped text that was over its length limit.";

function extra(kind: "sections" | "items" | "links" | "notes"): string {
  return `prg left out ${kind} over the limit.`;
}

const KINDS: Partial<Record<z.core.$ZodIssue["code"], string>> = {
  invalid_type: "missing or wrong type",
  invalid_value: "wrong value",
  unrecognized_keys: "unknown key",
};

function failed(path: readonly PropertyKey[], kind: string): ReplyRead {
  const field = path.map(String).join(".") || "reply";
  return { ok: false, detail: headOf(`${field}: ${kind}`, CONTEXT_LIMITS.detail) };
}

function addressOf(url: string): URL | null {
  if (/[\p{Cc}\p{Bidi_Control}]/u.test(url) || !URL.canParse(url)) return null;
  const address = new URL(url);
  const plain =
    address.protocol === "https:" &&
    address.username === "" &&
    address.password === "" &&
    address.href.length <= CONTEXT_LIMITS.url;
  return plain ? address : null;
}

function sectionsOf(
  given: readonly z.infer<typeof Section>[],
  dropped: Set<string>,
): readonly ContextSection[] {
  const clip = (text: string, limit: number) => {
    if (text.length <= limit) return text;
    dropped.add(CLIPPED);
    return `${headOf(text, limit - 1)}\u2026`;
  };
  const first = <T>(all: readonly T[], limit: number, note: string) => {
    if (all.length > limit) dropped.add(note);
    return all.slice(0, limit);
  };
  const linksOf = (links: readonly z.infer<typeof Link>[]) => {
    const good = links.flatMap(({ label, url }) => {
      const address = addressOf(url);
      if (address === null) {
        dropped.add(
          `prg left out links: each must be an https address with no user name or password, at most ${CONTEXT_LIMITS.url} characters.`,
        );
      }
      return address === null ? [] : [{ label, address }];
    });
    return first(good, CONTEXT_LIMITS.links, extra("links")).map(
      ({ label, address }): ContextLink => ({
        label: clip(label.trim() === "" ? address.host : label, CONTEXT_LIMITS.label),
        url: address.href,
        host: address.host,
      }),
    );
  };
  return first(given, CONTEXT_LIMITS.sections, extra("sections")).map(({ title, source, asOf, items }) => ({
    title: clip(title, CONTEXT_LIMITS.title),
    source: clip(source, CONTEXT_LIMITS.source),
    ...(asOf === undefined ? {} : { asOf: clip(asOf, CONTEXT_LIMITS.asOf) }),
    items: first(items, CONTEXT_LIMITS.items, extra("items")).map(({ text, links = [] }) => ({
      text: clip(text, CONTEXT_LIMITS.text),
      links: linksOf(links),
    })),
  }));
}

function parsedReply(json: unknown) {
  try {
    return Reply.safeParse(json);
  } catch {
    return null;
  }
}

export function readReply(stdout: string): ReplyRead {
  if (stdout.length > CONTEXT_LIMITS.stdout) return failed([], "too large");
  let json: unknown;
  try {
    json = JSON.parse(stdout);
  } catch {
    return failed([], "not JSON");
  }
  const parsed = parsedReply(json);
  if (parsed === null) return failed([], "wrong shape");
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    return failed(issue?.path ?? [], (issue && KINDS[issue.code]) ?? "wrong shape");
  }
  const dropped = new Set<string>();
  const sections = sectionsOf(parsed.data.sections, dropped);
  const given = parsed.data.notes ?? [];
  if (given.length > CONTEXT_LIMITS.notes) dropped.add(extra("notes"));
  const notes = given.slice(0, CONTEXT_LIMITS.notes).map((note) => {
    if (note.length <= CONTEXT_LIMITS.note) return note;
    dropped.add(CLIPPED);
    return `${headOf(note, CONTEXT_LIMITS.note - 1)}\u2026`;
  });
  return { ok: true, sections, notes: [...notes, ...dropped] };
}
