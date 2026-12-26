import {
  isOpen,
  type AskFrame,
  type CardAction,
  type GuideFrame,
  type HunkView,
  type ModelView,
  type PartKey,
  type PartStatus,
  type ReadingTimeRequest,
  type ReadingView,
  type TimeRequest,
  type UnitAction,
  type UnitView,
} from "@prg/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act, type JSXElementConstructor, type ReactNode } from "react";
import { vi } from "vitest";
import type { Api } from "./api.js";
import { App } from "./app.js";
import { measureRegions, unhurriedClock } from "./layout.fixtures.js";
import { createLiveApi } from "./live-stream.js";
import { hunkId } from "./parts.js";
import { stackView, WRITER } from "./views.fixtures.js";
import type { WritersApi } from "./writers-api.js";

export const MODEL: ModelView = {
  writer: WRITER,
  model: "claude-opus-5-6",
  askEffort: "low",
  guideEffort: "medium",
  hunks: 3,
  chars: 1200,
  maxContextChars: 240_000,
  today: { tokens: 1000, limit: 1_000_000 },
};

export function fixtureHunk(path: string, view: UnitView = stackView): HunkView {
  const found = view.layers
    .flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks))
    .find((hunk) => hunk.part.path === path);
  if (!found) throw new Error(`no hunk of ${path}`);
  return found;
}

export function withStatus(view: UnitView, parts: readonly PartKey[], status: PartStatus): UnitView {
  const ids = new Set(parts.map(hunkId));
  const layers = view.layers.map((layer) => ({
    ...layer,
    stops: layer.stops.map((stop) => ({
      ...stop,
      hunks: stop.hunks.map((hunk) => (ids.has(hunkId(hunk.part)) ? { ...hunk, status } : hunk)),
    })),
  }));
  const hunks = layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
  return { ...view, layers, openHunks: hunks.filter((hunk) => isOpen(hunk.status)).length };
}

function afterAction(view: UnitView, action: UnitAction): UnitView {
  switch (action.action) {
    case "mark":
      return withStatus(view, [action.part], action.mark === "skip" ? "skipped" : action.mark);
    case "mark_parts":
      return withStatus(view, action.parts, action.mark === "skip" ? "skipped" : action.mark);
    case "withdraw":
      return withStatus(view, action.parts, "open");
    case "close":
      return { ...view, endState: action.endState };
    case "override":
      return { ...view, depth: action.depth, override: { depth: action.depth, reason: action.reason } };
    default:
      return view;
  }
}

function afterCard(view: UnitView, action: CardAction): UnitView {
  const { cards } = view;
  if (!cards) return view;
  if (action.action === "skip_area" && cards.area) {
    return { ...view, cards: { ...cards, area: { ...cards.area, state: "skipped" } } };
  }
  if (action.action === "skip_card" && cards.open) {
    return { ...view, cards: { ...cards, open: { ...cards.open, state: "skipped" } } };
  }
  return view;
}

interface Waiting {
  readonly name: string;
  readonly accept: () => void;
  readonly fail: (error: Error) => void;
}

export interface OpenCall<Frame> {
  readonly body: string;
  readonly signal: AbortSignal | null | undefined;
  readonly send: (...frames: readonly Frame[]) => Promise<void>;
  readonly end: () => Promise<void>;
}

export type OpenAsk = OpenCall<AskFrame>;
export type OpenGuideCall = OpenCall<GuideFrame>;

export interface SentTime {
  readonly sections: TimeRequest["sections"];
  readonly keepalive: boolean;
}

interface HarnessOptions {
  readonly time?: (view: UnitView, sent: SentTime) => Promise<ReadingView | null>;
  readonly readingTime?: (view: UnitView, request: ReadingTimeRequest) => Promise<UnitView>;
  readonly slow?: readonly (UnitAction["action"] | CardAction["action"])[];
  readonly now?: () => number;
  readonly stopStatus?: number;
  readonly take?: (view: UnitView, action: UnitAction) => UnitView;
  readonly wrapper?: JSXElementConstructor<{ children: ReactNode }>;
  readonly writers?: WritersApi;
}

export function media(initial: number) {
  let width = initial;
  const listeners = new Set<() => void>();
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const limit = Number(/max-width:\s*(\d+)px/.exec(query)?.[1] ?? 0);
    return {
      get matches() {
        return width <= limit;
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        listeners.add(() => {
          if (typeof listener !== "function") return;
          listener(Object.assign(new Event("change"), { matches: width <= limit, media: query }));
        });
      },
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    };
  });
  return {
    resize: (next: number) =>
      act(async () => {
        width = next;
        for (const listener of listeners) listener();
      }),
  };
}

