import { showBidi, type OpenCardView, type PartKey, type UnitView } from "@prg/core";
import { useState, type Ref } from "react";
import type { DraftName } from "./drafts.js";
import { fileNameOf, lineLabel } from "./marks.js";
import { hunkId, samePart } from "./parts.js";

export interface UnsavedText {
  readonly key: string;
  readonly label: string;
  readonly words: string;
  readonly discard: () => void;
}

interface Reachable {
  readonly view: UnitView;
  readonly locked: boolean;
  readonly canAsk: boolean;
}

function hasCardField(kind: "answer" | "guess", card: OpenCardView, meeting: DraftName[number] | undefined): boolean {
  if (card.meeting !== meeting) return false;
  if (kind === "guess") return card.meeting === 1 && card.guess;
  return card.meeting !== 1 && card.asks && card.state === "open" && card.earlier?.state !== "unread";
}

export function hasField([kind, , subject, meeting]: DraftName, { view, locked, canAsk }: Reachable): boolean {
  const { area, open: card } = view.cards ?? {};
  const hunks = view.layers.flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks));
  const isShown = (part: PartKey) => hunks.some((hunk) => samePart(hunk.part, part));
  switch (kind) {
    case "area":
      return area?.state === "open" && area.area === subject && isShown(area.part);
    case "answer":
    case "guess":
      return card ? card.card === subject && isShown(card.part) && hasCardField(kind, card, meeting) : false;
    case "override":
      return !locked;
    case "ask":
      return canAsk && hunks.some((hunk) => hunkId(hunk.part) === subject);
    default:
      return false;
  }
}

export function labelOf([kind, , subject]: DraftName, view: UnitView): string {
  switch (kind) {
    case "area":
      return `Your answer about ${subject}`;
    case "answer":
      return "Your answer to the card's question";
    case "guess":
      return "Your guess";
    case "override":
      return "Your reason for another depth";
    default: {
      const asked = view.layers
        .flatMap((layer) => layer.stops.flatMap((stop) => stop.hunks))
        .find((hunk) => hunkId(hunk.part) === subject);
      return asked
        ? `Your question about ${lineLabel(asked.oldRange, asked.newRange)} in ${fileNameOf(asked.part.path)}`
        : "Your question to the model";
    }
  }
}

function UnsavedItem({ label, words, discard }: UnsavedText) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(words);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  }

  return (
    <div className="unsaved-item">
      <p className="unsaved-head">
        <span>{showBidi(label)}</span> <strong>Not saved</strong>
      </p>
      <p className="unsaved-body" tabIndex={0}>
        {showBidi(words)}
      </p>
      <div className="action-row">
        <button type="button" className="btn btn-sm" onClick={() => void copy()}>
          Copy
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={discard}>
          Discard
        </button>
        <span role="status" className="saving-note">
          {copied === "yes" ? "Copied" : copied === "no" ? "Not copied. Select the text to copy it." : ""}
        </span>
      </div>
    </div>
  );
}

interface UnsavedWordsProps {
  readonly texts: readonly UnsavedText[];
  readonly sectionRef?: Ref<HTMLElement> | undefined;
}

export function UnsavedWords({ texts, sectionRef }: UnsavedWordsProps) {
  if (texts.length === 0) return null;
  return (
    <section ref={sectionRef} tabIndex={-1} className="unsaved-words" aria-label="Text that is not saved">
      <p className="note">The field for this text is gone. This page keeps the text until you close or reload it.</p>
      {texts.map((text) => (
        <UnsavedItem {...text} key={text.key} />
      ))}
    </section>
  );
}
