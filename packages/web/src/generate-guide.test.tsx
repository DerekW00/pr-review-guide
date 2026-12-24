import { contentHash, MODEL_LABEL, type AskFrame, type GuideFrame, type ModelView } from "@prg/core";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AskBox } from "./ask-box.js";
import { DraftsProvider } from "./drafts.js";
import { GuideWriterPanel, useGuideWriter, type GuideWriterOptions } from "./generate-guide.js";
import { createLiveApi } from "./live-stream.js";

const UNIT_REF = "octo/widgets#7";

const MODEL: ModelView = {
  model: "claude-opus-5-6",
  askEffort: "low",
  guideEffort: "medium",
  hunks: 12,
  chars: 18_400,
  maxContextChars: 240_000,
  today: { tokens: 12_400, limit: 1_000_000 },
};

type PanelOptions = Omit<GuideWriterOptions, "run" | "auto" | "model"> & { readonly model: ModelView };

function GenerateGuide(options: PanelOptions) {
  const writer = useGuideWriter({ ...options, run: options.unitRef, auto: false });
  return <GuideWriterPanel writer={writer} model={options.model} hasGuide={options.hasGuide} />;
}

interface StreamControl {
  push(frame: GuideFrame): void;
  close(): void;
}

function controlledFetch() {
  const encoder = new TextEncoder();
  const requests: { readonly body: unknown; readonly signal: AbortSignal | null | undefined }[] = [];
  const streams: StreamControl[] = [];

  const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
    requests.push({ body: JSON.parse(String(init?.body)), signal: init?.signal });
    let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
    const body = new ReadableStream<Uint8Array>({
      start(ctrl) {
        controller = ctrl;
      },
    });
    streams.push({
      push(frame) {
        controller?.enqueue(encoder.encode(`${JSON.stringify(frame)}\n`));
      },
      close() {
        controller?.close();
      },
    });
    return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } });
  });

  return { fetcher, requests, streams };
}

