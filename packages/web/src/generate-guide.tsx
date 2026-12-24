import {
  MODEL_LABEL,
  showBidi,
  type GuidePhase,
  type ModelError,
  type ModelView,
  type TokenUsage,
} from "@prg/core";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useSharedToday } from "./drafts.js";
import {
  formatCount,
  formatDayUsage,
  formatHunks,
  formatPreGuidePrefix,
  formatTokenUsage,
} from "./live-format.js";
import { STREAM_ENDED, type LiveApi } from "./live-stream.js";
import { keepStopped, readStopped } from "./stopped-guides.js";
import "./live.css";

type RunPhase = "starting" | "sent" | GuidePhase;

const NOT_STOPPED = "prg did not answer to Stop. The guide may still be written.";

interface SentGuideInfo {
  readonly hunks: number;
  readonly chars: number;
  readonly model: string;
  readonly host?: string;
}

interface GuideResult {
  readonly cached: boolean;
  readonly model: string | null;
  readonly usage: TokenUsage | null;
}

function progressText(phase: RunPhase, chars: number, sent: SentGuideInfo | null): string {
  switch (phase) {
    case "starting":
      return "Starting…";
    case "sent":
      return sent
        ? `Sent ${formatHunks(sent.hunks)} (${formatCount(sent.chars)} characters) to ${showBidi(sent.model)}${sent.host === undefined ? "" : ` at ${showBidi(sent.host)}`}…`
        : "Starting…";
    case "waiting":
      return "Waiting for the guide of another unit…";
    case "writing":
      return chars > 0 ? `Writing the guide (${formatCount(chars)} characters)…` : "Writing the guide…";
    case "checking":
      return "Checking the guide…";
    case "retrying":
      return "Trying once more…";
  }
}

type GuideOutcome =
  | { readonly kind: "stopped" }
  | { readonly kind: "written"; readonly result: GuideResult; readonly sent: SentGuideInfo | null }
  | { readonly kind: "failed"; readonly error: ModelError; readonly usage: TokenUsage | null };

interface GuideRuns {
  readonly outcomes: ReadonlyMap<string, GuideOutcome>;
  readonly has: (run: string) => boolean;
  readonly settle: (run: string, outcome: GuideOutcome | null) => void;
}

const GuideRunsContext = createContext<GuideRuns | null>(null);

function useGuideRuns(): GuideRuns {
  const [outcomes, setOutcomes] = useState<ReadonlyMap<string, GuideOutcome>>(
    () => new Map(readStopped().map((run) => [run, { kind: "stopped" }])),
  );
  const outcomesRef = useRef(outcomes);
  const has = useCallback((run: string) => outcomesRef.current.has(run), []);
  const settle = useCallback((run: string, outcome: GuideOutcome | null) => {
    const next = new Map(outcomesRef.current);
    if (outcome === null) next.delete(run);
    else next.set(run, outcome);
    outcomesRef.current = next;
    keepStopped(run, outcome?.kind === "stopped");
    setOutcomes(next);
  }, []);
  return useMemo(() => ({ outcomes, has, settle }), [outcomes, has, settle]);
}

export function GuideRunsProvider({ children }: { readonly children: ReactNode }) {
  return <GuideRunsContext value={useGuideRuns()}>{children}</GuideRunsContext>;
}

export interface GuideWriterOptions {
  readonly unitRef: string;
  readonly run: string;
  readonly auto: boolean;
  readonly model: ModelView | undefined;
  readonly hasGuide: boolean;
  readonly api: LiveApi | null;
  readonly onDone: () => Promise<void> | void;
  readonly onAnnounce?: ((text: string) => void) | undefined;
}

export interface GuideWriter {
  readonly running: boolean;
  readonly progress: string | null;
  readonly sentHost: string | undefined;
  readonly outcome: GuideOutcome | null;
  readonly today: string;
  readonly announcement: string | null;
  readonly triggerRef: RefObject<HTMLButtonElement | null>;
  readonly start: () => void;
  readonly stop: () => void;
}

