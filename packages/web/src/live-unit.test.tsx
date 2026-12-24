import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  areaQuestionText,
  type AskFrame,
  type CardAction,
  type GuideFrame,
  type ModelView,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Api } from "./api.js";
import { App } from "./app.js";
import { areaQuestion, compareCard, withCards } from "./cards.fixtures.js";
import { DraftsProvider } from "./drafts.js";
import { guide } from "./guide.fixtures.js";
import { createLiveApi } from "./live-stream.js";
import { hunkId } from "./parts.js";
import { UnitScreen } from "./unit-screen.js";
import { stackView, unitView } from "./views.fixtures.js";

const ID = "octo/widgets#7";

const MODEL: ModelView = {
  model: "claude-opus-5-6",
  askEffort: "low",
  guideEffort: "medium",
  hunks: 3,
  chars: 1200,
  maxContextChars: 240_000,
  today: { tokens: 1000, limit: 1_000_000 },
};

const [sessionHunk, utilHunk] = stackView.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
if (!sessionHunk || !utilHunk) throw new Error("expected hunks in stackView");

function ndjson(frames: readonly (AskFrame | GuideFrame)[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(`${JSON.stringify(frame)}\n`));
      }
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } });
}

function makeRect(top: number, bottom: number): DOMRect {
  return {
    top,
    bottom,
    left: 0,
    right: 220,
    width: 220,
    height: Math.max(0, bottom - top),
    x: 0,
    y: top,
    toJSON() {
      return {};
    },
  };
}

function stubMedia(matchesFor: (query: string) => boolean) {
  const original = window.matchMedia;
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: matchesFor(query),
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() {
      return false;
    },
  });
  return () => {
    window.matchMedia = original;
  };
}

const cleanups: (() => void)[] = [];

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
  vi.restoreAllMocks();
});

const unfinished: typeof fetch = async () =>
  new Response(new ReadableStream<Uint8Array>(), { status: 200, headers: { "content-type": "application/x-ndjson" } });

async function openUnit(
  initial: UnitView,
  options: {
    readonly fetcher?: typeof fetch;
    readonly guideFetcher?: typeof fetch;
    readonly act?: (action: UnitAction, current: UnitView) => Promise<UnitView>;
    readonly cardAct?: (action: CardAction, current: UnitView) => Promise<UnitView>;
    readonly inApp?: boolean;
  } = {},
) {
  let current = initial;
  const unitActions: UnitAction[] = [];
  const cardActions: CardAction[] = [];
  const fetcher = options.fetcher ?? vi.fn<typeof fetch>(async () => new Response("unexpected", { status: 500 }));
  const guideFetcher = options.guideFetcher ?? unfinished;
  const live = createLiveApi("secret-token", (url, init) =>
    url === "/api/model/guide" ? guideFetcher(url, init) : fetcher(url, init),
  );
  const api: Api = {
    queue: () => Promise.reject(new Error("not used")),
    hide: () => Promise.reject(new Error("not used")),
    unit: async () => current,
    act: async (_id, action) => {
      unitActions.push(action);
      if (options.act) current = await options.act(action, current);
      return current;
    },
    cardAct: async (_id, action) => {
      cardActions.push(action);
      if (options.cardAct) current = await options.cardAct(action, current);
      return current;
    },
    recordPage: async () => "",
  };

  if (options.inApp) {
    window.history.replaceState(null, "", "/#unit=octo%2Fwidgets%237");
    render(<App api={api} live={live} />);
  } else {
    render(
      <DraftsProvider>
        <UnitScreen id={ID} api={api} live={live} />
      </DraftsProvider>,
    );
  }

  await screen.findByRole("button", { name: "Show the record page" });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Show the record page" }).getAttribute("aria-disabled")).toBeNull(),
  );
  return { unitActions, cardActions, fetcher, user: userEvent.setup() };
}

