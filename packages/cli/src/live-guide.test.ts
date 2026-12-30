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
  SKIM,
  startWorld,
  STORED,
  wireOf,
  writtenGuide,
  type LiveWorld,
} from "./live-desk.fixtures.js";
import { STARTED_BEFORE } from "./live-guide.js";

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
  it("is checked, stored with its origin and open on the page at once", async () => {
    world.api.answer(wrote(written));
    const got = await world.guide();
    expect(phases(got.frames)).toEqual(["sent", "writing", "checking", "done"]);
    expect(got.frames[0]).toEqual({ type: "sent", hunks: 21, chars: 26497, model: "claude-opus-5-6", effort: "medium", host: new URL(world.api.origin).host });
    expect(got.frames.at(-1)).toEqual({
      type: "done",
      cached: false,
      model: "claude-opus-5-6",
      usage: { input: 120, cacheRead: 30, cacheWrite: 40, output: 50 },
      today: { tokens: 240, limit: null },
    });
    expect(world.api.calls[0]?.body).toMatchObject({
      system: GUIDE_SYSTEM,
      max_tokens: 32_000,
      output_config: { effort: "medium", format: { type: "json_schema" } },
    });
    expect(got.body).not.toContain(written.question);
    expect(stored()).toMatchObject({
      unit: DEEP_UNIT,
      question: written.question,
      origin: {
        route: "api",
        model: "claude-opus-5-6",
        at: expect.stringMatching(/^2026-12-23T10:00:00/) as string,
        provider: "claude",
        access: "key",
      },
    });

    const view = await world.act({ action: "refresh" });
    expect(view.depth).toBe("Deep");
    expect(view.guide).toMatchObject({
      state: "open",
      summary: written.summary,
      concepts: [{ stopId: "g2" }, { stopId: "g1" }],
      origin: { route: "api", model: "claude-opus-5-6" },
    });
    expect(world.events()).toEqual([]);
  });

  it("is not asked for again at the same commits, but on demand", async () => {
    world.api.answer(wrote(written));
    await world.guide();
    const again = await world.guide();
    expect(again.frames).toEqual([
      { type: "done", cached: true, model: null, usage: null, today: { tokens: 240, limit: null } },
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
    expect(sent[2]?.content[0]?.text).toContain("- stops.0.title: longer than 50 characters");
    expect(stored()?.question).toBe(written.question);
  });

  it("that is only too long for today's limits is refused first and accepted on the second try", async () => {
    const long = bad((guide) => void (guide.stops[0]!.title = "a".repeat(80)));
    world.api.answer(wrote(long), wrote(long));
    const got = await world.guide();
    expect(phases(got.frames)).toEqual(["sent", "writing", "checking", "retrying", "done"]);
    expect(world.api.calls).toHaveLength(2);
    expect(stored()?.stops[0]?.title).toBe("a".repeat(80));
  });

  it.each<[string, Reply]>([
    ["is not JSON", stream(start("claude-second"), text(0, "Sorry"), end("end_turn"))],
    ["breaks another rule", wrote(bad((guide) => void (guide.summary = "LGTM")))],
    ["is declined", stream(start(), end("refusal"))],
    ["is refused by the API", refuse(400, "invalid_request_error")],
    ["breaks off", (response) => void response.destroy()],
  ])("that is only too long is kept when the second answer %s", async (_, second) => {
    const long = bad((guide) => void (guide.stops[0]!.title = "a".repeat(60)));
    world.api.answer(wrote(long), second);
    const got = await world.guide();
    expect(got.frames.at(-1)).toMatchObject({ type: "done", cached: false, model: "claude-opus-5-6" });
    expect(world.api.calls).toHaveLength(2);
    expect(stored()?.stops[0]?.title).toBe("a".repeat(60));
  });

  it("that is only too long is not kept after a push", async () => {
    const long = bad((guide) => void (guide.stops[0]!.title = "a".repeat(60)));
    world.api.answer(wrote(long), (response) => {
      changed(world, 13095, { headSha: "f".repeat(40) });
      stream(start(), end("refusal"))(response);
    });
    expect((await world.guide()).error?.code).toBe("moved");
    expect(stored()).toBeNull();
  });

  it("that is only too long is not kept after Stop during the second try", async () => {
    const long = bad((guide) => void (guide.stops[0]!.title = "a".repeat(60)));
    world.api.answer(wrote(long), open(start(), text(0, "{")));
    const response = await world.post("guide", { ref: DEEP, regenerate: false });
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(2));
    await world.stopGuide();
    expect((await response.text()).trimEnd().split("\n").at(-1)).toBe('{"type":"stopped"}');
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(stored()).toBeNull();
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

  it.each(["summary", "concepts"])("without the field %s fails the check, although an imported one may", async (field) => {
    const wire = JSON.stringify(JSON.parse(wireOf(written)), (key, value: unknown) => (key === field ? undefined : value));
    const reply = stream(start(), text(0, wire), end("end_turn"));
    world.api.answer(reply, reply);
    const { error } = await world.guide();
    expect(error?.code).toBe("check_failed");
    expect(error?.problems).toEqual([expect.stringMatching(`^${field}: `)]);
    expect(stored()).toBeNull();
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

  it("is stored when GitHub finds a conflict during the call", async () => {
    world.api.answer((response) => {
      changed(world, 13094, { mergeable: false });
      wrote(written)(response);
    });
    expect((await world.guide()).error).toBeNull();
    expect(stored()).not.toBeNull();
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
    let looked = false;
    world.beforeRead = async () => {
      if (world.api.calls.length < 2 || looked) return;
      looked = true;
      await world.stopGuide();
      await new Promise((resolve) => setTimeout(resolve, 50));
    };
    expect((await world.guide(true)).frames.at(-1)).toEqual({ type: "stopped" });
    expect(looked).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(stored()).toEqual(before);
    expect(readdirSync(join(world.configDir, "guides"))).toEqual([STORED]);
  });

  it("ends at the API with Stop and stores nothing", async () => {
    world.api.answer(open(start(), text(0, "{")));
    const response = await world.post("guide", { ref: DEEP, regenerate: false });
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(1));
    await world.stopGuide();
    await world.api.calls[0]?.closed;
    expect((await response.text()).trimEnd().split("\n").at(-1)).toBe('{"type":"stopped"}');
    world.api.answer(refuse(401, "authentication_error"));
    expect((await world.guide()).error?.code).toBe("key_refused");
    expect(existsSync(join(world.configDir, "guides"))).toBe(false);
  });

  it("drops a concept that breaks a rule, without a second call", async () => {
    world.api.answer(wrote(bad((guide) => void (guide.concepts![0]!.explains = "One asks and another approves."))));
    const got = await world.guide();
    expect(got.frames.at(-1)).toMatchObject({ type: "done", cached: false });
    expect(world.api.calls).toHaveLength(1);
    expect(stored()?.concepts?.map(({ name }) => name)).toEqual([written.concepts![1]!.name]);
  });
});

function held(guide: Guide): { readonly reply: Reply; finish(): void } {
  const json = wireOf(guide);
  let finish = () => undefined as void;
  return {
    reply: (response) => {
      open(start(), text(0, json))(response);
      finish = () => void response.end(end("end_turn"));
    },
    finish: () => finish(),
  };
}

async function leave(ref = DEEP): Promise<void> {
  const page = new AbortController();
  await world.post("guide", { ref, regenerate: false, automatic: true }, page.signal);
  page.abort();
  await new Promise((resolve) => setTimeout(resolve, 50));
}

describe("a guide and the pages that wait for it", () => {
  beforeEach(() => world.choose());

  it("is finished and stored when the page is left, and a reload joins the same call", async () => {
    const slow = held(written);
    world.api.answer(slow.reply);
    await leave();
    const joined = world.opened();
    await new Promise((resolve) => setTimeout(resolve, 50));
    slow.finish();
    const { frames } = await joined;
    expect(frames[0]).toMatchObject({ type: "sent", hunks: 21 });
    expect(frames.at(-1)).toMatchObject({ type: "done", cached: false });
    expect(world.api.calls).toHaveLength(1);
    expect(stored()?.question).toBe(written.question);
  });

  it("is one call for two pages of the unit, also through the other pull request of the stack", async () => {
    const slow = held(written);
    world.api.answer(slow.reply);
    const pages = [world.opened(DEEP), world.opened(DEEP_UNIT)];
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    slow.finish();
    for (const { frames } of await Promise.all(pages)) expect(frames.at(-1)).toMatchObject({ type: "done" });
    expect(world.api.calls).toHaveLength(1);
  });

  it("that failed is not paid for again by a page that opens, only on demand", async () => {
    world.api.answer(wrote(longTitle), wrote(longTitle));
    const failed = await world.opened();
    expect(failed.error).toMatchObject({ code: "check_failed", today: { tokens: 480 } });
    const again = await world.opened();
    expect(again.frames).toEqual([failed.frames.at(-1)]);
    expect(world.api.calls).toHaveLength(2);
    world.api.answer(wrote(written));
    expect((await world.guide()).frames.at(-1)).toMatchObject({ type: "done" });
    expect(world.api.calls).toHaveLength(3);
  });

  it("whose connection broke before the answer is not asked for again by a page", async () => {
    world.api.answer((response) => void response.destroy(), wrote(written));
    expect((await world.opened()).error?.code).toBe("network");
    expect((await world.opened()).error?.code).toBe("network");
    await world.restart();
    expect((await world.opened()).error?.error).toBe(STARTED_BEFORE);
    expect(world.api.calls).toHaveLength(1);
  });

  it("that failed after the page was left is told to the next page, with no call", async () => {
    const slow = held(bad((guide) => void (guide.summary = "LGTM")));
    world.api.answer(slow.reply, stream(start(), end("refusal")));
    await leave();
    slow.finish();
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(2));
    await vi.waitFor(async () => expect((await world.opened()).error?.code).toBe("model_refused"));
    expect(world.api.calls).toHaveLength(2);
  });

  it("starts again by itself after new commits, and after a failure that cost nothing", async () => {
    world.api.answer(refuse(401, "authentication_error"));
    expect((await world.opened()).error?.code).toBe("key_refused");
    world.api.answer(wrote(longTitle), wrote(longTitle));
    expect((await world.opened()).error?.code).toBe("check_failed");
    changed(world, 13095, { headSha: "f".repeat(40) });
    world.api.answer(refuse(401, "authentication_error"));
    expect((await world.opened()).error?.code).toBe("key_refused");
    expect(world.api.calls).toHaveLength(4);
  });

  it.each([
    ["was still being written", (answers: LiveWorld["api"]) => answers.answer(open(start(), text(0, "{"))), 1],
    ["had failed", (answers: LiveWorld["api"]) => answers.answer(wrote(longTitle), wrote(longTitle)), 2],
  ])("that %s when prg restarted is not asked for again by a page, only on demand", async (_name, prepare, calls) => {
    prepare(world.api);
    const before = world.opened().catch(() => null);
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(calls));
    if (calls === 2) await before;
    await world.restart();
    await before;
    for (let reload = 0; reload < 3; reload += 1) {
      expect((await world.opened()).error).toMatchObject({ code: "api_error", error: STARTED_BEFORE });
    }
    expect(world.api.calls).toHaveLength(calls);
    world.api.answer(wrote(written));
    expect((await world.guide()).frames.at(-1)).toMatchObject({ type: "done" });
    await world.restart();
    expect((await world.opened()).frames).toMatchObject([{ type: "done", cached: true }]);
    expect(world.api.calls).toHaveLength(calls + 1);
  });

  it.each([
    ["while prg runs", false],
    ["after a restart", true],
  ])("that was paid for is not asked for again by a page after a refused button press, %s", async (_name, restart) => {
    world.api.answer(wrote(longTitle), wrote(longTitle));
    expect((await world.opened()).error?.code).toBe("check_failed");
    world.api.answer(refuse(429, "rate_limit_error"));
    expect((await world.guide()).error?.code).toBe("rate_limited");
    const calls = world.api.calls.length;
    if (restart) await world.restart();
    world.api.answer(wrote(written));
    expect((await world.opened()).error?.error).toBe(STARTED_BEFORE);
    expect(world.api.calls).toHaveLength(calls);
  });

  it("starts by itself after a restart when the commits are new or the earlier call was refused", async () => {
    world.api.answer(refuse(401, "authentication_error"));
    expect((await world.opened()).error?.code).toBe("key_refused");
    await world.restart();
    world.api.answer(stream(start(), end("refusal")));
    expect((await world.opened()).error?.code).toBe("model_refused");
    await world.restart();
    changed(world, 13095, { headSha: "f".repeat(40) });
    world.api.answer(wrote(written));
    await world.opened();
    expect(world.api.calls.length).toBeGreaterThan(2);
  });

  it("that was stopped stays stopped for a page that opens, and Stop reaches every page", async () => {
    world.api.answer(open(start(), text(0, "{")));
    const pages = [world.opened(DEEP), world.opened(DEEP_UNIT)];
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    await world.stopGuide();
    for (const { frames } of await Promise.all(pages)) expect(frames.at(-1)).toEqual({ type: "stopped" });
    expect((await world.opened()).frames).toEqual([{ type: "stopped" }]);
    expect(world.api.calls).toHaveLength(1);
  });

  it("runs beside the guide of another unit, and Stop ends only its own", async () => {
    const slow = held(written);
    world.api.answer(slow.reply, open(start(), text(0, "{")));
    const first = world.opened();
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(1));
    const second = world.opened(SKIM);
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(2));
    await world.stopGuide(SKIM);
    expect((await second).frames.at(-1)).toEqual({ type: "stopped" });
    slow.finish();
    expect((await first).frames.at(-1)).toMatchObject({ type: "done" });
  });
});

