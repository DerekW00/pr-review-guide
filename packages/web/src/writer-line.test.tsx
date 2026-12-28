import { showBidi, type GuideFrame, type ModelView, type WritersView } from "@prg/core";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Api } from "./api.js";
import { App } from "./app.js";
import { AskBox } from "./ask-box.js";
import { GuideWriterPanel, useGuideWriter } from "./generate-guide.js";
import { createLiveApi } from "./live-stream.js";
import { GuideSection } from "./guide-section.js";
import { doneFrame, fixtureHunk, hunkEl, MODEL, openApp, panel, sentFrame } from "./unit-harness.fixtures.js";
import { stackView, unitView, WRITER } from "./views.fixtures.js";
import { useWriterControls, WriterContext, WriterLine } from "./writer-line.js";
import { createWritersApi, WriterRefused, type WritersApi } from "./writers-api.js";

const HOSTILE = "<img src=x onerror=alert(1)>\u202e";

const READY = {
  ready: true,
  models: [
    { id: null, label: "claude-opus-5-6", efforts: ["low"] },
    { id: "sonnet", label: "sonnet", efforts: ["low"] },
  ],
} as const;

function writersView(confirmed: WritersView["confirmed"] = []): WritersView {
  return {
    choice: WRITER.choice,
    chosen: true,
    confirmed,
    providers: [
      {
        provider: "claude",
        name: "Claude",
        keptTool: null,
        accesses: [
          { access: "plan", goesTo: "Anthropic", paidBy: "your Claude Code sign-in", ...READY },
          { access: "key", goesTo: "Anthropic", paidBy: "the key in ANTHROPIC_API_KEY", ...READY },
        ],
      },
      {
        provider: "codex",
        name: "Codex",
        keptTool: "Codex keeps one tool. It fails here.",
        accesses: [
          {
            access: "plan",
            goesTo: "OpenAI",
            paidBy: "your Codex sign-in",
            ready: true,
            models: [{ id: "model-a", label: "model-a", efforts: ["low"] }],
          },
          {
            access: "key",
            goesTo: "OpenAI",
            paidBy: "the key in OPENAI_API_KEY",
            ready: false,
            why: "Start prg with CODEX_API_KEY set.",
          },
        ],
      },
    ],
  };
}

function fakeWriters(initial: WritersView = writersView()) {
  let current = initial;
  return {
    writers: vi.fn<WritersApi["writers"]>(async () => current),
    choose: vi.fn<WritersApi["choose"]>(async ({ choice }) => {
      current = { ...current, choice, confirmed: [...current.confirmed, `${choice.provider}:${choice.access}`] };
      return { writers: current, view: unitView };
    }),
  };
}

function Line({
  api,
  refresh = () => {},
  model = MODEL,
}: {
  readonly api: WritersApi;
  readonly refresh?: () => void;
  readonly model?: ModelView;
}) {
  const controls = useWriterControls(api, unitView.id, "octo/widgets", refresh);
  return (
    <WriterContext value={controls}>
      <WriterLine model={model} />
      <button type="button" onClick={() => controls?.reportChanged()}>
        report
      </button>
      <button type="button" onClick={() => controls?.requestStarted()}>
        ask
      </button>
    </WriterContext>
  );
}

async function openPanel(api: WritersApi, refresh?: () => void) {
  const user = userEvent.setup();
  render(<Line api={api} {...(refresh ? { refresh } : {})} />);
  await user.click(screen.getByRole("button", { name: "Change" }));
  await screen.findByRole("group", { name: "Provider" });
  return user;
}

