import {
  ASK_LIMITS,
  showBidi,
  type AskScope,
  type CiteView,
  type LineRange,
  type ModelView,
  type PartKey,
} from "@prg/core";
import { useCallback, useContext, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { CiteChip, type CiteTarget } from "./cite-chip.js";
import {
  formatCitePlace,
  formatCount,
  formatLines,
  formatListedOnlyLine,
  formatPreAsk,
  formatRemovedReason,
  formatSentLine,
  splitBackticks,
} from "./live-format.js";
import type { LiveApi } from "./live-stream.js";
import { hunkId } from "./parts.js";
import { SkipQuestion } from "./skip-question.js";
import { useKeptCaret } from "./typing-guard.js";
import { useAsk, type AnswerPart, type AskThread, type AskTurn, type SkipPending, type UseAskState } from "./use-ask.js";
import { WriterContext, WriterLine } from "./writer-line.js";
import "./live.css";

const SCOPE_OPTIONS: readonly { readonly value: AskScope; readonly label: string }[] = [
  { value: "hunk", label: "This hunk" },
  { value: "file", label: "This file" },
  { value: "unit", label: "The whole unit" },
];

const SCOPE_LABELS: Readonly<Record<AskScope, string>> = {
  hunk: "This hunk",
  file: "This file",
  unit: "The whole unit",
};

export interface AskBoxProps {
  readonly unitRef: string;
  readonly part: PartKey;
  readonly path: string;
  readonly lines: LineRange;
  readonly model: ModelView;
  readonly api: LiveApi;
  readonly pendingQuestion: boolean;
  readonly pendingWords?: string | undefined;
  readonly onSkipPending?: SkipPending | undefined;
  readonly onShowLine?: CiteTarget | undefined;
  readonly state?: UseAskState | undefined;
  readonly announceExternally?: boolean | undefined;
  readonly layout?: "companion" | "wide" | undefined;
  readonly focusSeq?: number | undefined;
  readonly onClose?: (() => void) | undefined;
}

type AnswerParagraph = readonly AnswerPart[];

function citeKey(cite: CiteView): string {
  return `${cite.pr}\0${cite.path}\0${cite.side}\0${cite.line}\0${cite.lastLine ?? ""}`;
}

function groupParagraphs(parts: readonly AnswerPart[]): readonly AnswerParagraph[] {
  const groups: AnswerPart[][] = [[]];
  for (const part of parts) {
    if (part.kind !== "text") {
      groups.at(-1)?.push(part);
      continue;
    }
    for (const [index, chunk] of part.text.split(/\r?\n[ \t]*\r?\n/).entries()) {
      if (index > 0) groups.push([]);
      if (chunk !== "") groups.at(-1)?.push({ kind: "text", text: chunk });
    }
  }
  return groups.filter((group) => group.length > 0);
}

function citesOf(parts: readonly AnswerPart[]): readonly CiteView[] {
  const cites = new Map(parts.flatMap((part) => (part.kind === "cite" ? [[citeKey(part.cite), part.cite]] : [])));
  return [...cites.values()];
}

function AnswerPiece({
  part,
  onShowLine,
}: {
  readonly part: AnswerPart;
  readonly onShowLine: CiteTarget | undefined;
}) {
  switch (part.kind) {
    case "text":
      return (
        <>
          {splitBackticks(part.text).map((segment, index) =>
            segment.kind === "code" ? (
              <code key={index} className="live-inline-code">
                {showBidi(segment.text)}
              </code>
            ) : (
              <span key={index}>{showBidi(segment.text)}</span>
            ),
          )}
        </>
      );
    case "cite":
      return <CiteChip cite={part.cite} onShowLine={onShowLine} />;
    case "bad_cite":
      return (
        <del className="live-bad-cite" title="The answer cited a line that was not sent or does not exist">
          {showBidi(part.raw)}
        </del>
      );
    case "removed":
      return <span className="live-removed">{formatRemovedReason(part.reason)}</span>;
  }
}

type WaitPhase = "asking" | "thinking" | "writing";

const WAIT_TEXT: Readonly<Record<WaitPhase, string>> = {
  asking: "Sending your question",
  thinking: "Reading the code and thinking",
  writing: "Still writing",
};

function waitPhase({ sent, parts }: AskTurn): WaitPhase {
  if (parts.length > 0) return "writing";
  return sent === null ? "asking" : "thinking";
}

function AskWait({ phase }: { readonly phase: WaitPhase }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <p className="live-wait">
      <span className="live-wait-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      {WAIT_TEXT[phase]}
      {seconds >= 3 && ` · ${formatCount(seconds)} s`}
    </p>
  );
}