export async function openApp(initial: UnitView, { slow = [], now = unhurriedClock(), stopStatus = 200, take = afterAction, wrapper, writers, time, readingTime }: HarnessOptions = {}) {
  measureRegions();
  const server = { view: initial };
  const actions: UnitAction[] = [];
  const cardActions: CardAction[] = [];
  const waiting: Waiting[] = [];
  const asks: OpenAsk[] = [];
  const guides: OpenGuideCall[] = [];
  const stops: string[] = [];
  const times: SentTime[] = [];
  const readingChanges: ReadingTimeRequest[] = [];

  function answer(name: string, apply: () => UnitView): Promise<UnitView> {
    if (!slow.some((each) => each === name)) return Promise.resolve().then(apply);
    return new Promise<UnitView>((resolve, reject) => {
      waiting.push({ name, accept: () => resolve(apply()), fail: reject });
    });
  }

  const api: Api = {
    queue: async () => ({
      items: [],
      hidden: [],
      closedUnits: 0,
      unread: 0,
      searchIncomplete: false,
      askedUnread: false,
    }),
    hide: () => Promise.reject(new Error("not used")),
    unit: async () => server.view,
    act: (_id, action) => {
      actions.push(action);
      return answer(action.action, () => (server.view = take(server.view, action)));
    },
    cardAct: (_id, action) => {
      cardActions.push(action);
      return answer(action.action, () => (server.view = afterCard(server.view, action)));
    },
    recordPage: async () => "",
    time: async (_id, sections, keepalive) => {
      const sent = { sections, keepalive };
      times.push(sent);
      return time ? time(server.view, sent) : (server.view.reading ?? null);
    },
    readingTime: async (request) => {
      readingChanges.push(request);
      if (readingTime) server.view = await readingTime(server.view, request);
    },
  };

  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    if (input === "/api/model/guide/stop") {
      stops.push(String(init?.body));
      return new Response("{}", { status: stopStatus, headers: { "content-type": "application/json" } });
    }
    const encoder = new TextEncoder();
    let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
    const body = new ReadableStream<Uint8Array>({
      start: (started) => {
        controller = started;
      },
    });
    const call: OpenCall<AskFrame | GuideFrame> = {
      body: String(init?.body),
      signal: init?.signal,
      send: (...frames) =>
        act(async () => {
          for (const frame of frames) controller?.enqueue(encoder.encode(`${JSON.stringify(frame)}\n`));
          await new Promise((resolve) => setTimeout(resolve, 0));
        }),
      end: () =>
        act(async () => {
          controller?.close();
          await new Promise((resolve) => setTimeout(resolve, 0));
        }),
    };
    if (input === "/api/model/guide") guides.push(call);
    else asks.push(call);
    return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } });
  });

  window.history.replaceState(null, "", `/#unit=${encodeURIComponent(initial.id)}`);
  const page = render(<App api={api} live={createLiveApi("secret-token", fetcher)} writers={writers ?? null} now={now} />, wrapper && { wrapper });
  await loaded();

  return {
    ...page,
    user: userEvent.setup(),
    server,
    actions,
    cardActions,
    asks,
    guides,
    stops,
    times,
    readingChanges,
    marks: () => actions.filter(({ action }) => action === "mark" || action === "mark_parts"),
    undone: () => actions.filter(({ action }) => action === "withdraw"),
    next: async (settle: (each: Waiting) => void = ({ accept }) => accept()) => {
      const each = waiting.shift();
      if (!each) throw new Error("no request is waiting");
      await act(async () => {
        settle(each);
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    },
    queue: async () => {
      await act(async () => {
        window.location.hash = "#";
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      await screen.findByRole("heading", { name: "Queue" });
    },
    back: async (id = initial.id) => {
      await act(async () => {
        window.location.hash = `#unit=${encodeURIComponent(id)}`;
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      await loaded();
    },
  };
}

export async function loaded(): Promise<void> {
  await screen.findByRole("button", { name: "Show the record page" });
  await idle();
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
}

export function idle(): Promise<void> {
  return waitFor(() => {
    const busy = screen.getByRole("button", { name: "Show the record page" }).getAttribute("aria-disabled");
    if (busy !== null) throw new Error("the page is busy");
  });
}

export function hunkEl(hunk: HunkView): HTMLElement {
  const element = document.getElementById(hunkId(hunk.part));
  if (!element) throw new Error("the hunk is not on the page");
  return element;
}

export function regionOf(hunk: HunkView): HTMLElement {
  const region = hunkEl(hunk).closest<HTMLElement>(".hunk-wrap");
  if (!region) throw new Error("the hunk has no region");
  return region;
}

export function currentPath(): string | null {
  return document.querySelector('[data-current="true"]')?.getAttribute("aria-label")?.split(",")[0] ?? null;
}

export function panel(): ReturnType<typeof within> {
  const found = document.querySelector<HTMLElement>(".companion, .unit-dock");
  if (!found) throw new Error("no companion and no dock");
  return within(found);
}

export function sentFrame(scope: "hunk" | "file" | "unit" = "hunk", thread = "t1"): AskFrame {
  return { type: "sent", thread, turn: 1, scope, hunks: 1, listedOnly: 2, chars: 100, model: MODEL.model, effort: "low" };
}

export function doneFrame(): AskFrame {
  return {
    type: "done",
    end: "complete",
    model: MODEL.model,
    usage: { input: 10, cacheRead: 0, cacheWrite: 0, output: 5 },
    today: { tokens: 1100, limit: 1_000_000 },
  };
}