describe("WriterLine", () => {
  it("names provider, access and model even where the writer cannot be changed", () => {
    render(<WriterLine model={MODEL} />);
    expect(screen.getByText("Writer: Claude · API key · claude-opus-5-6")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
  });

  it("names the writer and asks once for each provider and access", async () => {
    const api = fakeWriters();
    const user = await openPanel(api);
    expect(screen.getByText("Writer: Claude · API key · claude-opus-5-6")).toBeDefined();

    await user.click(screen.getByRole("radio", { name: /^Codex/ }));
    await user.click(screen.getByRole("button", { name: "Use this writer" }));
    const confirm = screen.getByRole("group", { name: "Confirm the writer" });
    expect(confirm.textContent).toContain("Send code of octo/widgets to OpenAI?");
    expect(confirm.textContent).toContain("prg uses your Codex sign-in on the machine where it runs.");
    expect(confirm.textContent).toContain("Check your employer's rules.");
    expect(api.choose).not.toHaveBeenCalled();

    await user.click(within(confirm).getByRole("button", { name: "Use Codex" }));
    expect(api.choose).toHaveBeenLastCalledWith({
      ref: unitView.id,
      choice: { provider: "codex", access: "plan", model: "model-a" },
      confirmed: true,
    });

    await user.click(screen.getByRole("button", { name: "Change" }));
    await user.click(await screen.findByRole("button", { name: "Use this writer" }));
    expect(screen.queryByRole("group", { name: "Confirm the writer" })).toBeNull();
    expect(api.choose).toHaveBeenLastCalledWith(expect.objectContaining({ confirmed: false }));
  });

  it("asks again for another access of the same provider, and says who pays", async () => {
    const api = fakeWriters(writersView(["claude:plan"]));
    const user = await openPanel(api);
    await user.click(screen.getByRole("button", { name: "Use this writer" }));
    expect(screen.getByRole("group", { name: "Confirm the writer" }).textContent).toContain(
      "The key in ANTHROPIC_API_KEY is billed for each call.",
    );
  });

  it("does not let a not-ready access be chosen", async () => {
    const api = fakeWriters();
    const user = await openPanel(api);
    await user.click(screen.getByRole("radio", { name: /^Codex/ }));
    const key = screen.getByRole("radio", { name: /^API key/ });
    expect(key).toHaveProperty("disabled", true);
    expect(screen.getByText("Start prg with CODEX_API_KEY set.")).toBeDefined();
    await user.click(key);
    expect(screen.getByRole("radio", { name: /^Plan sign-in/ })).toHaveProperty("checked", true);
  });

  it("renders hostile provider strings as text", async () => {
    const view = writersView();
    const api = fakeWriters({
      ...view,
      providers: [
        {
          provider: "claude",
          name: HOSTILE,
          keptTool: HOSTILE,
          accesses: [
            { access: "plan", goesTo: HOSTILE, paidBy: HOSTILE, ready: false, why: HOSTILE },
            {
              access: "key",
              goesTo: HOSTILE,
              paidBy: HOSTILE,
              ready: true,
              models: [{ id: null, label: HOSTILE, efforts: [] }],
            },
          ],
        },
      ],
    });
    await openPanel(api);
    expect(document.querySelector("img")).toBeNull();
    expect(document.body.textContent).not.toContain("\u202e");
    expect(screen.getByRole("option").textContent).toBe(showBidi(HOSTILE));
  });

  it("drops Change and names the settings line when the route is off", async () => {
    const user = userEvent.setup();
    const api = fakeWriters();
    api.writers.mockRejectedValue(new WriterRefused("off", "route_off"));
    render(<Line api={api} />);
    await user.click(screen.getByRole("button", { name: "Change" }));
    expect(await screen.findByText('"modelRoute": { "octo/widgets": "cli" }')).toBeDefined();
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
  });

  it("reloads the writers and says so when the writer changed", async () => {
    const api = fakeWriters();
    const refresh = vi.fn();
    const user = await openPanel(api, refresh);
    await user.click(screen.getByRole("button", { name: "report" }));
    await waitFor(() => expect(api.writers).toHaveBeenCalledTimes(2));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText("The writer changed. Nothing was sent.")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "ask" }));
    expect(screen.queryByText("The writer changed. Nothing was sent.")).toBeNull();
  });

  it("says who pays while the reader has not chosen, and which access is billed for each call", async () => {
    const model = { ...MODEL, writer: { ...WRITER, paidBy: HOSTILE, chosen: false } };
    const { unmount } = render(<Line api={fakeWriters()} model={model} />);
    expect(screen.getByText(`Paid by ${showBidi(HOSTILE)}.`)).toBeDefined();
    unmount();
    await openPanel(fakeWriters());
    expect(screen.queryByText(/^Paid by/)).toBeNull();
    expect(screen.getByText("Ready. Paid by the key in ANTHROPIC_API_KEY. Billed for each call.")).toBeDefined();
    expect(screen.getByText("Ready. Paid by your Claude Code sign-in.")).toBeDefined();
  });

  it("moves the focus to the panel question, and back to the button after Cancel", async () => {
    const user = await openPanel(fakeWriters());
    await user.click(screen.getByRole("button", { name: "Use this writer" }));
    const confirm = screen.getByRole("group", { name: "Confirm the writer" });
    expect(document.activeElement).toBe(confirm);
    expect(confirm.textContent).toContain("opening a unit without a guide sends its code and PR description.");
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Use this writer" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Change" }));
  });

  it("asks for a new check only with Check again", async () => {
    const api = fakeWriters();
    const user = await openPanel(api);
    await user.click(screen.getByRole("button", { name: "Check again" }));
    expect(api.writers.mock.calls.map(([, again]) => again)).toEqual([false, true]);
  });

  it("asks for the confirmation when prg says that it is needed", async () => {
    const api = fakeWriters(writersView(["claude:key"]));
    api.choose.mockRejectedValueOnce(new WriterRefused("confirm", "needs_confirmation"));
    const user = await openPanel(api);
    await user.click(screen.getByRole("button", { name: "Use this writer" }));
    expect(await screen.findByRole("group", { name: "Confirm the writer" })).toBeDefined();
    expect(api.choose).toHaveBeenLastCalledWith(expect.objectContaining({ confirmed: false }));
  });

  it("does not offer a writer without a ready access", async () => {
    const view = writersView();
    const providers = view.providers.map((provider) => ({
      ...provider,
      accesses: provider.accesses.map(({ access, goesTo, paidBy }) => ({
        access,
        goesTo,
        paidBy,
        ready: false as const,
        why: "Not ready.",
      })),
    }));
    await openPanel(fakeWriters({ ...view, providers }));
    expect(screen.getByRole("button", { name: "Use this writer" })).toHaveProperty("disabled", true);
  });
});

