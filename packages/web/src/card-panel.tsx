import {
  showBidi,
  type CardAction,
  type CardBlock,
  type CardInline,
  type CardText,
  type EarlierMissing,
  type OpenCardView,
} from "@prg/core";
import { useEffect, useId, useRef, type FormEvent } from "react";
import { AnswerForm, PointsForm } from "./answer-forms.js";
import { CardTextView } from "./card-text.js";
import { DiffText } from "./diff-text.js";
import { useDraft, type DraftHandle } from "./drafts.js";
import { InlineError } from "./inline-error.js";
import { PathText } from "./path-text.js";
import { SavedWords } from "./saved-words.js";
import { SkipQuestion } from "./skip-question.js";
import { useKeptCaret } from "./typing-guard.js";

export type OnCard = (action: CardAction, stillAgreed?: () => boolean) => Promise<boolean>;

export async function skipWith(
  draft: DraftHandle,
  agreed: string,
  skip: CardAction,
  onCard: OnCard,
): Promise<boolean> {
  const skipped = await onCard(skip, () => draft.read() === agreed);
  if (skipped) draft.clearIf(agreed);
  return skipped;
}

export const DRAFT_LABEL = "Draft: not yet read and approved by you";

const MISSING: Readonly<Record<EarlierMissing, string>> = {
  commit_gone: "The earlier change is no longer available from GitHub.",
  other_folder: "The earlier change is in another record folder, so it is not shown here.",
};
const UNREAD = "The earlier change could not be read now. Reload the page to try again.";

interface StepProps {
  readonly unitId: string;
  readonly card: OpenCardView;
  readonly busy: boolean;
  readonly saving: boolean;
  readonly inUnit: boolean;
  readonly onCard: OnCard;
}

interface ChangeProps {
  readonly path: string;
  readonly pr: number;
  readonly commit: string;
  readonly text: string;
  readonly wrapLines: boolean;
}

function Change({ path, pr, commit, text, wrapLines }: ChangeProps) {
  return (
    <figure className="earlier-change">
      <figcaption>
        <PathText path={path} />, #{pr}, commit {commit.slice(0, 7)}
      </figcaption>
      <DiffText path={path} text={text} wrap={wrapLines} />
    </figure>
  );
}

function Inline({ content }: { content: readonly CardInline[] }) {
  return content.map(({ kind, text }, index) =>
    kind === "code" ? <code key={index}>{showBidi(text)}</code> : <span key={index}>{showBidi(text)}</span>,
  );
}

function Block({ block }: { block: CardBlock }) {
  if (block.kind === "code") {
    return (
      <pre className="card-code" tabIndex={0}>
        <code>{showBidi(block.text)}</code>
      </pre>
    );
  }
  if (block.kind === "paragraph") {
    return (
      <p>
        <Inline content={block.content} />
      </p>
    );
  }
  const List = block.ordered ? "ol" : "ul";
  return (
    <List>
      {block.items.map((item, index) => (
        <li key={index}>
          <Inline content={item} />
        </li>
      ))}
    </List>
  );
}

