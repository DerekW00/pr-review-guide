import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  contentHash,
  type AskFrame,
  type LineRange,
  type ModelView,
  type PartKey,
} from "@prg/core";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AskBox } from "./ask-box.js";
import { createLiveApi, STREAM_ENDED } from "./live-stream.js";
import { WRITER } from "./views.fixtures.js";

const UNIT_REF = "octo/widgets#7";

const PART_A: PartKey = {
  pr: 7,
  path: "src/session.ts",
  contentHash: contentHash("src/session.ts", ["const ttl = 30;"], ["const ttl = 60;"]),
  occurrence: 0,
};

const PART_B: PartKey = {
  pr: 7,
  path: "src/util.ts",
  contentHash: contentHash("src/util.ts", ["export const max = 5;"], ["export const max = 10;"]),
  occurrence: 0,
};

const LINES_A: LineRange = { start: 12, count: 4 };
const LINES_B: LineRange = { start: 40, count: 1 };

const MODEL: ModelView = {
  writer: WRITER,
  model: "claude-opus-5-6",
  askEffort: "low",
  guideEffort: "medium",
  hunks: 212,
  chars: 48_000,
  maxContextChars: 240_000,
  today: { tokens: 12_400, limit: 1_000_000 },
};

const SENT_1: AskFrame = {
  type: "sent",
  thread: "aaaaaaaaaaaaaaaaaaaaaa",
  turn: 1,
  scope: "unit",
  hunks: 14,
  listedOnly: 198,
  chars: 4200,
  model: "claude-opus-5-6",
  effort: "low",
};

const DONE_1: AskFrame = {
  type: "done",
  end: "complete",
  model: "claude-opus-5-6",
  usage: { input: 14_212, cacheRead: 13_800, cacheWrite: 0, output: 412 },
  today: { tokens: 40_824, limit: 1_000_000 },
};

interface StreamControl {
  push(frame: AskFrame): void;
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

function immediateFetch(responses: readonly (() => Response)[]) {
  let index = 0;
  const requests: unknown[] = [];
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)));
    const next = responses[index++];
    if (!next) throw new Error("unexpected fetch call");
    return next();
  });
  return { fetcher, requests };
}

