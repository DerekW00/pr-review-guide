import { describe, expect, it } from "vitest";
import { CONTEXT_LIMITS, readReply, type ReplyRead } from "./context.js";

const item = { text: "Retries were added", links: [{ label: "ticket", url: "https://example.com/T-1" }] };
const section = { title: "Why", source: "tracker", items: [item] };
const reply = (extra: object = {}) => JSON.stringify({ version: 1, sections: [section], ...extra });

function accepted(read: ReplyRead): Extract<ReplyRead, { ok: true }> {
  if (!read.ok) throw new Error(read.detail);
  return read;
}

const linksFor = (urls: readonly string[]) =>
  accepted(
    readReply(reply({ sections: [{ ...section, items: [{ text: "t", links: urls.map((url) => ({ label: "l", url })) }] }] })),
  );

const many = <T>(count: number, value: T) => Array.from({ length: count }, () => value);

describe("readReply", () => {
  it("reads sections and notes, with the normalized address and its host", () => {
    const read = readReply(
      reply({
        sections: [
          {
            ...section,
            asOf: "today",
            items: [{ text: "t", links: [{ label: "l", url: "HTTPS://Example.COM:443/a b" }] }, { text: "u" }],
          },
        ],
        notes: ["index is 3 commits behind main"],
      }),
    );

    expect(read).toEqual({
      ok: true,
      sections: [
        {
          title: "Why",
          source: "tracker",
          asOf: "today",
          items: [
            { text: "t", links: [{ label: "l", url: "https://example.com/a%20b", host: "example.com" }] },
            { text: "u", links: [] },
          ],
        },
      ],
      notes: ["index is 3 commits behind main"],
    });
  });

  it.each([
    ["not JSON secret-word", "reply: not JSON"],
    ['"secret-word"', "reply: missing or wrong type"],
    [reply({ version: 2 }), "version: wrong value"],
    [reply({ "secret-word": 1 }), "reply: unknown key"],
    [reply({ sections: [{ ...section, items: [{ text: "t", "secret-word": 1 }] }] }), "sections.0.items.0: unknown key"],
    [reply({ sections: [{ ...section, title: 5 }] }), "sections.0.title: missing or wrong type"],
    [JSON.stringify({ version: 1 }), "sections: missing or wrong type"],
  ])("refuses %j and names the field, not the text", (stdout, detail) => {
    expect(readReply(stdout)).toEqual({ ok: false, detail });
  });

  it("clips text over a limit with a mark and says so once", () => {
    const long = "x".repeat(CONTEXT_LIMITS.text + 1);
    const read = accepted(
      readReply(
        reply({
          sections: [
            {
              title: long,
              source: long,
              asOf: long,
              items: [{ text: long, links: [{ label: long, url: "https://example.com/" }] }],
            },
          ],
          notes: [long],
        }),
      ),
    );
    const [first] = read.sections;

    expect([
      first?.title.length,
      first?.source.length,
      first?.asOf?.length,
      first?.items[0]?.text.length,
      first?.items[0]?.links[0]?.label.length,
      read.notes[0]?.length,
    ]).toEqual([
      CONTEXT_LIMITS.title,
      CONTEXT_LIMITS.source,
      CONTEXT_LIMITS.asOf,
      CONTEXT_LIMITS.text,
      CONTEXT_LIMITS.label,
      CONTEXT_LIMITS.note,
    ]);
    expect(first?.items[0]?.text.endsWith("x…")).toBe(true);
    expect(read.notes.slice(1)).toEqual(["prg clipped text that was over its length limit."]);
  });

  it("does not cut a character in two", () => {
    const read = accepted(readReply(reply({ sections: [{ ...section, title: `${"a".repeat(78)}😀😀` }] })));

    expect(read.sections[0]?.title).toBe(`${"a".repeat(78)}…`);
  });

  it("drops extra sections, items, links and notes with one note for each kind", () => {
    const links = many(CONTEXT_LIMITS.links + 1, { label: "l", url: "https://example.com/" });
    const full = { ...section, items: many(CONTEXT_LIMITS.items + 1, { text: "t", links }) };
    const read = accepted(
      readReply(
        reply({ sections: many(CONTEXT_LIMITS.sections + 1, full), notes: many(CONTEXT_LIMITS.notes + 1, "n") }),
      ),
    );

    expect(read.sections).toHaveLength(CONTEXT_LIMITS.sections);
    expect(read.sections[0]?.items).toHaveLength(CONTEXT_LIMITS.items);
    expect(read.sections[0]?.items[0]?.links).toHaveLength(CONTEXT_LIMITS.links);
    expect(read.notes).toEqual([
      ...many(CONTEXT_LIMITS.notes, "n"),
      "prg left out sections over the limit.",
      "prg left out items over the limit.",
      "prg left out links over the limit.",
      "prg left out notes over the limit.",
    ]);
  });

  it.each([
    "https://tracker.example@evil.test/login",
    "https://:secret@evil.test/",
    "javascript:alert(1)",
    "http://example.com/",
    "data:text/html,x",
    "/relative",
    "not a url",
    "https://example.com/a\nb",
    "https://exa\tmple.com/",
    "https://example.com/\u202Egpj.exe",
    `https://example.com/${"a".repeat(CONTEXT_LIMITS.url)}`,
  ])("drops the link %j", (url) => {
    const read = linksFor([url, url, "https://example.com/ok"]);

    expect(read.sections[0]?.items[0]?.links.map((link) => link.url)).toEqual(["https://example.com/ok"]);
    expect(read.notes).toEqual(["prg left out links: each must be an https address with no user name or password, at most 300 characters."]);
  });

  it.each([
    ["items", `{"version":1,"sections":[{"title":"t","source":"s","items":[${"0,".repeat(125_000)}0]}]}`],
    ["links", `{"version":1,"sections":[{"title":"t","source":"s","items":[{"text":"t","links":[${"0,".repeat(125_000)}0]}]}]}`],
  ])("refuses a great many wrong %s without throwing", (_name, stdout) => {
    expect(stdout.length).toBeLessThan(CONTEXT_LIMITS.stdout);
    expect(readReply(stdout)).toEqual({ ok: false, detail: "reply: wrong shape" });
  });

  it.each(["", "  "])("shows the host for a link whose label is %j", (label) => {
    const read = accepted(
      readReply(
        reply({ sections: [{ ...section, items: [{ text: "t", links: [{ label, url: "https://example.com/1" }] }] }] }),
      ),
    );

    expect(read.sections[0]?.items[0]?.links[0]?.label).toBe("example.com");
  });

  it("refuses a huge output quickly, without reading it", () => {
    const started = Date.now();
    const read = readReply(reply({ notes: ["x".repeat(5 * 1024 * 1024)] }));

    expect(Date.now() - started).toBeLessThan(500);
    expect(read).toEqual({ ok: false, detail: "reply: too large" });
  });
});