export function useGuideWriter({
  unitRef,
  run,
  auto,
  model,
  hasGuide,
  api,
  onDone,
  onAnnounce,
}: GuideWriterOptions): GuideWriter {
  const sharedRuns = useContext(GuideRunsContext);
  const ownRuns = useGuideRuns();
  const { outcomes, has, settle } = sharedRuns ?? ownRuns;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const writingRef = useRef<Promise<void>>(Promise.resolve());
  const stoppingRef = useRef<Promise<void> | null>(null);
  const focusTriggerRef = useRef(false);
  const mountedRef = useRef(true);

  const [today, recordToday] = useSharedToday(model?.today);
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<RunPhase>("starting");
  const [writtenChars, setWrittenChars] = useState(0);
  const [sentInfo, setSentInfo] = useState<SentGuideInfo | null>(null);
  const [announcement, setAnnouncementState] = useState("");
  const canWrite = model !== undefined && api !== null;

  function announce(text: string) {
    setAnnouncementState(text);
    onAnnounce?.(text);
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!running && focusTriggerRef.current) {
      focusTriggerRef.current = false;
      triggerRef.current?.focus();
    }
  }, [running]);

  function stop() {
    const controller = controllerRef.current;
    if (!controller) return;
    controller.abort();
    const ending = writingRef.current;
    const stopping = api?.stopGuide(unitRef).catch(async () => {
      await ending;
      if (!mountedRef.current || controllerRef.current) return;
      settle(run, { kind: "failed", error: { code: "network", error: NOT_STOPPED }, usage: null });
      announce(NOT_STOPPED);
    });
    stoppingRef.current = stopping ?? null;
    void stopping?.finally(() => {
      if (stoppingRef.current === stopping) stoppingRef.current = null;
    });
  }

  const stopRef = useRef(stop);
  stopRef.current = stop;

  useEffect(() => {
    if (!canWrite) stopRef.current();
  }, [canWrite]);

  async function write(automatic: boolean) {
    if (controllerRef.current || !api || !model) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setRunning(true);
    setPhase("starting");
    setWrittenChars(0);
    setSentInfo(null);
    settle(run, null);
    announce("Writing a reading guide…");

    let sent: SentGuideInfo | null = null;
    let outcome: GuideOutcome | null = null;
    let words = STREAM_ENDED;

    const request = { ref: unitRef, regenerate: hasGuide, ...(automatic ? { automatic } : {}) };
    try {
      if (stoppingRef.current) await stoppingRef.current;
      for await (const frame of api.guide(request, controller.signal)) {
        if (!mountedRef.current || controller.signal.aborted) break;
        switch (frame.type) {
          case "sent":
            sent = {
              hunks: frame.hunks,
              chars: frame.chars,
              model: frame.model,
              ...(frame.host === undefined ? {} : { host: frame.host }),
            };
            setSentInfo(sent);
            setPhase("sent");
            break;
          case "progress":
            setPhase(frame.phase);
            setWrittenChars(frame.chars);
            break;
          case "done":
            recordToday(frame.today);
            outcome = {
              kind: "written",
              result: { cached: frame.cached, model: frame.model, usage: frame.usage },
              sent,
            };
            words = "Reading guide ready.";
            break;
          case "stopped":
            outcome = { kind: "stopped" };
            words = "Stopped.";
            break;
          case "error":
            if (frame.today) recordToday(frame.today);
            outcome = {
              kind: "failed",
              error: {
                code: frame.code,
                error: frame.error,
                ...(frame.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: frame.retryAfterSeconds }),
                ...(frame.problems === undefined ? {} : { problems: frame.problems }),
              },
              usage: frame.usage,
            };
            words = frame.error;
            break;
        }
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
      if (mountedRef.current) {
        if (outcome === null && controller.signal.aborted) {
          outcome = { kind: "stopped" };
          words = "Stopped.";
        }
        settle(run, outcome ?? { kind: "failed", error: { code: "network", error: STREAM_ENDED }, usage: null });
        announce(words);
        setRunning(false);
      }
    }

    if (outcome?.kind !== "written" || !mountedRef.current) return;
    try {
      await onDone();
    } catch (error) {
      if (!mountedRef.current) return;
      const message = error instanceof Error ? error.message : String(error);
      settle(run, { kind: "failed", error: { code: "api_error", error: message }, usage: null });
      announce(message);
    }
  }

  function start(automatic: boolean) {
    if (!controllerRef.current) writingRef.current = write(automatic);
  }

  const startRef = useRef(start);
  startRef.current = start;
  const startsItself = auto && canWrite;

  useEffect(() => {
    if (!startsItself || has(run)) return;
    let dropped = false;
    queueMicrotask(() => {
      if (!dropped) startRef.current(true);
    });
    return () => {
      dropped = true;
    };
  }, [has, run, startsItself]);

  return {
    running,
    progress: running ? progressText(phase, writtenChars, sentInfo) : null,
    sentHost: running && phase !== "sent" ? sentInfo?.host : undefined,
    outcome: outcomes.get(run) ?? null,
    today: formatDayUsage(today),
    announcement: onAnnounce ? null : announcement,
    triggerRef,
    start: () => start(false),
    stop: () => {
      focusTriggerRef.current = true;
      stop();
    },
  };
}