describe("GenerateGuide", () => {
  it("shows 'Write a reading guide' or 'Write it again' and sends regenerate accordingly", async () => {
    const user = userEvent.setup();
    const { fetcher, requests, streams } = controlledFetch();
    const api = createLiveApi("t", fetcher);
    const onDone = vi.fn();

    const { rerender } = render(
      <GenerateGuide unitRef={UNIT_REF} model={MODEL} hasGuide={false} api={api} onDone={onDone} />,
    );

    expect(screen.getByText(/Goes to the Claude API: 12 hunks/)).toBeTruthy();
    const firstBtn = screen.getByRole("button", { name: "Write a reading guide" });
    await user.click(firstBtn);
    expect(requests[0]?.body).toEqual({ ref: UNIT_REF, regenerate: false });

    await act(async () => {
      streams[0]?.push({
        type: "done",
        cached: true,
        model: null,
        usage: null,
        today: { tokens: 12_400, limit: 1_000_000 },
      });
      streams[0]?.close();
    });
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Used the stored guide (no model call).")).toBeTruthy();

    rerender(
      <GenerateGuide
        unitRef={UNIT_REF}
        model={{ ...MODEL, host: "local.test" }}
        hasGuide={true}
        api={api}
        onDone={onDone}
      />,
    );

    expect(screen.getByText(/Goes to local\.test:/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Write it again" }));
    expect(requests[1]?.body).toEqual({ ref: UNIT_REF, regenerate: true });
  });

  it("shows progress in words, reports tokens after done, and runs onDone only after done", async () => {
    const user = userEvent.setup();
    const { fetcher, streams } = controlledFetch();
    const api = createLiveApi("t", fetcher);
    const onDone = vi.fn();

    render(<GenerateGuide unitRef={UNIT_REF} model={MODEL} hasGuide={false} api={api} onDone={onDone} />);

    await user.click(screen.getByRole("button", { name: "Write a reading guide" }));
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Writing a reading guide…");

    const stream = streams[0];
    await act(async () => {
      stream?.push({ type: "sent", hunks: 12, chars: 18_400, model: "claude-opus-5-6", effort: "medium" });
    });
    expect(screen.getByText(/Sent 12 hunks/)).toBeTruthy();

    await act(async () => {
      stream?.push({ type: "progress", phase: "writing", chars: 420 });
    });
    expect(screen.getByText(/Writing the guide/)).toBeTruthy();
    expect(status.textContent).toBe("Writing a reading guide…");
    expect(onDone).not.toHaveBeenCalled();

    await act(async () => {
      stream?.push({ type: "progress", phase: "checking", chars: 850 });
    });
    expect(screen.getByText("Checking the guide…")).toBeTruthy();

    await act(async () => {
      stream?.push({ type: "progress", phase: "retrying", chars: 0 });
    });
    expect(screen.getByText("Trying once more…")).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();

    await act(async () => {
      stream?.push({
        type: "done",
        cached: false,
        model: "claude-opus-5-6",
        usage: { input: 20_000, cacheRead: 0, cacheWrite: 19_000, output: 1_500 },
        today: { tokens: 52_900, limit: 1_000_000 },
      });
      stream?.close();
    });

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(status.textContent).toBe("Reading guide ready.");
    expect(screen.getByText(`${MODEL_LABEL} (claude-opus-5-6)`)).toBeTruthy();
    expect(
      screen.getByText("Input 20,000 · cache read 0 · cache write 19,000 · output 1,500 tokens, as the route reported"),
    ).toBeTruthy();
    expect(screen.getByText("Today: 52,900 of 1,000,000 tokens")).toBeTruthy();
  });

  it("aborts on Stop without calling onDone", async () => {
    const user = userEvent.setup();
    const { fetcher, requests, streams } = controlledFetch();
    const api = createLiveApi("t", fetcher);
    const onDone = vi.fn();

    render(<GenerateGuide unitRef={UNIT_REF} model={MODEL} hasGuide={false} api={api} onDone={onDone} />);

    const trigger = screen.getByRole("button", { name: "Write a reading guide" });
    await user.click(trigger);

    await act(async () => {
      streams[0]?.push({ type: "progress", phase: "writing", chars: 120 });
    });

    await user.click(screen.getByRole("button", { name: "Stop" }));

    await screen.findByText("Stopped.", { selector: ".live-stopped" });
    expect(requests[0]?.signal?.aborted).toBe(true);
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe("Stopped.");
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("shows errors with their problem list and usage without calling onDone", async () => {
    const user = userEvent.setup();
    const { fetcher, streams } = controlledFetch();
    const api = createLiveApi("t", fetcher);
    const onDone = vi.fn();

    render(<GenerateGuide unitRef={UNIT_REF} model={MODEL} hasGuide={false} api={api} onDone={onDone} />);

    await user.click(screen.getByRole("button", { name: "Write a reading guide" }));

    await act(async () => {
      streams[0]?.push({
        type: "error",
        code: "check_failed",
        error: "The guide did not pass the check. Nothing was stored.",
        problems: ["stop 1: hunk h3 is missing", "context 2: holds a verdict word"],
        usage: { input: 20_000, cacheRead: 0, cacheWrite: 0, output: 1_200 },
      });
      streams[0]?.close();
    });

    await screen.findByText("The guide did not pass the check. Nothing was stored.", {
      selector: ".live-error-text",
    });
    expect(screen.getByText("stop 1: hunk h3 is missing")).toBeTruthy();
    expect(screen.getByText("context 2: holds a verdict word")).toBeTruthy();
    expect(
      screen.getByText("Input 20,000 · cache read 0 · cache write 0 · output 1,200 tokens, as the route reported"),
    ).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("The guide did not pass the check. Nothing was stored.");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("shows the sent frame host during progress and after completion with bidi escapes", async () => {
    const user = userEvent.setup();
    const { fetcher, streams } = controlledFetch();
    const api = createLiveApi("t", fetcher);
    const onDone = vi.fn();

    render(<GenerateGuide unitRef={UNIT_REF} model={MODEL} hasGuide={false} api={api} onDone={onDone} />);
    await user.click(screen.getByRole("button", { name: "Write a reading guide" }));

    const stream = streams[0];
    await act(async () => {
      stream?.push({
        type: "sent",
        hunks: 12,
        chars: 18_400,
        model: "claude-opus-5-6",
        effort: "medium",
        host: "proxy.example.test\u202E",
      });
    });
    expect(
      screen.getByText("Sent 12 hunks (18,400 characters) to claude-opus-5-6 at proxy.example.test\\u202E…"),
    ).toBeTruthy();

    await act(async () => {
      stream?.push({ type: "progress", phase: "writing", chars: 300 });
    });
    expect(screen.getByText("Sent to proxy.example.test\\u202E")).toBeTruthy();

    await act(async () => {
      stream?.push({
        type: "done",
        cached: false,
        model: "claude-opus-5-6",
        usage: { input: 20_000, cacheRead: 0, cacheWrite: 0, output: 1_000 },
        today: { tokens: 33_400, limit: 1_000_000 },
      });
      stream?.close();
    });
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Sent to proxy.example.test\\u202E")).toBeTruthy();
    expect(document.body.innerHTML).not.toContain("\u202E");
  });

  it("shows Stop only while writing the guide", async () => {
    const user = userEvent.setup();
    const { fetcher, streams } = controlledFetch();
    const api = createLiveApi("t", fetcher);
    const onDone = vi.fn();

    render(<GenerateGuide unitRef={UNIT_REF} model={MODEL} hasGuide={false} api={api} onDone={onDone} />);

    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Write a reading guide" }));
    expect(screen.getByRole("button", { name: "Stop" })).toBeDefined();

    await act(async () => {
      streams[0]?.push({
        type: "done",
        cached: false,
        model: "claude-opus-5-6",
        usage: { input: 20_000, cacheRead: 0, cacheWrite: 0, output: 1_000 },
        today: { tokens: 33_400, limit: 1_000_000 },
      });
      streams[0]?.close();
    });

    await waitFor(() => expect(screen.queryByRole("button", { name: "Stop" })).toBeNull());
  });

  it("shares Today with AskBox and updates both on every done frame", async () => {
    const user = userEvent.setup();
    const encoder = new TextEncoder();
    const fetcher = vi.fn<typeof fetch>(async (url) => {
      const frames: readonly (AskFrame | GuideFrame)[] =
        url === "/api/model/ask"
          ? [
              {
                type: "sent",
                thread: "aaaaaaaaaaaaaaaaaaaaaa",
                turn: 1,
                scope: "hunk",
                hunks: 1,
                listedOnly: 11,
                chars: 300,
                model: "claude-opus-5-6",
                effort: "low",
              },
              { type: "text", text: "Done." },
              {
                type: "done",
                end: "complete",
                model: "claude-opus-5-6",
                usage: { input: 200, cacheRead: 0, cacheWrite: 0, output: 20 },
                today: { tokens: 22_000, limit: 1_000_000 },
              },
            ]
          : [
              { type: "sent", hunks: 12, chars: 18_400, model: "claude-opus-5-6", effort: "medium" },
              {
                type: "done",
                cached: false,
                model: "claude-opus-5-6",
                usage: { input: 20_000, cacheRead: 0, cacheWrite: 0, output: 1_000 },
                today: { tokens: 43_000, limit: 1_000_000 },
              },
            ];
      const body = new ReadableStream<Uint8Array>({
        start(ctrl) {
          for (const frame of frames) ctrl.enqueue(encoder.encode(`${JSON.stringify(frame)}\n`));
          ctrl.close();
        },
      });
      return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } });
    });
    const api = createLiveApi("t", fetcher);
    const part = {
      pr: 7,
      path: "src/session.ts",
      contentHash: contentHash("src/session.ts", ["a"], ["b"]),
      occurrence: 0,
    };

    render(
      <DraftsProvider>
        <AskBox
          unitRef={UNIT_REF}
          part={part}
          path={part.path}
          lines={{ start: 1, count: 1 }}
          model={MODEL}
          api={api}
          pendingQuestion={false}
        />
        <GenerateGuide unitRef={UNIT_REF} model={MODEL} hasGuide={false} api={api} onDone={() => {}} />
      </DraftsProvider>,
    );

    expect(screen.getAllByText("Today: 12,400 of 1,000,000 tokens")).toHaveLength(2);

    await user.type(screen.getByRole("textbox", { name: "Your question" }), "Hi{Enter}");
    await waitFor(() => expect(screen.getAllByText("Today: 22,000 of 1,000,000 tokens")).toHaveLength(2));

    await user.click(screen.getByRole("button", { name: "Write a reading guide" }));
    await waitFor(() => expect(screen.getAllByText("Today: 43,000 of 1,000,000 tokens")).toHaveLength(2));
  });
});