describe("createWritersApi", () => {
  it("keeps the refusal code", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ error: "off", code: "route_off" }, { status: 409 }));
    await expect(createWritersApi("t", fetcher).writers("o/r#1", false)).rejects.toMatchObject({ code: "route_off" });
    expect(fetcher.mock.calls[0]?.[0]).toBe("/api/writers?ref=o%2Fr%231&again=0");
  });

  it("sends the choice with the token of the page", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ writers: writersView(), view: unitView }));
    const request = { ref: "o/r#1", choice: WRITER.choice, confirmed: true };
    await createWritersApi("t", fetcher).choose(request);
    const [path, sent] = fetcher.mock.calls[0] ?? [];
    expect(path).toBe("/api/writers");
    expect(sent).toMatchObject({ method: "POST", headers: { "x-prg-token": "t", "content-type": "application/json" } });
    expect(JSON.parse(String(sent?.body))).toEqual(request);
  });
});

function Guide({
  model,
  onWriterChanged,
  fetcher,
}: {
  readonly model: ModelView;
  readonly onWriterChanged?: () => void;
  readonly fetcher: typeof fetch;
}) {
  const writer = useGuideWriter({
    unitRef: unitView.id,
    run: unitView.id,
    auto: true,
    model,
    hasGuide: false,
    api: createLiveApi("t", fetcher),
    onDone: () => {},
    onWriterChanged,
  });
  return <GuideWriterPanel writer={writer} model={model} hasGuide={false} repository="octo/widgets" />;
}

const changedFetcher = () =>
  vi.fn<typeof fetch>(async () => {
    const frame: GuideFrame = { type: "error", usage: null, code: "writer_changed", error: "The writer changed." };
    return new Response(`${JSON.stringify(frame)}\n`);
  });

describe("the automatic start", () => {
  it("waits for the press when the reader has not chosen for the repository", async () => {
    const fetcher = changedFetcher();
    const model = { ...MODEL, writer: { ...WRITER, chosen: false } };
    render(<Guide model={model} fetcher={fetcher} />);
    await act(async () => {});
    expect(fetcher).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Write guide with Claude" })).toBeDefined();
    expect(screen.getByText("Nothing is sent until you press the button.")).toBeDefined();
  });

  it("starts by itself once the reader has chosen, and reports a changed writer", async () => {
    const fetcher = changedFetcher();
    const onWriterChanged = vi.fn();
    render(<Guide model={MODEL} fetcher={fetcher} onWriterChanged={onWriterChanged} />);
    await waitFor(() => expect(onWriterChanged).toHaveBeenCalledTimes(1));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ writer: WRITER.choice });
  });
});

