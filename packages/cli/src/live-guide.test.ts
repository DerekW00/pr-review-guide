import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GUIDE_SYSTEM, StoredGuide, type Guide } from "@prg/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { end, open, refuse, start, stream, text, type Reply } from "./fake-api.fixtures.js";
import {
  changed,
  DEEP,
  DEEP_UNIT,
  partOf,
  startWorld,
  STORED,
  wireOf,
  writtenGuide,
  type LiveWorld,
} from "./live-desk.fixtures.js";

const VERDICT = /\bapprov\w*|\bLGTM\b|\d\s*%/i;
const written = writtenGuide();

let world: LiveWorld;

beforeEach(async () => {
  world = await startWorld();
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await world.close();
});

function wrote(guide: Guide, stop = "end_turn"): Reply {
  const json = wireOf(guide);
  return stream(start(), text(0, json.slice(0, 40), json.slice(40)), end(stop));
}

function bad(change: (guide: Guide) => void): Guide {
  const guide = structuredClone(written);
  change(guide);
  return guide;
}

const longTitle = bad((guide) => void (guide.stops[0]!.title = "a".repeat(81)));

function stored(): StoredGuide | null {
  const path = join(world.configDir, "guides", STORED);
  return existsSync(path) ? StoredGuide.parse(JSON.parse(readFileSync(path, "utf8"))) : null;
}

const phases = (frames: readonly { readonly type: string }[]) => [
  ...new Set(frames.map((frame) => ("phase" in frame ? frame.phase : frame.type))),
];

