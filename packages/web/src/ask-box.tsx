import {
  ASK_LIMITS,
  MODEL_LABEL,
  showBidi,
  type AskScope,
  type CiteView,
  type LineRange,
  type ModelView,
  type PartKey,
} from "@prg/core";
import { useCallback, useEffect, useId, useRef, type FormEvent, type KeyboardEvent } from "react";
import {
  citeFileName,
  formatCount,
  formatDayUsage,
  formatLines,
  formatListedOnlyLine,
  formatPreAskPrefix,
  formatRemovedReason,
  formatSentLine,
  formatTokenUsage,
  splitBackticks,
} from "./live-format.js";
import type { LiveApi } from "./live-stream.js";
import { hunkId } from "./parts.js";
import { SkipQuestion } from "./skip-question.js";
import { useKeptCaret } from "./typing-guard.js";
import { useAsk, type AnswerPart, type AskThread, type AskTurn, type SkipPending, type UseAskState } from "./use-ask.js";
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

export type CiteTarget = (cite: CiteView) => (() => void) | null;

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

interface AnswerParagraph {
  readonly items: readonly AnswerPart[];
  readonly cites: readonly CiteView[];
}

function citeKey(cite: CiteView): string {
  return `${cite.pr}\0${cite.path}\0${cite.side}\0${cite.line}`;
}

function groupParagraphs(parts: readonly AnswerPart[]): readonly AnswerParagraph[] {
  const groups: { items: AnswerPart[]; cites: CiteView[]; seen: Set<string> }[] = [
    { items: [], cites: [], seen: new Set<string>() },
  ];

  for (const part of parts) {
    if (part.kind === "text") {
      const chunks = part.text.split(/\r?\n[ \t]*\r?\n/);
      for (let index = 0; index < chunks.length; index += 1) {
        if (index > 0) {
          groups.push({ items: [], cites: [], seen: new Set<string>() });
        }
        const chunk = chunks[index];
        if (chunk !== undefined && chunk !== "") {
          groups.at(-1)?.items.push({ kind: "text", text: chunk });
        }
      }
      continue;
    }
    const current = groups.at(-1);
    if (!current) continue;
    current.items.push(part);
    if (part.kind === "cite") {
      const key = citeKey(part.cite);
      if (!current.seen.has(key)) {
        current.seen.add(key);
        current.cites.push(part.cite);
      }
    }
  }

  return groups
    .filter((group) => group.items.length > 0)
    .map((group) => ({ items: group.items, cites: group.cites }));
}

function CiteChip({
  cite,
  onShowLine,
}: {
  readonly cite: CiteView;
  readonly onShowLine: CiteTarget | undefined;
}) {
  const label = showBidi(`${citeFileName(cite.path)}:${cite.line}`);
  const place = showBidi(`#${cite.pr} ${cite.path}, ${cite.side} line ${cite.line}`);
  const show = onShowLine?.(cite) ?? null;
  if (show) {
    return (
      <button
        type="button"
        className="live-cite-chip live-cite-chip-btn"
        title={place}
        onClick={(event) => {
          event.stopPropagation();
          show();
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <span className="live-cite-chip" title={place}>
      {label}
    </span>
  );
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
        <del className="live-bad-cite">{`cited a line that was not sent or does not exist (${showBidi(part.raw)})`}</del>
      );
    case "removed":
      return <span className="live-removed">{formatRemovedReason(part.reason)}</span>;
  }
}

interface TurnViewProps {
  readonly turn: AskTurn;
  readonly unitTooLarge: boolean;
  readonly streaming: boolean;
  readonly skipping: boolean;
  readonly canSkipPending: boolean;
  readonly pendingWords: string;
  readonly onShowLine: CiteTarget | undefined;
  readonly onSkipAndAskAgain: (question: string, agreed: string) => Promise<void>;
}

function TurnView({ turn, unitTooLarge, streaming, skipping, canSkipPending, pendingWords, onShowLine, onSkipAndAskAgain }: TurnViewProps) {
  const { sent, requestedScope, parts, badCites, model, usage, error, status, isHint } = turn;
  const refused = error?.code === "model_refused";
  const hasModelContent = sent !== null || parts.length > 0;
  const showAnswer = !refused && (hasModelContent || status === "stopped");
  const modelHeading = model ? `${MODEL_LABEL} (${showBidi(model)})` : MODEL_LABEL;
  const listedOnlyLine = sent ? formatListedOnlyLine(sent.listedOnly) : null;
  const paragraphs = groupParagraphs(parts);

  return (
    <article className="live-turn">
      <p className="live-question">{showBidi(turn.question)}</p>
      {showAnswer && (
        <div className="live-answer">
          {hasModelContent && (
            <div className="live-answer-head">
              <span className="live-model-label">{modelHeading}</span>
              {sent && <span className="live-sent">{formatSentLine(sent, requestedScope, unitTooLarge)}</span>}
            </div>
          )}
          {listedOnlyLine && <p className="live-listed-only">{listedOnlyLine}</p>}
          {paragraphs.length > 0 && (
            <div className="live-answer-body">
              {paragraphs.map((paragraph, pIndex) => (
                <div key={pIndex} className="live-paragraph">
                  <p className="live-paragraph-text">
                    {paragraph.items.map((piece, index) => (
                      <AnswerPiece key={index} part={piece} onShowLine={onShowLine} />
                    ))}
                  </p>
                  {paragraph.cites.length > 0 && (
                    <div className="live-cite-lines">
                      {paragraph.cites.map((cite) => (
                        <div key={citeKey(cite)} className="live-cite-line">
                          <span className="live-cite-place">
                            {showBidi(`#${cite.pr} ${cite.path}, ${cite.side} line ${cite.line}`)}
                          </span>
                          <code className="live-cite-code">{showBidi(cite.text)}</code>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {badCites > 0 && (
            <p className="live-bad-cite-note">
              {`${formatCount(badCites)} ${badCites === 1 ? "citation" : "citations"} could not be checked`}
            </p>
          )}
          {isHint && (
            <div className="live-hint-actions">
              <SkipQuestion
                label="Skip the tool's question and ask again"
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
      {usage && <p className="live-usage">{formatTokenUsage(usage)}</p>}
    </article>
  );
}

interface ThreadViewProps {
  readonly unitTooLarge: boolean;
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
  unitTooLarge,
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
          unitTooLarge={unitTooLarge}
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
    today,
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

      <p className="live-meta">
        {continuesThread && (
          <>
            <span>Follow-ups send earlier questions and full answers again.</span> ·{" "}
          </>
        )}
        <span>{`${showBidi(model.model)} (${model.askEffort})`}</span> · <span>{formatDayUsage(today)}</span>
      </p>

      {threads.length > 0 && (
        <div className="live-threads">
          {threads.map((thread) => (
            <ThreadView
              key={thread.id}
              thread={thread}
              unitTooLarge={model.chars > model.maxContextChars}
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

        <p className="live-meta">{formatPreAskPrefix(model, scope, pendingQuestion)}</p>

        <label htmlFor={fieldId} className="live-sr-only">
          Your question
        </label>
        <textarea
          ref={setFieldNode}
          id={fieldId}
          className="live-input"
          rows={2}
          maxLength={ASK_LIMITS.question}
          placeholder="Ask a question about this change…"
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
          The tool has an open question for you. If your question overlaps, the model will give a hint instead of the
          conclusion.
        </p>
      )}

      <p className="live-quiet">
        This page shows it until you close or reload. prg forgets it after 30 minutes without a question, or when it
        stops.
      </p>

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
    model: props.model,
    api: props.api,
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