function Blocks({ heading, blocks }: { heading: string; blocks: readonly CardBlock[] }) {
  return (
    <div className="card-section">
      <h5>{heading}</h5>
      {blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </div>
  );
}

function Earlier({
  card,
  newText,
  newCommit,
  inUnit,
  wrapLines,
}: {
  card: OpenCardView;
  newText: string | undefined;
  newCommit: string | undefined;
  inUnit: boolean;
  wrapLines: boolean;
}) {
  const { earlier, part } = card;
  if (!earlier) return null;
  if (earlier.state === "unread") return <p>{UNREAD}</p>;
  if (earlier.state === "missing") return <p>{MISSING[earlier.reason]}</p>;
  if (inUnit || newText === undefined || newCommit === undefined) {
    return (
      <Change
        path={earlier.path}
        pr={earlier.pr}
        commit={earlier.commit}
        text={earlier.text}
        wrapLines={wrapLines}
      />
    );
  }
  return (
    <div className="compare">
      <Change
        path={earlier.path}
        pr={earlier.pr}
        commit={earlier.commit}
        text={earlier.text}
        wrapLines={wrapLines}
      />
      <Change path={part.path} pr={part.pr} commit={newCommit} text={newText} wrapLines={wrapLines} />
    </div>
  );
}

function Guess({ unitId, card, busy, saving, onCard }: StepProps) {
  const [{ words }, change, draft] = useDraft("guess", unitId, card.card, card.meeting);
  const fieldRef = useKeptCaret(draft.key);
  const empty = words.trim() === "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || empty) return;
    if (await onCard({ action: "guess", card: card.card, words })) draft.clearIf(words);
  }

  return (
    <form className="card-guess-form" onSubmit={submit}>
      <label className="field-label">
        Your guess (optional)
        <input
          ref={fieldRef}
          type="text"
          className="text-input"
          maxLength={500}
          readOnly={saving}
          value={words}
          onChange={(event) => change({ words: event.target.value })}
        />
      </label>
      <button
        type="submit"
        className="btn btn-primary"
        disabled={empty}
        aria-disabled={busy || undefined}
      >
        Save and open the card
      </button>
    </form>
  );
}

function Answer({ unitId, card, busy, inUnit, onCard }: StepProps) {
  const draft = ["answer", unitId, card.card, card.meeting] as const;
  const [{ words }, , handle] = useDraft(...draft);
  const skip = (
    <SkipQuestion
      label={inUnit ? "Skip the question" : "Skip"}
      words={words}
      busy={busy}
      onSkip={(agreed) => skipWith(handle, agreed, { action: "skip_card", card: card.card }, onCard)}
    />
  );

  if (!card.asks) return skip;
  return (
    <AnswerForm
      draft={draft}
      question={card.question}
      busy={busy}
      onSave={(answer) => onCard({ action: "answer_card", card: card.card, words: answer })}
      skip={skip}
    />
  );
}

function Points({ unitId, card, busy, onCard }: StepProps) {
  const draft = ["points", unitId, card.card, card.meeting] as const;
  const [{ revealed }, change] = useDraft(...draft);
  const { points, asks } = card;
  if (!points) return null;
  if (!asks && !revealed) {
    return (
      <button type="button" className="btn" onClick={() => change({ revealed: true })}>
        Show the points
      </button>
    );
  }
  return (
    <PointsForm
      draft={draft}
      points={points}
      legend={asks ? "Which points did your answer cover?" : "Which points did you think of?"}
      busy={busy}
      onSave={(ticked) => onCard({ action: "self_mark", card: card.card, ticked })}
    />
  );
}

function Recall({
  unitId,
  card,
  newText,
  newCommit,
  busy,
  saving,
  inUnit,
  wrapLines,
  onCard,
}: StepProps & { newText: string | undefined; newCommit: string | undefined; wrapLines: boolean }) {
  const { state, asks, full } = card;
  const unread = card.earlier?.state === "unread";
  const waiting = state === "open" || state === "answered";
  const answeredRef = useRef<HTMLParagraphElement | null>(null);
  const prevState = useRef(state);

  useEffect(() => {
    if (prevState.current === "open" && state === "answered") {
      answeredRef.current?.focus();
    }
    prevState.current = state;
  }, [state]);

  return (
    <div className="card-recall">
      <Earlier card={card} newText={newText} newCommit={newCommit} inUnit={inUnit} wrapLines={wrapLines} />
      {!unread && (
        <>
          {!(asks && state === "open") && <p className="card-question">{showBidi(card.question)}</p>}
          {state === "open" && (
            <Answer unitId={unitId} card={card} busy={busy} saving={saving} inUnit={inUnit} onCard={onCard} />
          )}
          {state === "answered" && (
            <p ref={answeredRef} tabIndex={-1} className="saved-note">
              Answer recorded.
            </p>
          )}
        </>
      )}
      <SavedWords label="Your answer" words={card.words} />
      {!unread && waiting && (
        <Points unitId={unitId} card={card} busy={busy} saving={saving} inUnit={inUnit} onCard={onCard} />
      )}
      {state === "open" && !full && (
        <p className="meeting-notice">
          If you open the card before you {asks ? "answer" : "save the points"}, this meeting does not count.
        </p>
      )}
    </div>
  );
}

