import { showBidi, type CardAction, type StudyItemState, type StudyItemView } from "@prg/core";
import { useState } from "react";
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
  const { state, unit, commit, code, card } = item;
  const { path } = card.part;
  const [marked, setMarked] = useState(false);
  const carded = state !== "skipped" && state !== "not_applicable" && !marked;
  const compared = carded && card.meeting !== 1 && card.earlier?.state === "shown";

  async function step(action: CardAction): Promise<boolean> {
    const taken = await onCard(action);
    if (taken && state === "done" && action.action === "card_not_applicable") setMarked(true);
    return taken;
  }

  return (
    <>
      <h3>{showBidi(`${path} (${unit})`)}</h3>
      {!compared && <DiffText path={path} text={code} />}
      {carded && (
        <CardPanel card={{ ...card, reason: "" }} newText={code} newCommit={commit} busy={busy} onCard={step} />
      )}
      {marked && <p role="status">Marked not applicable.</p>}
    </>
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
