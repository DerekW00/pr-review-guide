import { showBidi, type CardAction, type EarlierMissing, type OpenCardView } from "@prg/core";
import { useId, type FormEvent } from "react";
import { CardTextView } from "./card-text.js";
import { DiffText } from "./diff-text.js";
import { useDraft } from "./drafts.js";

export type OnCard = (action: CardAction) => Promise<boolean>;

export const DRAFT_LABEL = "Draft: not yet read and approved by you";

const MISSING: Readonly<Record<EarlierMissing, string>> = {
  commit_gone: "The earlier change is no longer available from GitHub.",
  other_folder: "The earlier change is in another record folder, so it is not shown here.",
};
const UNREAD = "The earlier change could not be read now. Reload the page to try again.";

interface StepProps {
  readonly card: OpenCardView;
  readonly busy: boolean;
  readonly onCard: OnCard;
}

interface ChangeProps {
  readonly path: string;
  readonly pr: number;
  readonly commit: string;
  readonly text: string;
}

function Change({ path, pr, commit, text }: ChangeProps) {
  return (
    <figure>
      <figcaption>{showBidi(`${path}, #${pr}, commit ${commit.slice(0, 7)}`)}</figcaption>
      <DiffText path={path} text={text} />
    </figure>
  );
}

function Earlier({ card, newText, newCommit }: { card: OpenCardView; newText: string; newCommit: string }) {
  const { earlier, part } = card;
  if (!earlier) return null;
  if (earlier.state === "unread") return <p>{UNREAD}</p>;
  if (earlier.state === "missing") return <p>{MISSING[earlier.reason]}</p>;
  return (
    <div className="compare">
      <Change path={earlier.path} pr={earlier.pr} commit={earlier.commit} text={earlier.text} />
      <Change path={part.path} pr={part.pr} commit={newCommit} text={newText} />
    </div>
  );
}

function Guess({ card, busy, onCard }: StepProps) {
  const [{ words }, change] = useDraft("guess", card.card, card.meeting);
  const ready = !busy && words.trim() !== "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (ready && (await onCard({ action: "guess", card: card.card, words }))) change({ words: "" });
  }

  return (
    <form onSubmit={submit}>
      <label>
        Your guess (optional)
        <input type="text" maxLength={500} value={words} onChange={(event) => change({ words: event.target.value })} />
      </label>
      <button type="submit" disabled={!ready}>
        Save and open the card
      </button>
    </form>
  );
}

function Answer({ card, busy, onCard }: StepProps) {
  const [{ words }, change] = useDraft("answer", card.card, card.meeting);
  const ready = !busy && words.trim() !== "";
  const skip = (
    <button type="button" disabled={busy} onClick={() => void onCard({ action: "skip_card", card: card.card })}>
      Skip
    </button>
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (ready && (await onCard({ action: "answer_card", card: card.card, words }))) change({ words: "" });
  }

  if (!card.asks) return skip;
  return (
    <form onSubmit={submit}>
      <label>
        {showBidi(card.question)}
        <textarea rows={4} maxLength={4000} value={words} onChange={(event) => change({ words: event.target.value })} />
      </label>
      <div className="marks">
        <button type="submit" disabled={!ready}>
          Save the answer
        </button>
        {skip}
      </div>
    </form>
  );
}

function Points({ card, busy, onCard }: StepProps) {
  const [{ ticked, revealed }, change] = useDraft("points", card.card, card.meeting);
  const { points, asks } = card;
  if (!points) return null;
  if (!asks && !revealed) {
    return (
      <button type="button" onClick={() => change({ revealed: true })}>
        Show the points
      </button>
    );
  }

  function toggle(id: string) {
    const next = new Set(ticked);
    if (!next.delete(id)) next.add(id);
    change({ ticked: next });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const chosen = points?.map((point) => point.id).filter((id) => ticked.has(id)) ?? [];
    if (await onCard({ action: "self_mark", card: card.card, ticked: chosen })) change({ ticked: new Set<string>() });
  }

  return (
    <form onSubmit={submit}>
      <fieldset>
        <legend>{asks ? "Which points did your answer cover?" : "Which points did you think of?"}</legend>
        {points.map((point) => (
          <label key={point.id}>
            <input type="checkbox" checked={ticked.has(point.id)} onChange={() => toggle(point.id)} />
            {showBidi(point.text)}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={busy}>
        Save the points
      </button>
    </form>
  );
}

function Recall({ card, newText, newCommit, busy, onCard }: StepProps & { newText: string; newCommit: string }) {
  const { state, asks, full } = card;
  const unread = card.earlier?.state === "unread";
  const waiting = state === "open" || state === "answered";
  return (
    <>
      <Earlier card={card} newText={newText} newCommit={newCommit} />
      {!unread && (
        <>
          {!(asks && state === "open") && <p>{showBidi(card.question)}</p>}
          {state === "open" && <Answer card={card} busy={busy} onCard={onCard} />}
          {state === "answered" && <p>Answer recorded.</p>}
          {waiting && <Points card={card} busy={busy} onCard={onCard} />}
        </>
      )}
      {state === "open" && !full && (
        <p>If you open the card before you {asks ? "answer" : "save the points"}, this meeting does not count.</p>
      )}
    </>
  );
}

interface PanelProps extends StepProps {
  readonly newText: string;
  readonly newCommit: string;
}

export function CardPanel({ card, newText, newCommit, busy, onCard }: PanelProps) {
  const heading = useId();
  return (
    <section className="card" aria-labelledby={heading}>
      <h4 id={heading}>{showBidi(card.title)}</h4>
      {card.meeting === 1 ? (
        card.glance !== "" && <p className="glance">{showBidi(card.glance)}</p>
      ) : (
        <Recall card={card} newText={newText} newCommit={newCommit} busy={busy} onCard={onCard} />
      )}
      <div className="marks">
        {!card.full && (
          <button type="button" disabled={busy} onClick={() => void onCard({ action: "open_card", card: card.card })}>
            Open the card
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void onCard({ action: "card_not_applicable", card: card.card })}
        >
          Not applicable here
        </button>
      </div>
      <p role="status">{card.outcome}</p>
      {card.meeting === 1 && card.guess && <Guess card={card} busy={busy} onCard={onCard} />}
      <div className="facts">
        <p>{showBidi(card.cause)}</p>
        {card.text !== "" && (
          <p>
            <code>{showBidi(card.text)}</code>
          </p>
        )}
        <p>{showBidi(card.reason)}</p>
        {card.noQuestion !== null && <p>{showBidi(card.noQuestion)}</p>}
        {card.draft && <p>{DRAFT_LABEL}</p>}
      </div>
      {card.full && <CardTextView text={card.full} />}
    </section>
  );
}