function Facts({ card }: { card: OpenCardView }) {
  return (
    <div className="facts">
      <p>{showBidi(card.cause)}</p>
      {card.text !== "" && (
        <p>
          <code>{showBidi(card.text)}</code>
        </p>
      )}
      {card.reason !== "" && <p>{showBidi(card.reason)}</p>}
      {card.noQuestion !== null && <p>{showBidi(card.noQuestion)}</p>}
      {card.draft && <p className="draft-note">{DRAFT_LABEL}</p>}
    </div>
  );
}

function Sources({ sources }: { sources: CardText["sources"] }) {
  return (
    <div className="card-section">
      <h5>Sources</h5>
      <ul className="card-sources">
        {sources.map((source, index) => (
          <li key={index}>
            <a href={showBidi(source.url)} target="_blank" rel="noreferrer">
              {showBidi(source.title)}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface PanelProps {
  readonly unitId?: string | undefined;
  readonly card: OpenCardView;
  readonly newText?: string | undefined;
  readonly newCommit?: string | undefined;
  readonly busy: boolean;
  readonly saving?: boolean | undefined;
  readonly error?: string | null | undefined;
  readonly onDismissError?: (() => void) | undefined;
  readonly onCard: OnCard;
  readonly fullClosed?: boolean | undefined;
  readonly onToggleFull?: (() => void) | undefined;
  readonly wrapLines?: boolean | undefined;
  readonly layout?: "companion" | "spread" | "recall" | undefined;
  readonly focusOpenButton?: boolean | undefined;
}

export function CardPanel({
  unitId = "",
  card,
  newText,
  newCommit,
  busy,
  saving = false,
  error = null,
  onDismissError,
  onCard,
  fullClosed = false,
  onToggleFull,
  wrapLines = false,
  layout,
  focusOpenButton = false,
}: PanelProps) {
  const inUnit = layout !== undefined;
  const heading = useId();
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const outcomeRef = useRef<HTMLParagraphElement | null>(null);
  const openBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevState = useRef(card.state);
  const prevLayout = useRef(layout);

  useEffect(() => {
    if (layout === "spread") {
      headingRef.current?.focus();
    } else if (prevLayout.current === "spread" && layout === "recall") {
      openBtnRef.current?.focus();
    }
    prevLayout.current = layout;
  }, [layout, card.card]);

  useEffect(() => {
    if (layout === "companion" && focusOpenButton && fullClosed && card.full) {
      openBtnRef.current?.focus();
    }
  }, [card.full, focusOpenButton, fullClosed, layout]);

  useEffect(() => {
    if (prevState.current !== card.state && (card.state === "marked" || card.state === "skipped")) {
      outcomeRef.current?.focus();
    }
    prevState.current = card.state;
  }, [card.state]);

  if (layout === "spread" && card.full) {
    const full = card.full;
    return (
      <section className="card teaching-spread" aria-labelledby={heading}>
        <div className="teaching-spread-head">
          <div>
            <h4 ref={headingRef} id={heading} tabIndex={-1}>
              {showBidi(card.title)}
            </h4>
            {card.meeting === 1 && card.glance !== "" && (
              <p className="glance teaching-spread-lead">{showBidi(card.glance)}</p>
            )}
          </div>
          <div className="action-row">
            {onToggleFull && (
              <button
                type="button"
                className="btn btn-quiet"
                aria-disabled={busy || undefined}
                onClick={() => {
                  if (!busy) onToggleFull();
                }}
              >
                Close the card <kbd aria-hidden="true">o</kbd>
              </button>
            )}
            <button
              type="button"
              className="btn btn-quiet"
              aria-disabled={busy || undefined}
              onClick={() => {
                if (!busy) void onCard({ action: "card_not_applicable", card: card.card });
              }}
            >
              Card does not apply here
            </button>
            {saving && <span className="saving-note">Saving…</span>}
          </div>
        </div>
        {error !== null && onDismissError && <InlineError message={error} onDismiss={onDismissError} />}
        <p ref={outcomeRef} role="status" tabIndex={-1} className="card-outcome">
          {card.outcome}
        </p>
        {card.meeting !== 1 && (
          <div className="teaching-spread-recall">
            <Recall
              unitId={unitId}
              card={card}
              newText={newText}
              newCommit={newCommit}
              busy={busy}
              saving={saving}
              inUnit={inUnit}
              wrapLines={wrapLines}
              onCard={onCard}
            />
          </div>
        )}
        <div className="teaching-spread-grid">
          <div className="card-col card-col--left">
            <Blocks heading="Problem and solution" blocks={full.problem} />
            <Blocks heading="Does not apply when" blocks={full.notWhen} />
            <Blocks heading="Check in this diff" blocks={full.check} />
          </div>
          <div className="card-col card-col--right">
            {card.meeting === 1 && (
              <>
                {card.guess && (
                  <Guess unitId={unitId} card={card} busy={busy} saving={saving} inUnit={inUnit} onCard={onCard} />
                )}
                <SavedWords label="Your guess" words={card.words} />
              </>
            )}
            <div className="card-section">
              <h5>Question to apply</h5>
              <p>{showBidi(full.apply)}</p>
            </div>
            <div className="card-section">
              <h5>Points</h5>
              <ul>
                {full.points.map((point) => (
                  <li key={point.id}>{showBidi(point.text)}</li>
                ))}
              </ul>
            </div>
            <Facts card={card} />
            <Sources sources={full.sources} />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      className={layout === "recall" ? "card teaching-recall" : "card companion-card"}
      aria-labelledby={heading}
    >
      <h4 ref={headingRef} id={heading} tabIndex={-1}>
        {showBidi(card.title)}
      </h4>
      {card.meeting === 1 ? (
        card.glance !== "" && <p className="glance">{showBidi(card.glance)}</p>
      ) : (
        <Recall
          unitId={unitId}
          card={card}
          newText={newText}
          newCommit={newCommit}
          busy={busy}
          saving={saving}
          inUnit={inUnit}
          wrapLines={wrapLines}
          onCard={onCard}
        />
      )}
      <div className="action-row card-controls">
        {!card.full && (
          <button
            ref={openBtnRef}
            type="button"
            className="btn btn-quiet"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) void onCard({ action: "open_card", card: card.card });
            }}
          >
            Open the card
          </button>
        )}
        {card.full && onToggleFull && (
          <button
            ref={openBtnRef}
            type="button"
            className="btn btn-quiet"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) onToggleFull();
            }}
          >
            {fullClosed ? "Open the card" : "Close the card"}
          </button>
        )}
        <button
          type="button"
          className="btn btn-quiet"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) void onCard({ action: "card_not_applicable", card: card.card });
          }}
        >
          Card does not apply here
        </button>
        {saving && <span className="saving-note">Saving…</span>}
      </div>
      {error !== null && onDismissError && <InlineError message={error} onDismiss={onDismissError} />}
      <p ref={outcomeRef} role="status" tabIndex={-1} className="card-outcome">
        {card.outcome}
      </p>
      {card.meeting === 1 && card.guess && (
        <Guess unitId={unitId} card={card} busy={busy} saving={saving} inUnit={inUnit} onCard={onCard} />
      )}
      <Facts card={card} />
      {card.meeting === 1 && <SavedWords label="Your guess" words={card.words} />}
      {!inUnit && card.full && !fullClosed && <CardTextView text={card.full} />}
    </section>
  );
}
