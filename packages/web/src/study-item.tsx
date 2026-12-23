import { showBidi, type CardAction, type StudyItemState, type StudyItemView } from "@prg/core";
import { useEffect, useRef, useState } from "react";
import { useWrapLines } from "./app.js";
import { CardPanel } from "./card-panel.js";
import { DiffText } from "./diff-text.js";
import { StudyCase } from "./study-case.js";

export function isSettled(state: StudyItemState): boolean {
  return state !== "open" && state !== "answered";
}

export interface ItemSteps {
  readonly onCard: (action: CardAction) => Promise<boolean>;
  readonly onAnswer: (words: string) => Promise<boolean>;
  readonly onMark: (ticked: string[]) => Promise<boolean>;
}

interface ItemProps extends ItemSteps {
  readonly item: StudyItemView;
  readonly busy: boolean;
}

type Own = Extract<StudyItemView, { kind: "own" }>;

function OwnItem({ item, busy, onCard }: { item: Own } & Pick<ItemProps, "busy" | "onCard">) {
  const wrapLines = useWrapLines();
  const { state, unit, commit, code, card } = item;
  const { path } = card.part;
  const [marked, setMarked] = useState(false);
  const [savingGuess, setSavingGuess] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const markedRef = useRef<HTMLParagraphElement>(null);
  const prevFull = useRef(Boolean(card.full));
  const prevCardState = useRef(card.state);
  const prevMarked = useRef(marked);

  const carded = state !== "skipped" && state !== "not_applicable" && !marked;
  const compared = carded && card.meeting !== 1 && card.earlier?.state === "shown";

  useEffect(() => {
    const hasFull = Boolean(card.full);
    if (!prevFull.current && hasFull) {
      const heading = containerRef.current?.querySelector(".card-text h5");
      if (heading instanceof HTMLElement) heading.focus();
    } else if (prevCardState.current === "open" && card.state === "answered") {
      const points = containerRef.current?.querySelector(".points-fieldset");
      if (points instanceof HTMLElement) points.focus();
    } else if (!prevMarked.current && marked) {
      markedRef.current?.focus();
    }
    prevFull.current = hasFull;
    prevCardState.current = card.state;
    prevMarked.current = marked;
  }, [card.full, card.state, marked]);

  async function step(action: CardAction): Promise<boolean> {
    if (action.action === "guess") setSavingGuess(true);
    try {
      const taken = await onCard(action);
      if (taken && state === "done" && action.action === "card_not_applicable") setMarked(true);
      return taken;
    } finally {
      if (action.action === "guess") setSavingGuess(false);
    }
  }

  const guessSaving = savingGuess || (busy && card.meeting === 1 && card.guess);

  return (
    <div ref={containerRef} className="study-own">
      <h3 className="study-own-path">{showBidi(`${path} (${unit})`)}</h3>
      {!compared && (
        <div className="study-code-pane">
          <DiffText path={path} text={code} wrap={wrapLines} />
        </div>
      )}
      {carded && (
        <CardPanel
          card={{ ...card, reason: "" }}
          newText={code}
          newCommit={commit}
          busy={busy}
          saving={guessSaving}
          wrapLines={wrapLines}
          onCard={step}
        />
      )}
      {marked && (
        <p ref={markedRef} tabIndex={-1} role="status" className="saved-note">
          Marked not applicable.
        </p>
      )}
    </div>
  );
}

export function cardHasSkip(item: StudyItemView): boolean {
  if (item.kind !== "own") return false;
  const { meeting, state, earlier } = item.card;
  return meeting !== 1 && state === "open" && earlier?.state !== "unread";
}

export function StudyItemBody({ item, busy, onCard, onAnswer, onMark }: ItemProps) {
  switch (item.kind) {
    case "own":
      return <OwnItem item={item} busy={busy} onCard={onCard} />;
    case "case":
      return <StudyCase view={item.case} state={item.state} busy={busy} onAnswer={onAnswer} onMark={onMark} />;
    case "unread":
      return isSettled(item.state) ? null : <p>{item.text}</p>;
  }
}
