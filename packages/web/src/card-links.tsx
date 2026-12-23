import { showBidi, type CardLinkView } from "@prg/core";
import { useId, useState } from "react";
import { DRAFT_LABEL, type OnCard } from "./card-panel.js";
import { CardTextView } from "./card-text.js";

interface LinkProps {
  readonly busy: boolean;
  readonly onCard: OnCard;
}

function CardLink({ link, busy, onCard }: LinkProps & { link: CardLinkView }) {
  const heading = useId();
  return (
    <section aria-labelledby={heading}>
      <h3 id={heading}>{showBidi(link.title)}</h3>
      {link.draft && <p>{DRAFT_LABEL}</p>}
      <p>{showBidi(link.cause)}</p>
      {link.note !== null && <p>{showBidi(link.note)}</p>}
      {link.full ? (
        <CardTextView text={link.full} />
      ) : (
        <button type="button" disabled={busy} onClick={() => void onCard({ action: "open_card", card: link.card })}>
          Open the card
        </button>
      )}
    </section>
  );
}

export function CardLinks({ links, busy, onCard }: LinkProps & { links: readonly CardLinkView[] }) {
  const content = useId();
  const [open, setOpen] = useState(false);
  if (links.length === 0) return null;
  return (
    <div className="links">
      <button type="button" aria-expanded={open} aria-controls={content} onClick={() => setOpen(!open)}>
        Other cards that match ({links.length})
      </button>
      <ul id={content} hidden={!open}>
        {links.map((link) => (
          <li key={link.card}>
            <CardLink link={link} busy={busy} onCard={onCard} />
          </li>
        ))}
      </ul>
    </div>
  );
}