describe("the unit page", () => {
  it("shows the writer in the guide panel", async () => {
    const api: Api = {
      queue: vi.fn(),
      hide: vi.fn(),
      unit: async () => ({ ...unitView, model: { ...MODEL, writer: { ...WRITER, chosen: false } } }),
      act: vi.fn(),
      cardAct: vi.fn(),
      time: vi.fn(),
      readingTime: vi.fn(),
      recordPage: vi.fn(),
    };
    window.location.hash = `#unit=${encodeURIComponent(unitView.id)}`;
    render(<App api={api} live={createLiveApi("t", changedFetcher())} writers={fakeWriters()} />);
    expect(await screen.findByText("Writer: Claude · API key · claude-opus-5-6")).toBeDefined();
    window.location.hash = "";
  });

  const view = { ...stackView, model: MODEL };
  const codex = { choice: { provider: "codex", access: "plan", model: "model-a" }, name: "Codex", paidBy: "your Codex plan", chosen: true } as const;
  const changed = { ...view, model: { ...MODEL, writer: codex, model: "model-a" } };
  const guidePanel = () => within(screen.getByRole("region", { name: "Reading guide" }));

  it("changes the writer, and says so when prg refuses a guide with the old one", async () => {
    const writers = fakeWriters();
    const app = await openApp({ ...view, model: { ...MODEL, writer: { ...WRITER, chosen: false } } }, { writers });
    expect(guidePanel().getByText("After that, prg starts guides for octo/widgets by itself.")).toBeDefined();
    await app.user.click(guidePanel().getByRole("button", { name: "Change" }));
    await app.user.click(await screen.findByRole("radio", { name: /^Codex/ }));
    await app.user.click(screen.getByRole("button", { name: "Use this writer" }));
    app.server.view = changed;
    await app.user.click(screen.getByRole("button", { name: "Use Codex" }));
    expect(await guidePanel().findByText("Writer: Codex · plan sign-in · model-a")).toBeDefined();

    await waitFor(() => expect(app.guides).toHaveLength(1));
    expect(JSON.parse(app.guides[0]?.body ?? "")).toMatchObject({ writer: codex.choice });
    app.server.view = view;
    await app.guides[0]?.send({ type: "error", usage: null, code: "writer_changed", error: "The writer changed." });
    await app.guides[0]?.end();
    expect(await guidePanel().findByText("The writer changed. Nothing was sent.")).toBeDefined();
    expect(await guidePanel().findByText("Writer: Claude · API key · claude-opus-5-6")).toBeDefined();
    await app.user.click(guidePanel().getByRole("button", { name: "Write guide with Claude" }));
    expect(guidePanel().queryByText("The writer changed. Nothing was sent.")).toBeNull();
  });

  it("shows the writer of the guide that it joined, everywhere in the panel", async () => {
    const app = await openApp(changed, { writers: fakeWriters() });
    await waitFor(() => expect(app.guides).toHaveLength(1));
    await app.guides[0]?.send({ type: "joined", writer: WRITER, model: "claude-opus-5-6", effort: "low", host: "Anthropic" });
    expect(guidePanel().getByText("Writer: Claude · API key · claude-opus-5-6")).toBeDefined();
    expect(guidePanel().getByRole("button", { name: "Write guide with Claude" })).toBeDefined();
    expect(screen.getByRole("region", { name: "Reading guide" }).textContent).not.toContain("model-a");
  });

  it("starts a new thread for a question after the writer changed", async () => {
    const writers = fakeWriters(writersView(["codex:plan"]));
    const app = await openApp(view, { writers });
    await app.user.click(hunkEl(fixtureHunk("src/session.ts")));
    await app.user.click(panel().getByRole("button", { name: /^Ask/ }));
    const box = () => within(screen.getByRole("region", { name: "Ask about this hunk" }));
    await app.user.type(box().getByRole("textbox"), "First?{Enter}");
    await app.asks[0]?.send(sentFrame(), doneFrame());
    await app.asks[0]?.end();
    app.server.view = changed;
    await app.user.click(guidePanel().getByRole("button", { name: "Change" }));
    await app.user.click(await screen.findByRole("radio", { name: /^Codex/ }));
    await app.user.click(screen.getByRole("button", { name: "Use this writer" }));
    expect(await box().findByText("Writer: Codex · plan sign-in · model-a")).toBeDefined();
    await app.user.type(box().getByRole("textbox"), "Second?{Enter}");
    await waitFor(() => expect(app.asks).toHaveLength(2));
    expect(JSON.parse(app.asks[1]?.body ?? "")).toMatchObject({ thread: null, writer: codex.choice });
  });
});