interface GuideWriterPanelProps {
  readonly writer: GuideWriter;
  readonly model: ModelView;
  readonly hasGuide: boolean;
  readonly children?: ReactNode;
}

export function GuideWriterPanel({ writer, model, hasGuide, children }: GuideWriterPanelProps) {
  const headingId = useId();
  const { running, outcome } = writer;
  const written = outcome?.kind === "written" ? outcome : null;
  const failure = outcome?.kind === "failed" ? outcome : null;
  const buttonLabel = hasGuide ? "Write it again" : "Write a reading guide";

  return (
    <section className="live-guide" aria-labelledby={headingId}>
      <h3 id={headingId} className="live-heading">
        Reading guide
      </h3>
      {children}

      <p className="live-meta">
        {formatPreGuidePrefix(model)} · <span>{writer.today}</span>
      </p>

      <div className="live-actions">
        <button
          ref={writer.triggerRef}
          type="button"
          className="live-btn live-btn-primary"
          disabled={running}
          onClick={writer.start}
        >
          {buttonLabel}
        </button>
        {running && (
          <button type="button" className="live-btn" onClick={writer.stop}>
            Stop
          </button>
        )}
      </div>

      {writer.progress !== null && <p className="live-progress">{writer.progress}</p>}
      {writer.sentHost !== undefined && <p className="live-meta">{`Sent to ${showBidi(writer.sentHost)}`}</p>}

      {outcome?.kind === "stopped" && <p className="live-stopped">Stopped.</p>}

      {written && (
        <div className="live-guide-result">
          {written.result.cached ? (
            <p className="live-meta">Used the stored guide (no model call).</p>
          ) : (
            <p className="live-answer-head">
              <span className="live-model-label">
                {written.result.model ? `${MODEL_LABEL} (${showBidi(written.result.model)})` : MODEL_LABEL}
              </span>
              {written.sent?.host !== undefined && (
                <span className="live-sent">{`Sent to ${showBidi(written.sent.host)}`}</span>
              )}
            </p>
          )}
          {written.result.usage && <p className="live-usage">{formatTokenUsage(written.result.usage)}</p>}
        </div>
      )}

      {failure && (
        <div className="live-error">
          <p className="live-error-text">{showBidi(failure.error.error)}</p>
          {failure.error.retryAfterSeconds !== undefined && (
            <p className="live-error-meta">
              {`Try again in ${formatCount(failure.error.retryAfterSeconds)} seconds.`}
            </p>
          )}
          {failure.error.problems && failure.error.problems.length > 0 && (
            <ul className="live-problems">
              {failure.error.problems.map((problem, index) => (
                <li key={index}>{showBidi(problem)}</li>
              ))}
            </ul>
          )}
          {failure.usage && <p className="live-usage">{formatTokenUsage(failure.usage)}</p>}
        </div>
      )}

      {writer.announcement !== null && (
        <p className="live-sr-only" role="status" aria-live="polite" aria-atomic="true">
          {writer.announcement}
        </p>
      )}
    </section>
  );
}