interface TurnViewProps {
  readonly turn: AskTurn;
  readonly streaming: boolean;
  readonly skipping: boolean;
  readonly canSkipPending: boolean;
  readonly pendingWords: string;
  readonly onShowLine: CiteTarget | undefined;
  readonly onSkipAndAskAgain: (question: string, agreed: string) => Promise<void>;
}

function TurnView({ turn, streaming, skipping, canSkipPending, pendingWords, onShowLine, onSkipAndAskAgain }: TurnViewProps) {
  const { sent, requestedScope, parts, badCites, model, error, status, isHint } = turn;
  const refused = error?.code === "model_refused";
  const hasModelContent = sent !== null || parts.length > 0;
  const showAnswer = !refused && (hasModelContent || status === "stopped" || status === "streaming");
  const listedOnlyLine = sent ? formatListedOnlyLine(sent.listedOnly) : null;
  const paragraphs = groupParagraphs(parts);
  const cites = citesOf(parts);
  const narrowed = sent !== null && sent.scope !== requestedScope;

  return (
    <article className="live-turn">
      <p className="live-question">{showBidi(turn.question)}</p>
      {showAnswer && (
        <div className="live-answer">
          {paragraphs.length > 0 && (
            <div className="live-answer-body">
              {paragraphs.map((paragraph, pIndex) => (
                <p key={pIndex} className="live-paragraph-text">
                  {paragraph.map((piece, index) => (
                    <AnswerPiece key={index} part={piece} onShowLine={onShowLine} />
                  ))}
                </p>
              ))}
            </div>
          )}
          {status === "streaming" && <AskWait phase={waitPhase(turn)} />}
          {sent && (
            <details className="live-meta">
              <summary>{cites.length > 0 ? `Cited lines (${cites.length}) and what was sent` : "What was sent"}</summary>
              {cites.length > 0 && (
                <div className="live-cite-lines">
                  {cites.map((cite) => (
                    <div key={citeKey(cite)} className="live-cite-line">
                      <span className="live-cite-place">{formatCitePlace(cite)}</span>
                      <code className="live-cite-code">{showBidi(cite.text)}</code>
                    </div>
                  ))}
                </div>
              )}
              {model !== null && <p>{`Answered by ${showBidi(model)}`}</p>}
              {!narrowed && <p>{formatSentLine(sent, requestedScope)}</p>}
              {listedOnlyLine && <p>{listedOnlyLine}</p>}
            </details>
          )}
          {sent && narrowed && <p className="live-sent">{formatSentLine(sent, requestedScope)}</p>}
          {badCites > 0 && (
            <p className="live-bad-cite-note">
              {`${formatCount(badCites)} ${badCites === 1 ? "citation" : "citations"} could not be checked`}
            </p>
          )}
          {isHint && (
            <div className="live-hint-actions">
              <SkipQuestion
                label="Skip question and ask again"
                words={pendingWords}
                busy={streaming || !canSkipPending}
                skipping={skipping}
                className="live-btn"
                onSkip={(agreed) => onSkipAndAskAgain(turn.question, agreed)}
              />
            </div>
          )}
          {status === "stopped" && <p className="live-stopped">Stopped, not part of the thread</p>}
          {status === "cut_off" && (
            <p className="live-stopped">Reached the length limit; not part of the thread.</p>
          )}
        </div>
      )}
      {error && (
        <div className="live-error">
          <p className="live-error-text">{showBidi(error.error)}</p>
          {error.retryAfterSeconds !== undefined && (
            <p className="live-error-meta">{`Try again in ${formatCount(error.retryAfterSeconds)} seconds.`}</p>
          )}
          {error.problems && error.problems.length > 0 && (
            <ul className="live-problems">
              {error.problems.map((problem, index) => (
                <li key={index}>{showBidi(problem)}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  );
}

interface ThreadViewProps {
  readonly thread: AskThread;
  readonly showHeader: boolean;
  readonly streaming: boolean;
  readonly skipping: boolean;
  readonly canSkipPending: boolean;
  readonly pendingWords: string;
  readonly onShowLine: CiteTarget | undefined;
  readonly onSkipAndAskAgain: (question: string, agreed: string) => Promise<void>;
}

function ThreadView({
  thread,
  showHeader,
  streaming,
  skipping,
  canSkipPending,
  pendingWords,
  onShowLine,
  onSkipAndAskAgain,
}: ThreadViewProps) {
  return (
    <div className="live-thread">
      {showHeader && (
        <p className="live-thread-head">
          <span className="live-mono">{showBidi(`${thread.path}, ${formatLines(thread.lines)}`)}</span>
          {thread.scope !== null && ` · ${SCOPE_LABELS[thread.scope]}`}
        </p>
      )}
      {thread.turns.map((turn) => (
        <TurnView
          key={turn.id}
          turn={turn}
          streaming={streaming}
          skipping={skipping}
          canSkipPending={canSkipPending}
          pendingWords={pendingWords}
          onShowLine={onShowLine}
          onSkipAndAskAgain={onSkipAndAskAgain}
        />
      ))}
    </div>
  );
}

interface AskBoxContentProps {
  readonly fieldKey: string;
  readonly path: string;
  readonly lines: LineRange;
  readonly model: ModelView;
  readonly pendingQuestion: boolean;
  readonly canSkipPending: boolean;
  readonly pendingWords: string;
  readonly onShowLine: CiteTarget | undefined;
  readonly state: UseAskState;
  readonly announceExternally: boolean;
  readonly layout: "companion" | "wide" | undefined;
  readonly focusSeq: number;
  readonly onClose: (() => void) | undefined;
}

function AskBoxContent({
  fieldKey,
  path,
  lines,
  model,
  pendingQuestion,
  canSkipPending,
  pendingWords,
  onShowLine,
  state,
  announceExternally,
  layout,
  focusSeq,
  onClose,
}: AskBoxContentProps) {
  const headingId = useId();
  const scopeGroupId = useId();
  const fieldId = useId();
  const hintId = useId();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastFocusSeqRef = useRef(0);
  const lastRestoreSeqRef = useRef(0);

  const {
    question,
    setQuestion,
    scope,
    setScope,
    threads,
    streaming,
    skipping,
    continuesThread,
    announcement,
    ask,
    stop,
    skipPendingAndAskAgain,
    registerField,
    consumeFocus,
    restoreFocusSeq = 0,
    consumeRestoreFocus,
  } = state;

  const writerControls = useContext(WriterContext);
  const reportChanged = writerControls?.reportChanged;
  const requestStarted = writerControls?.requestStarted;
  useEffect(() => {
    if (streaming) requestStarted?.();
  }, [streaming, requestStarted]);

  const lastTurn = threads.at(-1)?.turns.at(-1);
  const changedTurn = lastTurn?.error?.code === "writer_changed" ? lastTurn.id : undefined;
  useEffect(() => {
    if (changedTurn !== undefined) reportChanged?.(changedTurn);
  }, [changedTurn, reportChanged]);

  const keepCaret = useKeptCaret(fieldKey);
  const registerRef = useRef(registerField);
  registerRef.current = registerField;
  const setFieldNode = useCallback(
    (node: HTMLTextAreaElement | null) => {
      textareaRef.current = node;
      registerRef.current?.(node);
      const forget = keepCaret(node);
      return () => {
        if (typeof forget === "function") forget();
        textareaRef.current = null;
        registerRef.current?.(null);
      };
    },
    [keepCaret],
  );

  useEffect(() => {
    if (focusSeq <= 0) return;
    const shouldFocus = consumeFocus ? consumeFocus(focusSeq) : focusSeq !== lastFocusSeqRef.current;
    if (shouldFocus) {
      lastFocusSeqRef.current = focusSeq;
      textareaRef.current?.focus();
    }
  }, [consumeFocus, focusSeq]);

  useEffect(() => {
    if (restoreFocusSeq <= 0) return;
    const shouldRestore = consumeRestoreFocus
      ? consumeRestoreFocus(restoreFocusSeq)
      : restoreFocusSeq !== lastRestoreSeqRef.current;
    if (shouldRestore) {
      lastRestoreSeqRef.current = restoreFocusSeq;
      if (textareaRef.current && document.activeElement !== textareaRef.current) {
        textareaRef.current.focus({ preventScroll: true });
      }
    }
  }, [consumeRestoreFocus, restoreFocusSeq]);

  const emptyQuestion = question.trim() === "";
  const canAsk = !streaming && !skipping && !emptyQuestion;
  const targetLabel = showBidi(`${path}, ${formatLines(lines)}`);
  const disclosure = formatPreAsk(model, scope, pendingQuestion);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canAsk) return;
    textareaRef.current?.focus();
    void ask();
  }

  function handleStop() {
    stop();
    textareaRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    event.stopPropagation();
    event.nativeEvent.stopPropagation();
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (canAsk) {
        void ask();
      }
    }
  }

  return (
    <section
      className={layout === "wide" ? "live-ask live-ask-wide" : "live-ask"}
      aria-labelledby={headingId}
    >
      <div className="live-ask-head">
        <div className="live-ask-head-row">
          <h3 id={headingId} className="live-heading">
            Ask about this hunk
          </h3>
          {onClose && (
            <button type="button" className="btn btn-sm btn-quiet" disabled={streaming} onClick={onClose}>
              Close
            </button>
          )}
        </div>
        <span className="live-target live-mono" title={targetLabel}>
          {targetLabel}
        </span>
      </div>

      <WriterLine model={model} />

      {threads.length > 0 && (
        <div className="live-threads">
          {threads.map((thread) => (
            <ThreadView
              key={thread.id}
              thread={thread}
              showHeader={threads.length > 1}
              streaming={streaming}
              skipping={skipping}
              canSkipPending={canSkipPending}
              pendingWords={pendingWords}
              onShowLine={onShowLine}
              onSkipAndAskAgain={skipPendingAndAskAgain}
            />
          ))}
        </div>
      )}

      <form className="live-form" onSubmit={handleSubmit}>
        <fieldset className="live-scope" role="radiogroup" aria-labelledby={scopeGroupId} disabled={streaming}>
          <legend id={scopeGroupId} className="live-scope-legend">
            Scope
          </legend>
          {SCOPE_OPTIONS.map((option) => (
            <label key={option.value} className="live-scope-opt">
              <input
                type="radio"
                name={scopeGroupId}
                value={option.value}
                checked={scope === option.value}
                onChange={() => setScope(option.value)}
              />
              {option.label}
            </label>
          ))}
        </fieldset>

        <p className="live-meta">{disclosure.line}</p>
        <details className="live-meta">
          <summary>What else is sent</summary>
          {continuesThread && <p>Follow-ups send earlier questions and full answers again.</p>}
          {disclosure.more.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </details>

        <label htmlFor={fieldId} className="live-sr-only">
          Your question
        </label>
        <textarea
          ref={setFieldNode}
          id={fieldId}
          className="live-input"
          rows={2}
          maxLength={ASK_LIMITS.question}
          placeholder="Ask about this change…"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={handleKeyDown}
        />

        <div className="live-actions">
          {streaming ? (
            <button type="button" className="live-btn" onClick={handleStop}>
              Stop
            </button>
          ) : (
            <>
              <button
                type="submit"
                className="live-btn live-btn-primary"
                disabled={!canAsk}
                aria-describedby={emptyQuestion ? hintId : undefined}
              >
                Ask
              </button>
              {emptyQuestion && (
                <span id={hintId} className="field-hint">
                  Write a question first.
                </span>
              )}
            </>
          )}
        </div>
      </form>

      {pendingQuestion && (
        <p className="live-pending-note">
          The tool asked you about this code. You may get a hint, not the answer.
        </p>
      )}

      <p className="live-quiet">Answers disappear when you reload.</p>

      {!announceExternally && (
        <p className="live-sr-only" role="status" aria-live="polite" aria-atomic="true">
          {announcement}
        </p>
      )}
    </section>
  );
}

function fieldKeyOf({ unitRef, part }: AskBoxProps): string {
  return JSON.stringify(["ask", unitRef, hunkId(part)]);
}

function StandaloneAskBox(props: AskBoxProps) {
  const state = useAsk({
    unitRef: props.unitRef,
    part: props.part,
    path: props.path,
    lines: props.lines,
    api: props.api,
    writer: props.model.writer.choice,
    onSkipPending: props.onSkipPending,
  });
  return (
    <AskBoxContent
      fieldKey={fieldKeyOf(props)}
      path={props.path}
      lines={props.lines}
      model={props.model}
      pendingQuestion={props.pendingQuestion}
      canSkipPending={props.onSkipPending !== undefined}
      pendingWords={props.pendingWords ?? ""}
      onShowLine={props.onShowLine}
      state={state}
      announceExternally={props.announceExternally ?? false}
      layout={props.layout}
      focusSeq={props.focusSeq ?? 0}
      onClose={props.onClose}
    />
  );
}

export function AskBox(props: AskBoxProps) {
  if (props.state) {
    return (
      <AskBoxContent
        fieldKey={fieldKeyOf(props)}
        path={props.path}
        lines={props.lines}
        model={props.model}
        pendingQuestion={props.pendingQuestion}
        canSkipPending={props.onSkipPending !== undefined}
        pendingWords={props.pendingWords ?? ""}
        onShowLine={props.onShowLine}
        state={props.state}
        announceExternally={props.announceExternally ?? false}
        layout={props.layout}
        focusSeq={props.focusSeq ?? 0}
        onClose={props.onClose}
      />
    );
  }
  return <StandaloneAskBox {...props} />;
}
