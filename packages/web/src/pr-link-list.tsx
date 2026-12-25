import type { PrLinks } from "@prg/core";
import type { MouseEvent } from "react";

function onLinkClick(event: MouseEvent<HTMLAnchorElement>) {
  if (event.detail >= 2) event.preventDefault();
}

export function PrLinkList({ number, links }: { readonly number: number; readonly links: PrLinks }) {
  return (
    <span className="pr-links">
      <a
        href={links.github}
        target="_blank"
        rel="noreferrer"
        aria-label={`Open #${number} on GitHub`}
        onClick={onLinkClick}
      >
        GitHub
      </a>
      {links.linear !== undefined && (
        <a
          href={links.linear}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open the Linear review of #${number}`}
          onClick={onLinkClick}
        >
          Linear
        </a>
      )}
    </span>
  );
}