describe("the question box", () => {
  const { part } = fixtureHunk("src/session.ts");

  it("starts a new thread when the writer changes, and reports a refused writer", async () => {
    const user = userEvent.setup();
    const frames = [
      [
        {
          type: "sent",
          thread: "t1",
          turn: 1,
          scope: "hunk",
          hunks: 1,
          listedOnly: 0,
          chars: 1,
          model: "model-a",
          effort: "low",
        },
        { type: "done", end: "complete", model: "model-a", usage: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }, today: { tokens: 0, limit: 1 } },
      ],
      [{ type: "error", usage: null, code: "writer_changed", error: "The writer changed." }],
    ];
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response((frames.shift() ?? []).map((frame) => `${JSON.stringify(frame)}\n`).join("")),
    );
    const live = createLiveApi("t", fetcher);
    const writers = fakeWriters();
    const refresh = vi.fn();

    function Box({ model }: { readonly model: ModelView }) {
      const controls = useWriterControls(writers, unitView.id, "octo/widgets", refresh);
      return (
        <WriterContext value={controls}>
          <AskBox
            unitRef={unitView.id}
            part={part}
            path={part.path}
            lines={{ start: 1, count: 1 }}
            model={model}
            api={live}
            pendingQuestion={false}
          />
        </WriterContext>
      );
    }

    const { rerender } = render(<Box model={MODEL} />);
    expect(screen.getByRole("button", { name: "Change" })).toBeDefined();
    await user.type(screen.getByRole("textbox"), "First?{Enter}");
    await screen.findByText(/Follow-ups send/);

    const choice = { provider: "codex", access: "plan", model: "model-a" } as const;
    rerender(<Box model={{ ...MODEL, writer: { ...WRITER, choice, name: "Codex" } }} />);
    expect(screen.queryByText(/Follow-ups send/)).toBeNull();
    await user.type(screen.getByRole("textbox"), "Second?{Enter}");

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toMatchObject({ thread: null, writer: choice });
  });
});

describe("a stored guide", () => {
  const origin = { route: "cli", provider: "claude", access: "plan", model: "model-a", at: "2026-12-23T10:00:00Z" } as const;

  it("names its writer", () => {
    render(
      <GuideSection
        guide={{ state: "open", origin, summary: null, raised: null, concepts: [], context: [], question: "?", stops: [] }}
        layers={[]}
        order="model"
        onOrder={() => {}}
        sections={{ stops: new Set<string>(), supporting: false }}
        onToggle={() => {}}
        onToggleSupporting={() => {}}
        onMarkSection={() => {}}
        onNextSection={() => {}}
        onEndUnit={() => {}}
        onShowLine={() => null}
        savingMark={null}
        markErrors={new Map()}
        onDismissMarkError={() => {}}
        currentHunk={null}
        unfolded={new Set<string>()}
        wrapLines={false}
        cited={null}
        locked={false}
        onSelect={() => {}}
        onToggleFold={() => {}}
        onMarkFile={() => {}}
        afterHunk={() => null}
      />,
    );
    expect(screen.getByText("Written by Claude · plan sign-in · model-a")).toBeDefined();
  });

  it("is replaced by another provider only with a button that says so", () => {
    function Panel({ name, provider }: { readonly name: string; readonly provider: "claude" | "codex" }) {
      const model = { ...MODEL, writer: { ...WRITER, name, choice: { ...WRITER.choice, provider } } };
      const writer = useGuideWriter({
        unitRef: unitView.id,
        run: unitView.id,
        auto: false,
        model,
        hasGuide: true,
        api: null,
        onDone: () => {},
      });
      return <GuideWriterPanel writer={writer} model={model} hasGuide origin={origin} />;
    }
    const { rerender } = render(<Panel name="Claude" provider="claude" />);
    expect(screen.getByRole("button", { name: "Write it again" })).toBeDefined();
    rerender(<Panel name="Codex" provider="codex" />);
    expect(screen.getByRole("button", { name: "Write again with Codex" })).toBeDefined();
    expect(screen.getByText("This replaces the guide by Claude.")).toBeDefined();
  });

  it("also says that nothing is sent before the first press", () => {
    const model = { ...MODEL, writer: { ...WRITER, chosen: false } };
    function Panel() {
      const writer = useGuideWriter({
        unitRef: unitView.id,
        run: unitView.id,
        auto: false,
        model,
        hasGuide: true,
        api: null,
        onDone: () => {},
      });
      return <GuideWriterPanel writer={writer} model={model} hasGuide origin={origin} repository="octo/widgets" />;
    }
    render(<Panel />);
    expect(screen.getByText("Nothing is sent until you press the button.")).toBeDefined();
  });
});