function ndjsonResponse(frames: readonly AskFrame[]): Response {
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

describe("AskBox", () => {
  it("shows the pre-ask disclosure line with destination, host override, and model", () => {
    const api = createLiveApi("t", vi.fn<typeof fetch>());
    const { rerender } = render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    expect(screen.getByText("Sends the whole unit's code and your question to the Claude API.")).toBeTruthy();
    expect(screen.getByText(/claude-opus-5-6/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("Today:");

    rerender(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={{ ...MODEL, host: "proxy.example.test" }}
        api={api}
        pendingQuestion={false}
      />,
    );

    expect(screen.getByText(/to proxy\.example\.test\./)).toBeTruthy();
  });

  it("streams sent counts, plain text, cites, bad cites, removed notes, model label and no token counts", async () => {
    const user = userEvent.setup();
    const { fetcher, streams } = controlledFetch();
    const api = createLiveApi("tok", fetcher);

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.type(field, "What does ttl change?");
    await user.click(screen.getByRole("button", { name: "Ask" }));

    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Asking the model…");
    expect(document.activeElement).toBe(field);

    const stream = streams[0];
    expect(stream).toBeDefined();
    expect(screen.getByText("Sending your question")).toBeTruthy();
    await act(async () => stream?.push(SENT_1));
    expect(screen.getByText("Reading the code and thinking")).toBeTruthy();

    await act(async () => {
      stream?.push({ type: "text", text: "It shortens ttl with <b>no html</b> " });
      stream?.push({
        type: "cite",
        cite: { pr: 7, path: "src/session.ts", side: "new", line: 12, text: "+const ttl = 30;" },
      });
      stream?.push({ type: "bad_cite", raw: "h99:3" });
      stream?.push({ type: "removed", reason: "holds a verdict word" });
    });

    expect(screen.getByText("Sent the whole unit (14 of 212 hunks)")).toBeTruthy();
    expect(screen.getByText("The paths and line ranges of 198 more hunks were sent, not their code.")).toBeTruthy();
    expect(screen.getByText("Answered by claude-opus-5-6")).toBeTruthy();
    expect(screen.getByText(/It shortens ttl with <b>no html<\/b>/)).toBeTruthy();
    expect(document.querySelector("b")).toBeNull();
    expect(screen.getByText("+const ttl = 30;")).toBeTruthy();
    expect(screen.getByText("#7 src/session.ts, new line 12")).toBeTruthy();
    expect(screen.getByText("h99:3")).toBeTruthy();
    expect(screen.getByText("1 citation could not be checked")).toBeTruthy();
    expect(screen.getByText("One sentence hidden: it holds a verdict word.")).toBeTruthy();
    expect(status.textContent).toBe("Asking the model…");
    expect(screen.getByText("Still writing")).toBeTruthy();

    await act(async () => {
      stream?.push(DONE_1);
      stream?.close();
    });

    await waitFor(() => expect(status.textContent).toBe("Answer complete."));
    expect(document.querySelector(".live-wait")).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d\s*(tokens|characters)/);
  });

  it("keeps follow-ups in one thread and starts a new readable thread on scope or hunk change", async () => {
    const user = userEvent.setup();
    const { fetcher, requests } = immediateFetch([
      () => ndjsonResponse([SENT_1, { type: "text", text: "Answer one." }, DONE_1]),
      () =>
        ndjsonResponse([
          { ...SENT_1, turn: 2 },
          { type: "text", text: "Answer two." },
          DONE_1,
        ]),
      () =>
        ndjsonResponse([
          { ...SENT_1, thread: "bbbbbbbbbbbbbbbbbbbbbb", turn: 1, scope: "file", hunks: 3, listedOnly: 209 },
          { type: "text", text: "File answer." },
          DONE_1,
        ]),
      () =>
        ndjsonResponse([
          { ...SENT_1, thread: "cccccccccccccccccccccc", turn: 1, scope: "file", hunks: 1, listedOnly: 211 },
          { type: "text", text: "Second hunk answer." },
          DONE_1,
        ]),
    ]);
    const api = createLiveApi("t", fetcher);

    const { rerender } = render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.type(field, "First question{Enter}");
    await screen.findByText("Answer one.");

    await user.type(field, "Follow-up question{Enter}");
    await screen.findByText("Answer two.");

    await user.click(screen.getByRole("radio", { name: "This file" }));
    await user.type(field, "File question{Enter}");
    await screen.findByText("File answer.");

    rerender(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_B}
        path={PART_B.path}
        lines={LINES_B}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    await user.type(field, "Other hunk question{Enter}");
    await screen.findByText("Second hunk answer.");

    expect(requests).toEqual([
      { ref: UNIT_REF, thread: null, part: PART_A, scope: "unit", question: "First question", writer: WRITER.choice },
      {
        ref: UNIT_REF,
        thread: "aaaaaaaaaaaaaaaaaaaaaa",
        part: PART_A,
        scope: "unit",
        question: "Follow-up question",
        writer: WRITER.choice,
      },
      { ref: UNIT_REF, thread: null, part: PART_A, scope: "file", question: "File question", writer: WRITER.choice },
      { ref: UNIT_REF, thread: null, part: PART_B, scope: "file", question: "Other hunk question", writer: WRITER.choice },
    ]);

    expect(screen.getByText("Answer one.")).toBeTruthy();
    expect(screen.getByText("Answer two.")).toBeTruthy();
    expect(screen.getByText("File answer.")).toBeTruthy();
    expect(screen.getByText("Second hunk answer.")).toBeTruthy();

    const turns = document.querySelectorAll(".live-turn");
    expect(turns).toHaveLength(4);
    expect(turns[0]?.textContent).toContain("First question");
    expect(turns[3]?.textContent).toContain("Other hunk question");
  });

  it("handles hint frames with the skip button and re-asks after skipping", async () => {
    const user = userEvent.setup();
    const onSkipPending = vi.fn(async () => true);
    const { fetcher, requests } = immediateFetch([
      () =>
        ndjsonResponse([
          SENT_1,
          { type: "hint" },
          { type: "text", text: "Check line 12 first." },
          DONE_1,
        ]),
      () =>
        ndjsonResponse([
          { ...SENT_1, turn: 2 },
          { type: "text", text: "It halves the timeout." },
          DONE_1,
        ]),
    ]);
    const api = createLiveApi("t", fetcher);

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={true}
        onSkipPending={onSkipPending}
      />,
    );

    expect(screen.getByText(/You may get a hint/)).toBeTruthy();

    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.type(field, "What does ttl do?{Enter}");
    await screen.findByText("Check line 12 first.");

    const skipBtn = screen.getByRole("button", { name: "Skip question and ask again" });
    await user.click(skipBtn);

    await screen.findByText("It halves the timeout.");
    expect(onSkipPending).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(2);
    expect(requests[1]).toMatchObject({ question: "What does ttl do?" });
  });

  it("stops an active stream, marks it not part of the thread, and focuses the field", async () => {
    const user = userEvent.setup();
    const { fetcher, requests, streams } = controlledFetch();
    const api = createLiveApi("t", fetcher);

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.type(field, "Explain this{Enter}");

    await act(async () => {
      streams[0]?.push(SENT_1);
      streams[0]?.push({ type: "text", text: "Partial explanation" });
    });

    await screen.findByText("Partial explanation");
    await user.click(screen.getByRole("button", { name: "Stop" }));

    await screen.findByText("Stopped, not part of the thread");
    expect(requests[0]?.signal?.aborted).toBe(true);
    expect(document.activeElement).toBe(field);
    expect(screen.getByRole("status").textContent).toBe("Stopped, not part of the thread.");

    await user.type(field, "Ask again{Enter}");
    expect(requests[1]?.body).toMatchObject({ thread: null, question: "Ask again" });
  });

  it("drops shown text on model_refused and keeps the typed question in memory only", async () => {
    const user = userEvent.setup();
    const { fetcher, streams } = controlledFetch();
    const api = createLiveApi("t", fetcher);
    const setItem = vi.spyOn(Storage.prototype, "setItem");

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your question" });
    await user.type(field, "Refused prompt{Enter}");

    await act(async () => {
      streams[0]?.push(SENT_1);
      streams[0]?.push({ type: "text", text: "Text that must vanish" });
    });
    await screen.findByText("Text that must vanish");

    await act(async () => {
      streams[0]?.push({
        type: "error",
        code: "model_refused",
        error: "The model declined to answer.",
        usage: { input: 500, cacheRead: 0, cacheWrite: 0, output: null },
        today: { tokens: 12_900, limit: 1_000_000 },
      });
      streams[0]?.close();
    });

    await screen.findByText("The model declined to answer.", { selector: ".live-error-text" });
    expect(screen.queryByText("Text that must vanish")).toBeNull();
    expect(field.value).toBe("Refused prompt");
    expect(screen.getByRole("status").textContent).toBe("The model declined to answer.");
    expect(document.body.textContent).not.toMatch(/\d\s*(tokens|characters)/);
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });

  it("keeps the typed question on HTTP failure and resets thread on thread_ended", async () => {
    const user = userEvent.setup();
    const { fetcher, requests } = immediateFetch([
      () => ndjsonResponse([SENT_1, { type: "text", text: "First." }, DONE_1]),
      () =>
        new Response(
          JSON.stringify({ code: "thread_ended", error: "This thread has ended. Ask again to start a new one." }),
          { status: 409 },
        ),
      () => ndjsonResponse([SENT_1, { type: "text", text: "Fresh start." }, DONE_1]),
    ]);
    const api = createLiveApi("t", fetcher);

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your question" });
    await user.type(field, "Turn 1{Enter}");
    await screen.findByText("First.");

    await user.type(field, "Turn 2{Enter}");
    await screen.findByText("This thread has ended. Ask again to start a new one.", { selector: ".live-error-text" });
    expect(field.value).toBe("Turn 2");

    await user.click(screen.getByRole("button", { name: "Ask" }));
    await screen.findByText("Fresh start.");
    expect(requests[2]).toMatchObject({ thread: null, question: "Turn 2" });
  });

  it("keeps the typed question when the stream ends early without done or error", async () => {
    const user = userEvent.setup();
    const { fetcher } = immediateFetch([() => ndjsonResponse([SENT_1, { type: "text", text: "Cut" }])]);
    const api = createLiveApi("t", fetcher);

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your question" });
    await user.type(field, "Retry me{Enter}");
    await screen.findByText(STREAM_ENDED, { selector: ".live-error-text" });
    expect(field.value).toBe("Retry me");
  });

  it("supports Shift+Enter for a newline, Enter to submit, and blocks page single-key shortcuts", async () => {
    const user = userEvent.setup();
    const parentKeyDown = vi.fn();
    const windowKeyDown = vi.fn();
    window.addEventListener("keydown", windowKeyDown);

    const { fetcher, requests } = immediateFetch([
      () => ndjsonResponse([SENT_1, { type: "text", text: "Got two lines." }, DONE_1]),
    ]);
    const api = createLiveApi("t", fetcher);

    try {
      render(
        <div onKeyDown={parentKeyDown}>
          <AskBox
            unitRef={UNIT_REF}
            part={PART_A}
            path={PART_A.path}
            lines={LINES_A}
            model={MODEL}
            api={api}
            pendingQuestion={false}
          />
        </div>,
      );

      const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your question" });
      await user.click(field);
      await user.keyboard("jk1234no?{Shift>}{Enter}{/Shift}second line");
      expect(field.value).toBe("jk1234no?\nsecond line");
      expect(requests).toHaveLength(0);
      expect(parentKeyDown).not.toHaveBeenCalled();
      expect(windowKeyDown).not.toHaveBeenCalled();

      await user.keyboard("{Enter}");
      await screen.findByText("Got two lines.");
      expect(requests).toEqual([
        {
          ref: UNIT_REF,
          thread: null,
          part: PART_A,
          scope: "unit",
          question: "jk1234no?\nsecond line",
          writer: WRITER.choice,
        },
      ]);
      expect(parentKeyDown).not.toHaveBeenCalled();
      expect(windowKeyDown).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", windowKeyDown);
    }
  });

  it("shows the sent frame host with bidi escapes when present", async () => {
    const user = userEvent.setup();
    const { fetcher } = immediateFetch([
      () =>
        ndjsonResponse([
          { ...SENT_1, host: "proxy.example.test\u202E" },
          { type: "text", text: "Done." },
          DONE_1,
        ]),
    ]);
    const api = createLiveApi("t", fetcher);

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    await user.type(screen.getByRole("textbox", { name: "Your question" }), "Where did this go?{Enter}");
    expect(await screen.findByText("Sent the whole unit (14 of 212 hunks) to proxy.example.test\\u202E")).toBeTruthy();
    expect(document.body.innerHTML).not.toContain("\u202E");
  });

  it("shows the quiet memory-only line, swaps Ask and Stop in one slot, and keeps the box head to two lines", async () => {
    const user = userEvent.setup();
    const { fetcher, streams } = controlledFetch();
    const api = createLiveApi("t", fetcher);

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
        onClose={() => {}}
      />,
    );

    const liveCss = readFileSync(resolve(import.meta.dirname, "live.css"), "utf8");
    const headRowRule = /\.live-ask-head-row \{([^}]*)\}/.exec(liveCss)?.[1] ?? "";
    const targetRule = /\.live-target \{([^}]*)\}/.exec(liveCss)?.[1] ?? "";
    expect(headRowRule).toContain("flex-wrap: nowrap;");
    expect(targetRule).toContain("white-space: nowrap;");
    expect(targetRule).toContain("text-overflow: ellipsis;");

    expect(screen.getByText("Answers disappear when you reload.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ask" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();

    await user.type(screen.getByRole("textbox", { name: "Your question" }), "Why?{Enter}");
    expect(screen.queryByRole("button", { name: "Ask" })).toBeNull();
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();

    await act(async () => {
      streams[0]?.push(SENT_1);
      streams[0]?.push(DONE_1);
      streams[0]?.close();
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Ask" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("shows the real narrowed scope, listedOnly disclosure, and continues the thread that was narrowed", async () => {
    const user = userEvent.setup();
    const { fetcher, requests } = immediateFetch([
      () =>
        ndjsonResponse([
          {
            type: "sent",
            thread: "narrowedthread11111111",
            turn: 1,
            scope: "file",
            hunks: 3,
            listedOnly: 18,
            chars: 2100,
            model: "claude-opus-5-6",
            effort: "low",
          },
          { type: "text", text: "Only file sent." },
          DONE_1,
        ]),
      () =>
        ndjsonResponse([
          {
            type: "sent",
            thread: "narrowedthread11111111",
            turn: 2,
            scope: "file",
            hunks: 3,
            listedOnly: 18,
            chars: 2100,
            model: "claude-opus-5-6",
            effort: "low",
          },
          { type: "text", text: "The file again." },
          DONE_1,
        ]),
    ]);
    const api = createLiveApi("t", fetcher);

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    await user.click(screen.getByRole("radio", { name: "The whole unit" }));
    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.type(field, "How does the unit connect?{Enter}");

    await screen.findByText("Only file sent.");
    expect(
      screen.getByText("Sent this file only (3 of 21 hunks). The whole unit is too large for one question."),
    ).toBeTruthy();
    expect(screen.getByText("The paths and line ranges of 18 more hunks were sent, not their code.")).toBeTruthy();

    await user.type(field, "And after that{Enter}");
    await screen.findByText("The file again.");

    expect(requests).toEqual([
      { ref: UNIT_REF, thread: null, part: PART_A, scope: "unit", question: "How does the unit connect?", writer: WRITER.choice },
      { ref: UNIT_REF, thread: "narrowedthread11111111", part: PART_A, scope: "unit", question: "And after that", writer: WRITER.choice },
    ]);
    expect(document.querySelectorAll(".live-thread")).toHaveLength(1);
  });

  it("says hidden sentence, unresolved cite, and follow-up resend once in the first line", async () => {
    const user = userEvent.setup();
    const { fetcher } = immediateFetch([
      () =>
        ndjsonResponse([
          SENT_1,
          { type: "text", text: "First answer. " },
          { type: "bad_cite", raw: "h99:3" },
          { type: "removed", reason: "holds a verdict word" },
          DONE_1,
        ]),
    ]);
    const api = createLiveApi("t", fetcher);

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    expect(screen.queryByText(/earlier questions and full answers/i)).toBeNull();

    await user.type(screen.getByRole("textbox", { name: "Your question" }), "Check it{Enter}");
    await screen.findByText("One sentence hidden: it holds a verdict word.");
    expect(screen.getByText("h99:3")).toBeTruthy();
    expect(screen.getAllByText(/earlier questions and full answers/i)).toHaveLength(1);
  });

  it("renders backticks as code text, inline cite chips calling onShowLine, and deduplicated cited lines below the paragraph", async () => {
    const user = userEvent.setup();
    const shown: unknown[] = [];
    const citeA = { pr: 7, path: "src/adapter.ts", side: "new" as const, line: 16, text: "+const ttl = 30;" };
    const citeB = { pr: 7, path: "src/session.ts", side: "old" as const, line: 12, text: "-const ttl = 60;" };
    const { fetcher } = immediateFetch([
      () =>
        ndjsonResponse([
          SENT_1,
          { type: "text", text: "Calls `setTtl(<b>30</b>)` at " },
          { type: "cite", cite: citeA },
          { type: "text", text: " and repeats " },
          { type: "cite", cite: citeA },
          { type: "text", text: ".\n\nSecond paragraph cites " },
          { type: "cite", cite: citeB },
          { type: "text", text: "." },
          DONE_1,
        ]),
    ]);
    const api = createLiveApi("t", fetcher);

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
        onShowLine={(cite) => () => shown.push(cite)}
      />,
    );

    await user.type(screen.getByRole("textbox", { name: "Your question" }), "Show lines{Enter}");
    await screen.findByText("setTtl(<b>30</b>)");

    const inlineCode = screen.getByText("setTtl(<b>30</b>)");
    expect(inlineCode.tagName).toBe("CODE");
    expect(document.querySelector("b")).toBeNull();

    const chips = screen.getAllByRole("button", { name: "adapter.ts:16" });
    expect(chips).toHaveLength(2);
    expect(screen.getAllByText("+const ttl = 30;")).toHaveLength(1);
    expect(screen.getAllByText("-const ttl = 60;")).toHaveLength(1);

    await user.click(chips[0]!);
    expect(shown).toEqual([citeA]);

    await user.click(screen.getByRole("button", { name: "session.ts:12" }));
    expect(shown).toEqual([citeA, citeB]);
  });

  it("does not move focus or scroll when sent arrives while focus is outside the question field", async () => {
    const user = userEvent.setup();
    const { fetcher, streams } = controlledFetch();
    const api = createLiveApi("t", fetcher);

    render(
      <div>
        <button type="button">Outside target</button>
        <AskBox
          unitRef={UNIT_REF}
          part={PART_A}
          path={PART_A.path}
          lines={LINES_A}
          model={MODEL}
          api={api}
          pendingQuestion={false}
          layout="wide"
        />
      </div>,
    );

    const outside = screen.getByRole("button", { name: "Outside target" });
    const field = screen.getByRole("textbox", { name: "Your question" });
    const scrollSpy = vi.spyOn(field, "scrollIntoView");

    await user.type(field, "Explain{Enter}");
    outside.focus();
    expect(document.activeElement).toBe(outside);

    await act(async () => {
      streams[0]?.push(SENT_1);
      streams[0]?.push({ type: "text", text: "Answer." });
    });

    await screen.findByText("Answer.");
    expect(document.activeElement).toBe(outside);
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  it("keeps focus in the question field when sent arrives while focus was in that field", async () => {
    const user = userEvent.setup();
    const { fetcher, streams } = controlledFetch();
    const api = createLiveApi("t", fetcher);

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
        layout="wide"
      />,
    );

    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.type(field, "Explain{Enter}");
    expect(document.activeElement).toBe(field);

    await act(async () => {
      streams[0]?.push(SENT_1);
      streams[0]?.push({ type: "text", text: "Kept focus." });
    });

    await screen.findByText("Kept focus.");
    expect(document.activeElement).toBe(field);
  });

  it("shows a truthful pre-ask disclosure line that follows scope, includes open question when present, and stays visible after the first answer", async () => {
    const user = userEvent.setup();
    const { fetcher } = immediateFetch([
      () => ndjsonResponse([SENT_1, { type: "text", text: "First reply." }, DONE_1]),
    ]);
    const api = createLiveApi("t", fetcher);

    const { rerender } = render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    const line = () => screen.getByText(/^Sends .* code and your question to the Claude API\.$/);
    const rest = () => screen.getByText("What else is sent").closest("details");
    expect(rest()?.open).toBe(false);
    expect(rest()?.textContent).toContain("The record keeps only that you asked.");
    expect(line().textContent).toContain("the whole unit's code");
    expect(rest()?.textContent).toContain("PR description");

    await user.click(screen.getByRole("radio", { name: "This hunk" }));
    expect(line().textContent).toContain("this hunk's code");
    expect(rest()?.textContent).not.toContain("PR description");
    expect(rest()?.textContent).toContain("paths and line ranges of the unit's other hunks");
    expect(rest()?.textContent).toContain("files that were not checked");
    expect(rest()?.textContent).not.toContain("open question");

    await user.click(screen.getByRole("radio", { name: "This file" }));
    expect(line().textContent).toContain("this file's code");
    expect(rest()?.textContent).toContain("paths and line ranges of the unit's other hunks");

    await user.click(screen.getByRole("radio", { name: "The whole unit" }));
    expect(line().textContent).toContain("the whole unit's code");

    rerender(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={true}
      />,
    );
    expect(rest()?.textContent).toContain("the tool's open question");

    await user.click(screen.getByRole("radio", { name: "This hunk" }));
    await user.type(screen.getByRole("textbox", { name: "Your question" }), "First question{Enter}");
    await screen.findByText("First reply.");

    expect(line().textContent).toContain("this hunk's code");
    expect(rest()?.textContent).toContain("The record keeps only that you asked.");

    await user.click(screen.getByRole("radio", { name: "This file" }));
    expect(line().textContent).toContain("this file's code");
  });

  it("never shows the asked scope in a thread header before sent arrives, and shows only the sent scope", async () => {
    const user = userEvent.setup();
    const { fetcher, streams } = controlledFetch();
    const api = createLiveApi("t", fetcher);

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
      />,
    );

    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.click(screen.getByRole("radio", { name: "This hunk" }));
    await user.type(field, "First{Enter}");
    await act(async () => {
      streams[0]?.push({ ...SENT_1, scope: "hunk" });
      streams[0]?.push({ type: "text", text: "One." });
      streams[0]?.push(DONE_1);
      streams[0]?.close();
    });
    await screen.findByText("One.");

    await user.click(screen.getByRole("radio", { name: "The whole unit" }));
    await user.type(field, "Second{Enter}");

    const headsBeforeSent = [...document.querySelectorAll(".live-thread-head")].map((el) => el.textContent ?? "");
    expect(headsBeforeSent).toHaveLength(2);
    expect(headsBeforeSent[0]).toContain("This hunk");
    expect(headsBeforeSent[1]).not.toContain("The whole unit");

    await act(async () => {
      streams[1]?.push({
        ...SENT_1,
        thread: "bbbbbbbbbbbbbbbbbbbbbb",
        scope: "file",
        hunks: 3,
        listedOnly: 209,
      });
      streams[1]?.push({ type: "text", text: "Two." });
      streams[1]?.push(DONE_1);
      streams[1]?.close();
    });
    await screen.findByText("Two.");

    const headsAfterSent = [...document.querySelectorAll(".live-thread-head")].map((el) => el.textContent ?? "");
    expect(headsAfterSent[1]).toContain("This file");
    expect(headsAfterSent[1]).not.toContain("The whole unit");
  });

  it("gives disabled Ask readable contrast without extra opacity, shows the empty-question hint, and styles Close as a control", async () => {
    const user = userEvent.setup();
    const api = createLiveApi("t", vi.fn<typeof fetch>());

    render(
      <AskBox
        unitRef={UNIT_REF}
        part={PART_A}
        path={PART_A.path}
        lines={LINES_A}
        model={MODEL}
        api={api}
        pendingQuestion={false}
        onClose={() => {}}
      />,
    );

    const liveCss = readFileSync(resolve(import.meta.dirname, "live.css"), "utf8");
    expect(liveCss).not.toContain("opacity: 0.45");

    const askBtn = screen.getByRole<HTMLButtonElement>("button", { name: "Ask" });
    expect(askBtn.disabled).toBe(true);
    const hint = screen.getByText("Write a question first.");
    expect(hint.id).not.toBe("");
    expect(askBtn.getAttribute("aria-describedby")).toBe(hint.id);

    const closeBtn = screen.getByRole("button", { name: "Close" });
    expect(closeBtn.className).toContain("btn-quiet");
    expect(closeBtn.className).not.toContain("btn-ghost");

    await user.type(screen.getByRole("textbox", { name: "Your question" }), "Why?");
    expect(askBtn.disabled).toBe(false);
    expect(screen.queryByText("Write a question first.")).toBeNull();
  });
});