describe("more units than guides at the same time", () => {
  const refOfUnit = (number: number) => `honojs/hono#${number}`;
  const writing = () => open(start(), text(0, "{"));

  beforeEach(async () => {
    const base = world.prs.find((pr) => pr.ref.number === 5527)!;
    world.prs = [1, 2, 3, 4, 5].map((number) => ({
      ...base,
      ref: { ...base.ref, number },
      headRef: `b${number}`,
      headSha: String(number).repeat(40),
    }));
    await world.choose();
  });

  it("the fourth waits, and starts once for two pages when one ends", async () => {
    world.api.answer(writing(), writing(), writing(), writing());
    const running = [1, 2, 3].map((number) => world.opened(refOfUnit(number)));
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(3));
    const waiting = [4, 4].map((number) => world.opened(refOfUnit(number)));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(world.api.calls).toHaveLength(3);
    await world.stopGuide(refOfUnit(2));
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(4));
    for (const number of [1, 3, 4]) await world.stopGuide(refOfUnit(number));
    const pages = await Promise.all([...running, ...waiting]);
    for (const { frames } of pages) expect(frames.at(-1)).toEqual({ type: "stopped" });
    expect(pages[3]?.frames[0]).toEqual({ type: "progress", phase: "waiting", chars: 0 });
    expect(world.api.calls).toHaveLength(4);
  });

  it("starts nothing for a page that left while it waited", async () => {
    world.api.answer(writing(), writing(), writing());
    const running = [1, 2, 3].map((number) => world.opened(refOfUnit(number)));
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(3));
    await leave(refOfUnit(4));
    await world.stopGuide(refOfUnit(1));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(world.api.calls).toHaveLength(3);
    for (const number of [2, 3]) await world.stopGuide(refOfUnit(number));
    await Promise.all(running);
  });
});