describe("live questions and guide absent without view.model", () => {
  it("renders nothing about live questions or guide generation and sends no /api/model request", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const { user } = await openUnit(stackView, { fetcher, inApp: true });

    expect(screen.queryByRole("button", { name: /Ask about this hunk/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Write a reading guide" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Write it again" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Reading guide" })).toBeNull();
    expect(screen.queryByText(/Goes to the Claude API/)).toBeNull();

    await user.keyboard("a");
    expect(screen.queryByRole("textbox", { name: "Your question" })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("AskBox on the unit page", () => {
  it("starts closed behind 'Ask about this hunk' under marks and area question, opens on key a, and preserves drafts across hunk moves", async () => {
    const view: UnitView = {
      ...withCards({ area: { ...areaQuestion, part: sessionHunk.part } }, stackView),
      model: MODEL,
    };
    const { user } = await openUnit(view);

    const companion = screen.getByRole("complementary", { name: "Current hunk companion" });
    const askBtn = within(companion).getByRole("button", { name: "Ask about this hunk" });
    const marks = within(companion).getByRole("group", { name: /^Marks for / });
    const areaHeading = within(companion).getByRole("heading", { name: areaQuestionText("auth") });
    expect(marks.compareDocumentPosition(areaHeading) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(areaHeading.compareDocumentPosition(askBtn) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(screen.queryByRole("textbox", { name: "Your question" })).toBeNull();

    await user.keyboard("a");
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your question" });
    expect(document.getElementById(hunkId(sessionHunk.part))?.closest(".hunk-wrap")?.contains(field)).toBe(true);
    expect(within(companion).getByText("Your questions are below the hunk.")).toBeDefined();
    expect(document.activeElement).toBe(field);
    await user.type(field, "Why 30 instead of 60?");
    expect(field.value).toBe("Why 30 instead of 60?");

    const rail = within(screen.getByRole("complementary", { name: "Unit outline" }));
    await user.click(rail.getAllByRole("button", { name: /L12/ })[1]!);
    expect(within(companion).getByRole("button", { name: "Ask about this hunk" })).toBeDefined();

    await user.click(rail.getAllByRole("button", { name: /L12/ })[0]!);
    expect(within(companion).getByText("Your questions are below the hunk.")).toBeDefined();
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your question" }).value).toBe(
      "Why 30 instead of 60?",
    );

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(document.activeElement).toBe(within(companion).getByRole("button", { name: "Ask about this hunk" }));
  });

  it("stands wide under its hunk, tells where it is in the companion, keeps threads across moves, and announces via the single page status line", async () => {
    const requests: unknown[] = [];
    let call = 0;
    const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
      requests.push(JSON.parse(String(init?.body)));
      call += 1;
      if (call === 1) {
        return ndjson([
          {
            type: "sent",
            thread: "aaaaaaaaaaaaaaaaaaaaaa",
            turn: 1,
            scope: "hunk",
            hunks: 1,
            listedOnly: 2,
            chars: 200,
            model: "claude-opus-5-6",
            effort: "low",
            host: "proxy.example.test",
          },
          { type: "text", text: "It halves the ttl." },
          {
            type: "done",
            end: "complete",
            model: "claude-opus-5-6",
            usage: { input: 200, cacheRead: 0, cacheWrite: 0, output: 20 },
            today: { tokens: 1220, limit: 1_000_000 },
          },
        ]);
      }
      return ndjson([
        {
          type: "sent",
          thread: "aaaaaaaaaaaaaaaaaaaaaa",
          turn: 2,
          scope: "hunk",
          hunks: 1,
          listedOnly: 2,
          chars: 200,
          model: "claude-opus-5-6",
          effort: "low",
        },
        { type: "text", text: "Yes, for all sessions." },
        {
          type: "done",
          end: "complete",
          model: "claude-opus-5-6",
          usage: { input: 220, cacheRead: 180, cacheWrite: 0, output: 15 },
          today: { tokens: 1635, limit: 1_000_000 },
        },
      ]);
    });

    const { user } = await openUnit({ ...stackView, model: MODEL }, { fetcher, inApp: true });
    expect(document.querySelectorAll('[role="status"][aria-live="polite"]')).toHaveLength(1);

    await user.keyboard("a");
    const companion = screen.getByRole("complementary", { name: "Current hunk companion" });
    await user.type(screen.getByRole("textbox", { name: "Your question" }), "What changed?{Enter}");

    const codePane = document.querySelector<HTMLElement>(".code-pane");
    expect(codePane).not.toBeNull();
    const wideAnswer = await screen.findByText("It halves the ttl.");
    expect(codePane?.contains(wideAnswer)).toBe(true);
    expect(companion.contains(wideAnswer)).toBe(false);
    expect(within(companion).getByText("Your questions are below the hunk.")).toBeDefined();
    expect(screen.getByText("Sent this hunk (1 of 3 hunks) to proxy.example.test")).toBeDefined();

    expect(document.querySelectorAll('[role="status"][aria-live="polite"]')).toHaveLength(1);
    await waitFor(() =>
      expect(document.querySelector('[role="status"][aria-live="polite"]')?.textContent).toBe("Answer complete."),
    );

    const rail = within(screen.getByRole("complementary", { name: "Unit outline" }));
    await user.click(rail.getAllByRole("button", { name: /L12/ })[1]!);
    expect(within(companion).getByRole("button", { name: "Ask about this hunk" })).toBeDefined();

    await user.click(rail.getAllByRole("button", { name: /L12/ })[0]!);
    expect(within(companion).getByText("Your questions are below the hunk.")).toBeDefined();
    expect(screen.getByText("It halves the ttl.")).toBeDefined();

    const wideField = screen.getByRole("textbox", { name: "Your question" });
    await user.type(wideField, "All sessions?{Enter}");
    await screen.findByText("Yes, for all sessions.");
    expect(requests[1]).toMatchObject({ thread: "aaaaaaaaaaaaaaaaaaaaaa", question: "All sessions?" });
  });

  it("renders AskBox in the page flow under the hunk below 900 px", async () => {
    cleanups.push(stubMedia((query) => query.includes("1179px") || query.includes("899px")));
    const { user } = await openUnit({ ...stackView, model: MODEL });

    const codePane = document.querySelector<HTMLElement>(".code-pane");
    expect(screen.queryByRole("complementary", { name: "Current hunk companion" })).toBeNull();
    const askBtn = screen.getByRole("button", { name: "Ask about this hunk" });
    expect(codePane?.contains(askBtn)).toBe(true);

    await user.click(askBtn);
    const field = screen.getByRole("textbox", { name: "Your question" });
    expect(codePane?.contains(field)).toBe(true);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ask about this hunk" }));
  });

  it("skips a pending area or card question on hint and re-asks", async () => {
    let call = 0;
    const fetcher = vi.fn<typeof fetch>(async () => {
      call += 1;
      if (call === 1) {
        return ndjson([
          {
            type: "sent",
            thread: "aaaaaaaaaaaaaaaaaaaaaa",
            turn: 1,
            scope: "hunk",
            hunks: 1,
            listedOnly: 2,
            chars: 200,
            model: "claude-opus-5-6",
            effort: "low",
          },
          { type: "hint" },
          { type: "text", text: "Try answering first." },
          {
            type: "done",
            end: "complete",
            model: "claude-opus-5-6",
            usage: { input: 200, cacheRead: 0, cacheWrite: 0, output: 10 },
            today: { tokens: 1210, limit: 1_000_000 },
          },
        ]);
      }
      return ndjson([
        {
          type: "sent",
          thread: "aaaaaaaaaaaaaaaaaaaaaa",
          turn: 2,
          scope: "hunk",
          hunks: 1,
          listedOnly: 2,
          chars: 200,
          model: "claude-opus-5-6",
          effort: "low",
        },
        { type: "text", text: "Direct answer after skip." },
        {
          type: "done",
          end: "complete",
          model: "claude-opus-5-6",
          usage: { input: 200, cacheRead: 0, cacheWrite: 0, output: 10 },
          today: { tokens: 1420, limit: 1_000_000 },
        },
      ]);
    });

    const view: UnitView = {
      ...withCards({ open: { ...compareCard, part: sessionHunk.part } }, stackView),
      model: MODEL,
    };
    const { cardActions, user } = await openUnit(view, {
      fetcher,
      cardAct: async (action, current) => {
        if (action.action === "skip_card" && current.cards?.open) {
          return {
            ...current,
            cards: { ...current.cards, open: { ...current.cards.open, state: "skipped" } },
          };
        }
        return current;
      },
    });

    const answer = screen.getByRole<HTMLTextAreaElement>("textbox", { name: compareCard.question });
    await user.type(answer, "half an answer");
    answer.blur();
    await user.keyboard("a");
    expect(screen.getByText(/open question for you/)).toBeDefined();
    await user.type(screen.getByRole("textbox", { name: "Your question" }), "What do they share?{Enter}");
    await screen.findByText("Try answering first.");
    const skipBtn = screen.getByRole<HTMLButtonElement>("button", { name: "Skip the tool's question and ask again" });
    await waitFor(() => expect(skipBtn.disabled).toBe(false));
    await user.click(skipBtn);
    expect(screen.getByText("Skip and discard your text?")).toBeDefined();
    expect(cardActions).toEqual([]);
    expect(answer.value).toBe("half an answer");
    await user.click(screen.getByRole("button", { name: "Skip and discard" }));
    await screen.findByText("Direct answer after skip.");
    expect(cardActions).toEqual([{ action: "skip_card", card: compareCard.card }]);

    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
  });
});

describe("GenerateGuide on the unit page", () => {
  it("stands in the place of the guide while none exists, sends refresh on done and moves under the guide", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      ndjson([
        { type: "sent", hunks: 3, chars: 1200, model: "claude-opus-5-6", effort: "medium" },
        {
          type: "done",
          cached: false,
          model: "claude-opus-5-6",
          usage: { input: 1000, cacheRead: 0, cacheWrite: 0, output: 300 },
          today: { tokens: 2300, limit: 1_000_000 },
        },
      ]),
    );
    let openGuide = () => {};
    const guideOpen = new Promise<void>((resolve) => {
      openGuide = resolve;
    });
    const { unitActions } = await openUnit(
      { ...stackView, model: MODEL },
      {
        guideFetcher: async (url, init) => {
          await guideOpen;
          return fetcher(url, init);
        },
        act: async (action, current) => (action.action === "refresh" ? { ...current, guide } : current),
      },
    );

    const writer = screen.getByRole("region", { name: "Reading guide" });
    const firstLayer = screen.getByRole("heading", { level: 2, name: "Rotate session keys" });
    expect(writer.compareDocumentPosition(firstLayer) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    openGuide();

    await waitFor(() => expect(unitActions).toContainEqual({ action: "refresh" }));
    const guideRegion = await screen.findByRole("region", { name: "Guide" });
    expect(within(guideRegion).getByRole("button", { name: "Write it again" })).toBeDefined();
    expect(document.querySelector(".reasons-block")?.querySelector(".live-guide")).toBeNull();
  });

  it("renders inside the guide section when a guide exists and sends regenerate: true", async () => {
    const requests: unknown[] = [];
    const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
      requests.push(JSON.parse(String(init?.body)));
      return ndjson([
        {
          type: "done",
          cached: false,
          model: "claude-opus-5-6",
          usage: { input: 1000, cacheRead: 0, cacheWrite: 0, output: 300 },
          today: { tokens: 2300, limit: 1_000_000 },
        },
      ]);
    });
    const { unitActions, user } = await openUnit({ ...stackView, guide, model: MODEL }, { guideFetcher: fetcher });
    expect(requests).toEqual([]);

    const guideRegion = screen.getByRole("region", { name: "Guide" });
    const btn = within(guideRegion).getByRole("button", { name: "Write it again" });
    expect(document.querySelector(".reasons-block")?.querySelector(".live-guide")).toBeNull();

    await user.click(btn);
    await waitFor(() => expect(unitActions).toContainEqual({ action: "refresh" }));
    expect(requests).toEqual([{ ref: ID, regenerate: true }]);
  });
});

describe("rail scrolling, stack rail headings, stack header and alignment", () => {
  it("names each PR above its files in the rail for a stack and not for a single PR", async () => {
    const { unmount } = render(
      <DraftsProvider>
        <UnitScreen
          id={ID}
          api={{
            queue: () => Promise.reject(new Error("not used")),
            hide: () => Promise.reject(new Error("not used")),
            unit: async () => stackView,
            act: async () => stackView,
            cardAct: async () => stackView,
            recordPage: async () => "",
          }}
        />
      </DraftsProvider>,
    );
    await screen.findByRole("button", { name: "Show the record page" });

    const rail = within(screen.getByRole("complementary", { name: "Unit outline" }));
    const pr1 = rail.getByText((_, el) => el?.className === "outline-pr" && el.textContent === "#7 Rotate session keys");
    const pr2 = rail.getByText((_, el) => el?.className === "outline-pr" && el.textContent === "#8 Use the new keys");
    const sessionFile = rail.getByText("session.ts");
    const useFile = rail.getByText("use.ts");
    expect(pr1.compareDocumentPosition(sessionFile) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(pr2.compareDocumentPosition(useFile) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);

    const codePane = document.querySelector<HTMLElement>(".code-pane");
    expect(within(codePane!).getAllByText("Rotate session keys")).toHaveLength(1);
    unmount();

    await openUnit(unitView);
    expect(document.querySelector(".outline-pr")).toBeNull();
  });

  it("scrolls the current rail row into view inside the rail list without calling scrollIntoView on the row", async () => {
    const { user } = await openUnit(stackView);
    const list = document.querySelector<HTMLElement>(".outline-tree");
    expect(list).not.toBeNull();
    const buttons = within(list!).getAllByRole("button");
    const secondBtn = buttons[1]!;
    const firstBtn = buttons[0]!;
    const scrollIntoViewSpy = vi.spyOn(secondBtn, "scrollIntoView");

    list!.scrollTop = 10;
    vi.spyOn(list!, "getBoundingClientRect").mockReturnValue(makeRect(100, 300));
    vi.spyOn(secondBtn, "getBoundingClientRect").mockReturnValue(makeRect(340, 372));
    vi.spyOn(firstBtn, "getBoundingClientRect").mockReturnValue(makeRect(40, 72));

    await user.keyboard("j");
    expect(list!.scrollTop).toBe(82);
    expect(scrollIntoViewSpy).not.toHaveBeenCalled();

    await user.keyboard("k");
    expect(list!.scrollTop).toBe(22);
  });

  it("keeps rail top and footer pinned with only outline-tree scrolling, and aligns wide text fields and Skip the question", () => {
    const unitCss = readFileSync(resolve(import.meta.dirname, "unit.css"), "utf8");
    const cardCss = readFileSync(resolve(import.meta.dirname, "card.css"), "utf8");
    const tokensCss = readFileSync(resolve(import.meta.dirname, "tokens.css"), "utf8");

    const railRule = /\.unit \.rail \{([^}]*)\}/.exec(unitCss)?.[1] ?? "";
    const metaRule = /\.unit \.rail-unit-meta \{([^}]*)\}/.exec(unitCss)?.[1] ?? "";
    const treeRule = /\.unit \.outline-tree \{([^}]*)\}/.exec(unitCss)?.[1] ?? "";
    const footerRule = /\.unit \.rail-footer \{([^}]*)\}/.exec(unitCss)?.[1] ?? "";
    expect(railRule).toContain("display: flex;");
    expect(railRule).toContain("flex-direction: column;");
    expect(metaRule).toContain("flex-shrink: 0;");
    expect(treeRule).toContain("overflow-y: auto;");
    expect(treeRule).toContain("overscroll-behavior: auto;");
    expect(footerRule).toContain("flex-shrink: 0;");

    const answerFormRule = /\.answer-form,\s*\.points-form \{([^}]*)\}/.exec(cardCss)?.[1] ?? "";
    const pointsFieldsetRule = /\.points-fieldset \{([^}]*)\}/.exec(cardCss)?.[1] ?? "";
    expect(answerFormRule).toContain("max-width: none;");
    expect(pointsFieldsetRule).toContain("max-width: none;");

    const skipRule = /\.skip-question-btn \{([^}]*)\}/.exec(tokensCss)?.[1] ?? "";
    expect(skipRule).toContain("padding-left: 0;");
    expect(skipRule).toContain("padding-right: 0;");
  });
});

