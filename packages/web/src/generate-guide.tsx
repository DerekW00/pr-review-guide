import {
  MODEL_LABEL,
  showBidi,
  type ModelError,
  type ModelView,
  type TokenUsage,
} from "@prg/core";
import { useEffect, useId, useRef, useState } from "react";
import { useSharedToday } from "./drafts.js";
import {
  formatCount,
  formatDayUsage,
  formatHunks,
  formatPreGuidePrefix,
  formatTokenUsage,
} from "./live-format.js";
import type { LiveApi } from "./live-stream.js";
import "./live.css";

export interface GenerateGuideProps {
  readonly unitRef: string;
  readonly model: ModelView;
  readonly hasGuide: boolean;
  readonly api: LiveApi;
  readonly onDone: () => Promise<void> | void;
  readonly onAnnounce?: ((text: string) => void) | undefined;
}

type GuidePhase = "starting" | "sent" | "writing" | "checking" | "retrying";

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

function progressText(phase: GuidePhase, chars: number, sent: SentGuideInfo | null): string {
  switch (phase) {
    case "starting":
      return "Starting…";
    case "sent":
      return sent
        ? `Sent ${formatHunks(sent.hunks)} (${formatCount(sent.chars)} characters) to ${showBidi(sent.model)}${sent.host === undefined ? "" : ` at ${showBidi(sent.host)}`}…`
        : "Starting…";
    case "writing":
      return chars > 0 ? `Writing the guide (${formatCount(chars)} characters)…` : "Writing the guide…";
    case "checking":
      return "Checking the guide…";
    case "retrying":
      return "Trying once more…";
  }
}

export function GenerateGuide({ unitRef, model, hasGuide, api, onDone, onAnnounce }: GenerateGuideProps) {
  const headingId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const focusTriggerRef = useRef(false);
  const mountedRef = useRef(true);

  const [today, recordToday] = useSharedToday(model.today);
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<GuidePhase | null>(null);
  const [writtenChars, setWrittenChars] = useState(0);
  const [sentInfo, setSentInfo] = useState<SentGuideInfo | null>(null);
  const [stopped, setStopped] = useState(false);
  const [result, setResult] = useState<GuideResult | null>(null);
  const [failure, setFailure] = useState<{
    readonly error: ModelError;
    readonly usage: TokenUsage | null;
  } | null>(null);
  const [announcement, setAnnouncementState] = useState("");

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

  async function start() {
    if (running) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setRunning(true);
    setPhase("starting");
    setWrittenChars(0);
    setSentInfo(null);
    setStopped(false);
    setResult(null);
    setFailure(null);
    announce("Writing a reading guide…");

    let finished = false;
    let shouldNotify = false;

    try {
      for await (const frame of api.guide({ ref: unitRef, regenerate: hasGuide }, controller.signal)) {
        if (!mountedRef.current || controller.signal.aborted) break;
        switch (frame.type) {
          case "sent":
            setSentInfo({
              hunks: frame.hunks,
              chars: frame.chars,
              model: frame.model,
              ...(frame.host === undefined ? {} : { host: frame.host }),
            });
            setPhase("sent");
            break;
          case "progress":
            setPhase(frame.phase);
            setWrittenChars(frame.chars);
            break;
          case "done":
            finished = true;
            shouldNotify = true;
            recordToday(frame.today);
            setResult({
              cached: frame.cached,
              model: frame.model,
              usage: frame.usage,
            });
            setPhase(null);
            announce("Reading guide ready.");
            break;
          case "error": {
            finished = true;
            const nextError: ModelError = {
              code: frame.code,
              error: frame.error,
              ...(frame.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: frame.retryAfterSeconds }),
              ...(frame.problems === undefined ? {} : { problems: frame.problems }),
            };
            setFailure({ error: nextError, usage: frame.usage });
            setPhase(null);
            announce(frame.error);
            break;
          }
        }
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
      if (mountedRef.current) {
        if (controller.signal.aborted && !finished) {
          setStopped(true);
          setPhase(null);
          announce("Stopped.");
        }
        setRunning(false);
      }
    }

    if (shouldNotify && mountedRef.current) {
      try {
        await onDone();
      } catch (error) {
        if (mountedRef.current) {
          const message = error instanceof Error ? error.message : String(error);
          setFailure({ error: { code: "api_error", error: message }, usage: null });
          announce(message);
        }
      }
    }
  }

  function handleStop() {
    focusTriggerRef.current = true;
    controllerRef.current?.abort();
  }

  const buttonLabel = hasGuide ? "Write it again" : "Write a reading guide";

  return (
    <section className="live-guide" aria-labelledby={headingId}>
      <h3 id={headingId} className="live-heading">
        Reading guide
      </h3>

      <p className="live-meta">
        {formatPreGuidePrefix(model)} · <span>{formatDayUsage(today)}</span>
      </p>

      <div className="live-actions">
        <button
          ref={triggerRef}
          type="button"
          className="live-btn live-btn-primary"
          disabled={running}
          onClick={() => void start()}
        >
          {buttonLabel}
        </button>
        {running && (
          <button type="button" className="live-btn" onClick={handleStop}>
            Stop
          </button>
        )}
      </div>

      {running && phase !== null && <p className="live-progress">{progressText(phase, writtenChars, sentInfo)}</p>}
      {running && phase !== null && phase !== "sent" && sentInfo?.host !== undefined && (
        <p className="live-meta">{`Sent to ${showBidi(sentInfo.host)}`}</p>
      )}

      {stopped && <p className="live-stopped">Stopped.</p>}

      {result && (
        <div className="live-guide-result">
          {result.cached ? (
            <p className="live-meta">Used the stored guide (no API call).</p>
          ) : (
            <p className="live-answer-head">
              <span className="live-model-label">
                {result.model ? `${MODEL_LABEL} (${showBidi(result.model)})` : MODEL_LABEL}
              </span>
              {sentInfo?.host !== undefined && (
                <span className="live-sent">{`Sent to ${showBidi(sentInfo.host)}`}</span>
              )}
            </p>
          )}
          {result.usage && <p className="live-usage">{formatTokenUsage(result.usage)}</p>}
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

      {!onAnnounce && (
        <p className="live-sr-only" role="status" aria-live="polite" aria-atomic="true">
          {announcement}
        </p>
      )}
    </section>
  );
}