describe("one at a time for a unit", () => {
  it("holds for guides over the second try, and a question may run beside", async () => {
    world.api.answer(wrote(longTitle), open(start(), text(0, "{")));
    const first = world.guide();
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(2));
    const second = world.guide();
    world.api.answer(stream(start(), text(0, "It."), end("end_turn")));
    expect((await world.ask(partOf(await world.unit(), "jwt/adapter.ts"))).status).toBe(200);
    expect(world.api.calls).toHaveLength(3);
    await world.stopGuide();
    await world.api.calls[1]?.closed;
    for (const { frames } of await Promise.all([first, second])) expect(frames.at(-1)).toEqual({ type: "stopped" });
  });

  it("waits for a running guide job to finish settling before restart closes the server", async () => {
    world.api.answer(open(start(), text(0, "{")));
    const running = world.guide().catch(() => null);
    await vi.waitFor(() => expect(world.api.calls).toHaveLength(1));
    await world.restart();
    expect(readdirSync(world.configDir)).toContain("model-usage.jsonl");
    await running;
  });
});

describe("the model part of the view", () => {
  it("gives way to the settings file in use when no route is on", async () => {
    expect("settingsFile" in (await world.unit())).toBe(false);
    for (const route of ["agent", "off"]) {
      world.settings(route);
      expect((await world.unit()).settingsFile).toBe(join(world.configDir, "settings.json"));
    }
  });

  it("is there with the route api only", async () => {
    expect((await world.unit()).model).toEqual({
      writer: {
        choice: { provider: "claude", access: "key", model: null },
        name: "Claude",
        paidBy: "the key in ANTHROPIC_API_KEY",
        chosen: false,
      },
      model: "claude-opus-5-6",
      askEffort: "medium",
      guideEffort: "medium",
      hunks: 21,
      chars: 26497,
      maxContextChars: 240_000,
      today: { tokens: 0, limit: null },
      host: new URL(world.api.origin).host,
    });
    vi.stubEnv("ANTHROPIC_BASE_URL", undefined);
    expect((await world.unit()).model?.host).toBe("Anthropic");
    for (const route of ["agent", "off"]) {
      world.settings(route);
      expect("model" in (await world.unit())).toBe(false);
    }
    expect(readdirSync(world.configDir)).toEqual(["settings.json"]);
  });
});