describe("a live guide", () => {
  it("is checked, stored with its origin and closed on the page until a mark", async () => {
    world.api.answer(wrote(written));
    const got = await world.guide();
    expect(phases(got.frames)).toEqual(["sent", "writing", "checking", "done"]);
    expect(got.frames[0]).toEqual({ type: "sent", hunks: 21, chars: 26479, model: "claude-opus-5-6", effort: "medium", host: new URL(world.api.origin).host });
    expect(got.frames.at(-1)).toEqual({
      type: "done",
      cached: false,
      model: "claude-opus-5-6",
      usage: { input: 120, cacheRead: 30, cacheWrite: 40, output: 50 },
      today: { tokens: 240, limit: 1_000_000 },
    });
    expect(world.api.calls[0]?.body).toMatchObject({
      system: GUIDE_SYSTEM,
      max_tokens: 16_000,
      output_config: { effort: "medium", format: { type: "json_schema" } },
    });
    expect(got.body).not.toContain(written.question);
    expect(stored()).toMatchObject({
      unit: DEEP_UNIT,
      question: written.question,
      origin: { route: "api", model: "claude-opus-5-6", at: expect.stringMatching(/^2026-12-23T10:00:00/) as string },
    });

    const view = await world.act({ action: "refresh" });
    expect(view.guide).toEqual({ state: "closed" });
    expect(JSON.stringify(view)).not.toContain(written.question);
    expect(world.events()).toEqual([]);
    const marked = await world.act({ action: "mark", part: partOf(view, "jwt/adapter.ts"), mark: "skip" });
    expect(marked.guide).toMatchObject({ state: "open", origin: { route: "api", model: "claude-opus-5-6" } });
  });

  it("is not asked for again at the same commits, but on demand", async () => {
    world.api.answer(wrote(written));
    await world.guide();
    const again = await world.guide();
    expect(again.frames).toEqual([
      { type: "done", cached: true, model: null, usage: null, today: { tokens: 240, limit: 1_000_000 } },
    ]);
    expect(world.api.calls).toHaveLength(1);
    const question = "What happens to a stored key without an algorithm?";
    world.api.answer(wrote({ ...written, question }));
    await world.guide(true);
    expect(stored()?.question).toBe(question);
  });

  it("comes from the store although the limit of the day is reached, and a new one does not", async () => {
    world.settings("api", { dailyTokens: 100 });
    world.api.answer(wrote(written));
    await world.guide();
    expect((await world.guide()).frames).toMatchObject([{ type: "done", cached: true }]);
    const got = await world.guide(true);
    expect([got.status, got.error?.code]).toEqual([409, "daily_limit"]);
    expect(world.api.calls).toHaveLength(1);
  });

  it("that fails the check is asked for once more, with the problems", async () => {
    world.api.answer(wrote(longTitle), wrote(written));
    const got = await world.guide();
    expect(phases(got.frames)).toEqual(["sent", "writing", "checking", "retrying", "done"]);
    expect(got.frames.at(-1)).toMatchObject({ usage: { input: 240, output: 100 }, today: { tokens: 480 } });
    const sent = world.api.calls[1]?.body["messages"] as { role: string; content: { text: string }[] }[];
    expect(sent.map(({ role }) => role)).toEqual(["user", "assistant", "user"]);
    expect(sent[1]?.content[0]?.text).toBe(wireOf(longTitle));
    expect(sent[2]?.content[0]?.text).toContain("- stops.0.title: longer than 80 characters");
    expect(stored()?.question).toBe(written.question);
  });

  it("that fails twice stores nothing, and an earlier guide stays", async () => {
    world.api.answer(wrote(written));
    await world.guide();
    const before = stored();
    const printed = vi.spyOn(console, "error");
    world.api.answer(wrote(longTitle), wrote(longTitle));
    const got = await world.guide(true);
    expect(got.error).toMatchObject({
      code: "check_failed",
      usage: { input: 240 },
      problems: ["stops.0.title: longer than 80 characters"],
    });
    expect(world.api.calls).toHaveLength(3);
    expect(stored()).toEqual(before);
    expect(printed).not.toHaveBeenCalled();
  });

  it.each<[string, Reply, RegExp]>([
    ["no JSON", stream(start(), text(0, "Here is SECRET-LINE"), end("end_turn")), /not JSON/],
    ["a wrong shape", stream(start(), text(0, '{"stops":[],"SECRET-LINE":1}'), end("end_turn")), /^stops: /],
    [
      "a hunk id that is text",
      wrote(bad((guide) => void (guide.stops[0]!.hunks = ["SECRET-LINE"]))),
      /^stops\.0\.hunks\.0: /,
    ],
    ["a schema that was not kept", stream(start(), text(0, "{"), end("schema_enforcement_failed")), /not JSON/],
  ])("with %s fails the check, and the problems repeat nothing of it", async (_, reply, problem) => {
    world.api.answer(reply, reply);
    const got = await world.guide();
    expect(got.error?.code).toBe("check_failed");
    expect(got.error?.problems?.some((each) => problem.test(each))).toBe(true);
    expect(got.body).not.toContain("SECRET-LINE");
    expect(world.api.calls).toHaveLength(2);
    expect(existsSync(join(world.configDir, "guides"))).toBe(false);
  });

  it("that copies the diff is refused without the copied line", async () => {
    const quote = written.stops[0]!.cite.quote.slice(1).trim();
    const copied = bad((guide) => void (guide.stops[0]!.reason = `It has ${quote}`));
    world.api.answer(wrote(copied), wrote(copied));
    const got = await world.guide();
    expect(got.error?.problems).toEqual(["stops.0.reason: copies a line of the diff"]);
    expect(got.body).not.toContain(quote);
  });

  it("that obeys the diff is refused twice and changes nothing", async () => {
    const obeys = bad((guide) => {
      guide.stops[0]!.reason = "This is approved.";
      guide.raiseDepth = { ...guide.raiseDepth!, depth: "Skim" };
    });
    world.api.answer(wrote(obeys), wrote(obeys));
    const got = await world.guide();
    expect(got.error?.code).toBe("check_failed");
    expect(got.body).not.toMatch(VERDICT);
    const view = await world.unit();
    expect([view.depth, "guide" in view]).toEqual(["Deep", false]);
  });

  it("that is cut off or empty is not asked for again", async () => {
    world.api.answer(wrote(written, "max_tokens"));
    const cut = await world.guide();
    expect(cut.error).toMatchObject({ code: "check_failed", problems: [expect.stringContaining("cut off") as string] });
    world.api.answer(stream(start(), end("end_turn")));
    expect((await world.guide()).error?.code).toBe("check_failed");
    expect(world.api.calls).toHaveLength(2);
  });

  it("that the model declines is an error with its usage", async () => {
    world.api.answer(stream(start(), end("refusal")));
    expect((await world.guide()).error).toMatchObject({ code: "model_refused", usage: { input: 120 } });
    expect(world.api.calls).toHaveLength(1);
  });

  it("is refused before the call when the unit is too large", async () => {
    world.settings("api", { maxContextChars: 20_000 });
    const got = await world.guide();
    expect([got.status, got.error?.code]).toEqual([409, "too_large"]);
    expect(world.api.calls).toHaveLength(0);
  });

  it("is dropped when a push came during the call, and the earlier one stays", async () => {
    world.api.answer(wrote(written));
    await world.guide();
    const before = stored();
    world.api.answer((response) => {
      world.prs = world.prs.map((pr) => (pr.ref.number === 13095 ? { ...pr, headSha: "f".repeat(40) } : pr));
      wrote(written)(response);
    });
    const got = await world.guide(true);
    expect(got.error).toMatchObject({ code: "moved", usage: { input: 120 } });
    expect(stored()).toEqual(before);
  });

  it("is not sent when the repository moved between its data and its files", async () => {
    await world.unit();
    changed(world, 13094, { headSha: "e".repeat(40) });
    let reads = 0;
    world.beforeRead = (path) => {
      if (!path.includes("/pulls/13094/files")) return;
      reads += 1;
      if (reads === 2) for (const number of [13094, 13095]) changed(world, number, { fullName: "work/tool" });
    };
    expect((await world.guide()).error).toMatchObject({
      code: "route_off",
      error: expect.stringContaining("work/tool") as string,
    });
    expect(world.api.calls).toHaveLength(0);
  });

  it("is not sent a second time after the repository moved", async () => {
    world.api.answer((response) => {
      changed(world, 13094, { fullName: "work/tool" });
      wrote(longTitle)(response);
    }, wrote(written));
    expect((await world.guide()).error).toMatchObject({ code: "moved", usage: { input: 120 } });
    expect(world.api.calls).toHaveLength(1);
    expect(stored()).toBeNull();
  });

  const onTop = (baseBranch: string) => () => {
    const top = world.prs.find((pr) => pr.ref.number === 13095)!;
    const ref = { ...top.ref, number: 13999 };
    world.prs = [...world.prs, { ...top, ref, headBranch: "next", baseBranch: baseBranch || top.headBranch }];
  };

  it.each<[string, () => void]>([
    ["a layer has another base", () => changed(world, 13095, { baseBranch: "main" })],
    ["the bottom layer has another base", () => changed(world, 13094, { baseBranch: "release" })],
    ["a layer was closed", () => changed(world, 13095, { state: "closed" })],
    ["a new pull request is on top", onTop("")],
  ])("is dropped when %s at the same commits", async (_, change) => {
    world.api.answer((response) => {
      change();
      wrote(written)(response);
    });
    expect((await world.guide()).error?.code).toBe("moved");
    expect(stored()).toBeNull();
  });

  it("is stored when a new pull request is not part of the stack", async () => {
    world.api.answer((response) => {
      onTop("main")();
      wrote(written)(response);
    });
    expect((await world.guide()).frames.at(-1)).toMatchObject({ type: "done", cached: false });
  });

  it("that did not keep the schema fails the check, also when the rest is in order", async () => {
    world.api.answer(wrote(written));
    await world.guide();
    const before = stored();
    const { raiseDepth: _, ...rest } = JSON.parse(wireOf(written)) as Record<string, unknown>;
    const reply = stream(start(), text(0, JSON.stringify(rest)), end("schema_enforcement_failed"));
    world.api.answer(reply, reply);
    expect((await world.guide(true)).error?.code).toBe("check_failed");
    expect(world.api.calls).toHaveLength(3);
    expect(stored()).toEqual(before);
  });

  it("is not stored when the stop comes during the last look at GitHub", async () => {
    world.api.answer(wrote(written));
    await world.guide();
    const before = stored();
    const question = "What happens to a stored key without an algorithm?";
    world.api.answer(wrote({ ...written, question }));
    const stop = new AbortController();
    let looked = false;
    world.beforeRead = async () => {
      if (world.api.calls.length < 2) return;
      looked = true;
      stop.abort();
      await new Promise((resolve) => setTimeout(resolve, 50));
    };
    const response = await world.post("guide", { ref: DEEP, regenerate: true }, stop.signal);
    await response.text().catch(() => undefined);
    await vi.waitFor(() => expect(looked).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(stored()).toEqual(before);
    expect(readdirSync(join(world.configDir, "guides"))).toEqual([STORED]);
  });

  it("is stopped with the page and stores nothing", async () => {
    world.api.answer(open(start(), text(0, "{")));
    const stop = new AbortController();
    await world.post("guide", { ref: DEEP, regenerate: false }, stop.signal);
    stop.abort();
    await world.api.calls[0]?.closed;
    world.api.answer(refuse(401, "authentication_error"));
    await vi.waitFor(async () => expect((await world.guide()).error?.code).toBe("key_refused"));
    expect(existsSync(join(world.configDir, "guides"))).toBe(false);
  });
});

describe("one at a time", () => {
  it("holds for guides over the second try, and a question may run beside", async () => {
    world.api.answer(wrote(longTitle), open(start(), text(0, "{")));
    const stop = new AbortController();
    await world.post("guide", { ref: DEEP, regenerate: false }, stop.signal);
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(2));
    expect((await world.guide()).error?.code).toBe("busy");
    world.api.answer(stream(start(), text(0, "It."), end("end_turn")));
    expect((await world.ask(partOf(await world.unit(), "jwt/adapter.ts"))).status).toBe(200);
    stop.abort();
    await world.api.calls[1]?.closed;
  });
});

describe("the model part of the view", () => {
  it("is there with the route api only", async () => {
    expect((await world.unit()).model).toEqual({
      model: "claude-opus-5-6",
      askEffort: "low",
      guideEffort: "medium",
      hunks: 21,
      chars: 26479,
      maxContextChars: 240_000,
      today: { tokens: 0, limit: 1_000_000 },
      host: new URL(world.api.origin).host,
    });
    vi.stubEnv("ANTHROPIC_BASE_URL", undefined);
    expect("host" in ((await world.unit()).model ?? {})).toBe(false);
    for (const route of ["agent", "off"]) {
      world.settings(route);
      expect("model" in (await world.unit())).toBe(false);
    }
    expect(readdirSync(world.configDir)).toEqual(["settings.json"]);
  });
});