describe("App-level live state, shared Today, and sent focus rules", () => {
  it("keeps typed questions and threads across a Queue visit, warns on beforeunload, and writes nothing to browser storage", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const encoder = new TextEncoder();
    let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
    const fetcher = vi.fn<typeof fetch>(async () => {
      const body = new ReadableStream<Uint8Array>({
        start(ctrl) {
          streamController = ctrl;
        },
      });
      return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } });
    });
    const live = createLiveApi("secret-token", fetcher);
    const viewWithModel: UnitView = { ...stackView, model: MODEL };
    const api: Api = {
      queue: async () => ({ dailyMinutes: 30, items: [], hidden: [], unread: 0, searchIncomplete: false, closedUnits: 0 }),
      hide: async () => {},
      unit: async () => viewWithModel,
      act: async () => viewWithModel,
      cardAct: async () => viewWithModel,
      recordPage: async () => "",
    };

    window.history.replaceState(null, "", "/#unit=octo%2Fwidgets%237");
    render(<App api={api} live={live} />);
    await screen.findByRole("button", { name: "Show the record page" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Show the record page" }).getAttribute("aria-disabled")).toBeNull(),
    );
    const user = userEvent.setup();

    await user.keyboard("a");
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your question" });
    await user.type(field, "Survives queue visit");

    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);

    window.location.hash = "";
    await screen.findByRole("heading", { name: "Queue" });

    window.location.hash = "#unit=octo%2Fwidgets%237";
    const restored = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Your question" });
    expect(restored.value).toBe("Survives queue visit");

    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(streamController).not.toBeNull();

    window.location.hash = "";
    await screen.findByRole("heading", { name: "Queue" });

    streamController!.enqueue(
      encoder.encode(
        `${JSON.stringify({
          type: "sent",
          thread: "aaaaaaaaaaaaaaaaaaaaaa",
          turn: 1,
          scope: "hunk",
          hunks: 1,
          listedOnly: 2,
          chars: 200,
          model: "claude-opus-5-6",
          effort: "low",
        })}\n`,
      ),
    );
    streamController!.enqueue(encoder.encode(`${JSON.stringify({ type: "text", text: "Finished while away." })}\n`));
    streamController!.enqueue(
      encoder.encode(
        `${JSON.stringify({
          type: "done",
          end: "complete",
          model: "claude-opus-5-6",
          usage: { input: 200, cacheRead: 0, cacheWrite: 0, output: 20 },
          today: { tokens: 2450, limit: 1_000_000 },
        })}\n`,
      ),
    );
    streamController!.close();

    window.location.hash = "#unit=octo%2Fwidgets%237";
    expect(await screen.findByText("Finished while away.")).toBeDefined();
    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
  });

  it("shares Today between AskBox and GenerateGuide on every done frame", async () => {
    let finishGuide = () => {};
    const written = new Promise<void>((resolve) => {
      finishGuide = resolve;
    });
    const fetcher = vi.fn<typeof fetch>(async () =>
      ndjson([
          {
            type: "sent",
            thread: "aaaaaaaaaaaaaaaaaaaaaa",
            turn: 1,
            scope: "hunk",
            hunks: 1,
            listedOnly: 2,
            chars: 200,
            model: "claude-opus-5-6",
            effort: "low",
          },
          { type: "text", text: "Ask done." },
          {
            type: "done",
            end: "complete",
            model: "claude-opus-5-6",
            usage: { input: 200, cacheRead: 0, cacheWrite: 0, output: 20 },
            today: { tokens: 4444, limit: 1_000_000 },
          },
      ]),
    );
    const guideFetcher = vi.fn<typeof fetch>(async () => {
      await written;
      return ndjson([
        { type: "sent", hunks: 3, chars: 1200, model: "claude-opus-5-6", effort: "medium" },
        {
          type: "done",
          cached: false,
          model: "claude-opus-5-6",
          usage: { input: 1000, cacheRead: 0, cacheWrite: 0, output: 300 },
          today: { tokens: 8888, limit: 1_000_000 },
        },
      ]);
    });

    const { user } = await openUnit({ ...stackView, model: MODEL }, { fetcher, guideFetcher, inApp: true });

    await user.keyboard("a");
    await user.type(screen.getByRole("textbox", { name: "Your question" }), "Check today{Enter}");
    await screen.findByText("Ask done.");

    const guideRegion = document.querySelector<HTMLElement>(".live-guide");
    expect(guideRegion?.textContent).toContain("Today: 4,444 of 1,000,000 tokens");

    finishGuide();
    await waitFor(() => {
      const askBox = document.querySelector<HTMLElement>(".live-ask");
      expect(askBox?.textContent).toContain("Today: 8,888 of 1,000,000 tokens");
      expect(guideRegion?.textContent).toContain("Today: 8,888 of 1,000,000 tokens");
    });
  });

  it("does not steal focus when sent arrives after the reader moved focus away from the question field", async () => {
    const encoder = new TextEncoder();
    let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
    const fetcher = vi.fn<typeof fetch>(async () => {
      const body = new ReadableStream<Uint8Array>({
        start(ctrl) {
          streamController = ctrl;
        },
      });
      return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } });
    });

    const { user } = await openUnit({ ...stackView, model: MODEL }, { fetcher, inApp: true });
    await user.keyboard("a");
    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.type(field, "Wait for sent{Enter}");

    const recordBtn = screen.getByRole("button", { name: "Show the record page" });
    recordBtn.focus();
    expect(document.activeElement).toBe(recordBtn);

    streamController!.enqueue(
      encoder.encode(
        `${JSON.stringify({
          type: "sent",
          thread: "aaaaaaaaaaaaaaaaaaaaaa",
          turn: 1,
          scope: "hunk",
          hunks: 1,
          listedOnly: 2,
          chars: 200,
          model: "claude-opus-5-6",
          effort: "low",
        })}\n`,
      ),
    );
    streamController!.enqueue(encoder.encode(`${JSON.stringify({ type: "text", text: "Streamed reply." })}\n`));
    streamController!.enqueue(
      encoder.encode(
        `${JSON.stringify({
          type: "done",
          end: "complete",
          model: "claude-opus-5-6",
          usage: { input: 200, cacheRead: 0, cacheWrite: 0, output: 20 },
          today: { tokens: 1220, limit: 1_000_000 },
        })}\n`,
      ),
    );
    streamController!.close();

    await screen.findByText("Streamed reply.");
    expect(document.activeElement).toBe(recordBtn);
  });
});
