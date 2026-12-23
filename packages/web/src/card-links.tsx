import { showBidi, type CardAction, type CardLinkView } from "@prg/core";
import { useEffect, useId, useRef, useState } from "react";
import { DRAFT_LABEL } from "./card-panel.js";
import { CardTextView } from "./card-text.js";
import { InlineError } from "./inline-error.js";
import type { ActionError } from "./use-unit-screen.js";

interface LinkProps {
  readonly busy: boolean;
  readonly pendingPlace?: string | null | undefined;
  readonly error?: ActionError | null | undefined;
  readonly onDismissError?: (() => void) | undefined;
  readonly onCard: (action: CardAction, place?: string) => Promise<boolean>;
}

function CardLink({
  link,
  busy,
  pendingPlace,
  error,
  onDismissError,
  onCard,
}: LinkProps & { link: CardLinkView }) {
  const heading = useId();
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const hadFull = useRef(link.full !== null);
  const place = `card-link:${link.card}`;
  const saving = pendingPlace === place;
  const linkError = error?.place === place ? error.message : null;

  useEffect(() => {
    if (!hadFull.current && link.full !== null) {
      headingRef.current?.focus();
    }
    hadFull.current = link.full !== null;
  }, [link.full]);

  return (
    <section className="card-link-entry" aria-labelledby={heading}>
      <h3 ref={headingRef} id={heading} tabIndex={-1}>
        {showBidi(link.title)}
      </h3>
      {link.draft && <p className="draft-note">{DRAFT_LABEL}</p>}
      <p>{showBidi(link.cause)}</p>
      {link.note !== null && <p className="note">{showBidi(link.note)}</p>}
      {link.full ? (
        <CardTextView text={link.full} />
      ) : (
        <div className="action-row">
          <button
            type="button"
            className="btn btn-quiet"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) void onCard({ action: "open_card", card: link.card }, place);
            }}
          >
            Open the card
          </button>
          {saving && <span className="saving-note">Saving…</span>}
        </div>
      )}
      {linkError !== null && onDismissError && <InlineError message={linkError} onDismiss={onDismissError} />}
    </section>
  );
}

export function CardLinks({
  links,
  busy,
  pendingPlace,
  error,
  onDismissError,
  onCard,
}: LinkProps & { links: readonly CardLinkView[] }) {
  const content = useId();
  const [open, setOpen] = useState(false);
  if (links.length === 0) return null;
  return (
    <div className="links">
      <button
        type="button"
        className="btn btn-sm"
        aria-expanded={open}
        aria-controls={content}
        onClick={() => setOpen(!open)}
      >
        Other cards that match ({links.length})
      </button>
      <ul id={content} hidden={!open}>
        {links.map((link) => (
          <li key={link.card}>
            <CardLink
              link={link}
              busy={busy}
              pendingPlace={pendingPlace}
              error={error}
              onDismissError={onDismissError}
              onCard={onCard}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
