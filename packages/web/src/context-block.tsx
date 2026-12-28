import {
  showBidi,
  type AboutView,
  type BodyBlock,
  type BodyView,
  type CommandAnswer,
  type CommandState,
  type ContextSection,
  type DescriptionView,
  type FolderView,
} from "@prg/core";
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { messageOf } from "./app.js";
import type { ContextApi } from "./context-api.js";
import { PathText } from "./path-text.js";

const FOLDERS_SHOWN = 4;
const LINE_CHARS = { guided: 120, unguided: 200 };
const LINE_WORDS = 44;

const REFUSED: Record<Extract<CommandState, { state: "refused" }>["reason"], string> = {
  two_entries:
    "Your settings name two context commands for this repository, in different letter case. Neither was run.",
  other_repository:
    "GitHub names another repository for a pull request of this unit, or names none. Your context command was not run.",
};

const FAILED: Record<Extract<CommandAnswer, { state: "failed" }>["reason"], string> = {
  not_found: "the program was not found",
  timeout: "it took too long",
  exit: "it ended with an error",
  too_large: "it printed too much",
  bad_output: "its output could not be read",
};

function count(total: number, one: string): string {
  return `${total} ${one}${total === 1 ? "" : "s"}`;
}

function leftOut({ images, comments, html }: BodyView["left"]): string | null {
  const parts = [
    images > 0 && count(images, "image"),
    comments > 0 && count(comments, "HTML comment"),
    html > 0 && count(html, "HTML tag"),
  ].filter((each) => each !== false);
  return parts.length === 0 ? null : `${parts.join(", ")} not shown`;
}

function sameText(one: BodyView, other: BodyView): boolean {
  return (
    one.blocks.length === other.blocks.length &&
    one.blocks.every((block, index) => block.text === other.blocks[index]?.text)
  );
}

function Blocks({ blocks }: { readonly blocks: readonly BodyBlock[] }) {
  const shown: ReactNode[] = [];
  let items: ReactNode[] = [];
  const endList = () => {
    if (items.length === 0) return;
    shown.push(<ul key={`list-${shown.length}`}>{items}</ul>);
    items = [];
  };
  blocks.forEach((block, index) => {
    if (block.kind === "item") {
      items.push(
        <li key={index} data-depth={block.depth} data-numbered={/^\d{1,9}[.)]/.test(block.text) || undefined}>
          {block.text}
        </li>,
      );
      return;
    }
    endList();
    if (block.kind === "code") {
      shown.push(
        <pre key={index}>
          <code>{block.text}</code>
        </pre>,
      );
      return;
    }
    shown.push(
      <p key={index} className={block.kind === "heading" ? "about-body-heading" : "about-body-text"}>
        {block.text}
      </p>,
    );
  });
  endList();
  return <>{shown}</>;
}

function clip(text: string, chars: number, dropped: boolean): string {
  const words = text.split(/\s+/).filter((word) => word !== "");
  const whole = words.join(" ");
  let kept = words.slice(0, LINE_WORDS).join(" ");
  const letters = Array.from(kept);
  if (letters.length > chars) {
    const head = letters.slice(0, chars + 1).join("");
    const edge = head.lastIndexOf(" ");
    kept = edge > 0 ? head.slice(0, edge) : letters.slice(0, chars).join("");
  }
  return dropped || kept.length < whole.length ? `${kept}…` : kept;
}

function hasText({ preview, full }: DescriptionView): boolean {
  return ((full ?? preview)?.blocks.length ?? 0) > 0;
}

function excerptOf({ preview, full }: DescriptionView, chars: number): string {
  const short = preview ?? full;
  const whole = full ?? preview;
  if (short === null || whole === null) return "No description.";
  if (whole.blocks.length === 0) return "The description of this pull request has no text.";
  const text = short.blocks.map((block) => block.text).join(" ");
  return clip(text, chars, short.cut || !sameText(short, whole));
}

function Description({
  description: { pr, author, preview, full },
  inStack,
}: {
  readonly description: DescriptionView;
  readonly inStack: boolean;
}) {
  const whole = full ?? preview;
  const number = inStack ? `#${pr} ` : "";
  if (whole === null) return <p className="about-line">{`${number}This pull request has no description.`}</p>;
  const left = leftOut(whole.left);
  if (whole.blocks.length === 0) {
    return (
      <div className="about-description">
        <p className="about-line">{`${number}The description of this pull request has no text.`}</p>
        {left !== null && <p className="about-label">{left}</p>}
      </div>
    );
  }
  const openedBy = author === null ? "" : `, opened by ${showBidi(author)}`;
  return (
    <div className="about-description">
      <p className="about-label">
        {`Description of #${pr}${openedBy}. A person, an agent or a bot may have written it. prg did not check it against the code.`}
      </p>
      <div className="about-body">
        <Blocks blocks={whole.blocks} />
      </div>
      {left !== null && <p className="about-label">{left}</p>}
      {whole.cut && <p className="about-label">The rest of the description is not shown.</p>}
    </div>
  );
}

function Folders({ folders, more }: { readonly folders: readonly FolderView[]; readonly more: number }) {
  const [all, setAll] = useState(false);
  const rest = folders.length - FOLDERS_SHOWN;
  if (folders.length === 0) return null;
  return (
    <p className="about-line">
      <strong className="guide-word">Changed folders</strong>{" "}
      {(all ? folders : folders.slice(0, FOLDERS_SHOWN)).map(({ path, files, newFiles }, index) => (
        <Fragment key={path}>
          {index > 0 && " · "}
          <span className="mono">{path === "" ? "top folder" : <PathText path={path} />}</span> {count(files, "file")}
          {newFiles > 0 && ` (${newFiles} new)`}
        </Fragment>
      ))}{" "}
      {rest > 0 && (
        <button type="button" className="btn btn-sm btn-quiet" aria-expanded={all} onClick={() => setAll((open) => !open)}>
          {all ? "Show fewer folders" : `Show ${count(rest, "more folder")}`}
        </button>
      )}
      {more > 0 && <span className="meta"> {count(more, "more folder")} not listed</span>}
    </p>
  );
}

function Section({
  section: { title, source, asOf, items },
  name,
}: {
  readonly section: ContextSection;
  readonly name: string;
}) {
  return (
    <details className="about-section">
      <summary>{showBidi(title)}</summary>
      <p className="about-label">
        {`From your context command ${showBidi(name)} · ${showBidi(source)}. prg did not write or check it. It may include model text.`}
      </p>
      {asOf !== undefined && <p className="about-label">As of {showBidi(asOf)}</p>}
      <ul>
        {items.map((item, index) => (
          <li key={index}>
            <span className="about-body-text">{showBidi(item.text)}</span>
            {item.links.map((link, each) => (
              <span key={each} className="about-link">
                <a href={link.url} target="_blank" rel="noreferrer">
                  {showBidi(link.label)}
                </a>{" "}
                <span className="meta">{showBidi(link.host)}</span>
              </span>
            ))}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Answered({
  sections,
  notes,
  name,
}: {
  readonly sections: readonly ContextSection[];
  readonly notes: readonly string[];
  readonly name: string;
}) {
  return (
    <>
      {sections.length === 0 && (
        <p className="about-line">Your context command {showBidi(name)} returned no sections.</p>
      )}
      {sections.map((section, index) => (
        <Section key={index} section={section} name={name} />
      ))}
      {notes.length > 0 && (
        <details className="about-section">
          <summary>Notes ({notes.length})</summary>
          <ul>
            {notes.map((note, index) => (
              <li key={index}>{showBidi(note)}</li>
            ))}
          </ul>
        </details>
      )}
      <p className="about-label">
        prg does not send this output to a model. A guide request sends the description. prg cannot see what your command does.
      </p>
    </>
  );
}

type Result =
  | { readonly kind: "answer"; readonly answer: CommandAnswer }
  | { readonly kind: "refused"; readonly message: string };

function useCommand(unitId: string, api: ContextApi | null) {
  const [running, setRunning] = useState(true);
  const [result, setResult] = useState<Result | null>(null);
  const request = useRef<AbortController | null>(null);

  const ask = useCallback(
    (again: boolean) => {
      if (api === null) return;
      request.current?.abort();
      const own = new AbortController();
      request.current = own;
      setRunning(true);
      const settle = (next: Result) => {
        if (own.signal.aborted) return;
        setResult(next);
        setRunning(false);
      };
      api.context(unitId, again, own.signal).then(
        (answer) => settle({ kind: "answer", answer }),
        (error: unknown) => settle({ kind: "refused", message: messageOf(error) }),
      );
    },
    [api, unitId],
  );

  useEffect(() => {
    ask(false);
    return () => request.current?.abort();
  }, [ask]);

  return { running, result, ask };
}

function About({
  heading,
  unitId,
  about: { descriptions, folders, moreFolders, command },
  api,
  chars,
}: {
  readonly heading: string;
  readonly unitId: string;
  readonly about: AboutView;
  readonly api: ContextApi | null;
  readonly chars: number;
}) {
  const asked = command.state === "set" ? api : null;
  const { running, result, ask } = useCommand(unitId, asked);
  const summary = useRef<HTMLElement>(null);
  const retried = useRef(false);

  useLayoutEffect(() => {
    if (running || !retried.current) return;
    retried.current = false;
    if (document.activeElement === document.body) summary.current?.focus({ preventScroll: true });
  }, [running]);

  const name = command.state === "set" ? showBidi(command.name) : "";
  const key = command.state === "set" ? command.key : "";
  const asking = `Asking ${name}…`;
  const stale = result?.kind === "answer" && result.answer.key !== key;
  const ok = !stale && result?.kind === "answer" && result.answer.state === "ok" ? result.answer : null;
  const failed =
    result === null || stale
      ? null
      : result.kind === "refused"
        ? showBidi(result.message)
        : result.answer.state === "failed"
          ? `${FAILED[result.answer.reason]}. ${showBidi(result.answer.detail)}`
          : null;

  function status() {
    if (running || result === null) return `Running ${name}.`;
    if (stale) return "The unit changed. Reload the page.";
    if (ok) return `${name} returned ${count(ok.sections.length, "section")}.`;
    return `No answer from ${name}.`;
  }

  const runAgain = (
    <button
      type="button"
      className="btn btn-sm"
      aria-disabled={running || undefined}
      onClick={() => {
        if (running) return;
        retried.current = true;
        ask(true);
      }}
    >
      Run again
    </button>
  );

  function commandLine() {
    if (failed !== null) {
      return (
        <div className="about-failed">
          <p className="about-line">{`Your context command ${name} did not answer: ${failed}`}</p>
          {runAgain}
        </div>
      );
    }
    if (stale && !running) return <p className="about-line">The unit changed while {name} ran. Reload the page.</p>;
    return null;
  }

  function chip() {
    if (asked === null) return null;
    if (running) return <span className="about-chip">{asking}</span>;
    if (failed !== null) return <span className="about-chip about-chip-failed">{name} failed</span>;
    if (stale) return <span className="about-chip about-chip-failed">Reload the page</span>;
    if (ok) return <span className="about-chip">{`${name}: ${count(ok.sections.length, "section")}`}</span>;
    return null;
  }

  const inStack = descriptions.length > 1;
  const more = descriptions.length - 1;

  return (
    <>
      {asked !== null && (
        <p className="sr-only" role="status">
          {status()}
        </p>
      )}
      <details className="about-more">
        <summary ref={summary}>
          <h2 id={heading}>About this change</h2>
          {descriptions.slice(0, 1).map((description) => (
            <span key={description.pr} className="about-excerpt">
              <span className="about-excerpt-text">
                {inStack && <span className="mono">#{description.pr} </span>}
                {excerptOf(description, chars)}
              </span>
              {more > 0 && <span className="about-excerpt-more">+ {more} more</span>}
            </span>
          ))}
          {chip()}
        </summary>
        <div className="about-full">
          {descriptions.some(hasText) && <p className="about-label">From the pull request. prg did not check it.</p>}
          {command.state === "refused" && <p className="about-line">{REFUSED[command.reason]}</p>}
          {asked !== null && commandLine()}
          {descriptions.map((description) => (
            <Description key={description.pr} description={description} inStack={inStack} />
          ))}
          <Folders folders={folders} more={moreFolders} />
          {ok && (
            <>
              <Answered sections={ok.sections} notes={ok.notes} name={name} />
              <div>{runAgain}</div>
            </>
          )}
        </div>
      </details>
    </>
  );
}

export function ContextBlock({
  unitId,
  about,
  api,
  hasGuide,
}: {
  readonly unitId: string;
  readonly about: AboutView;
  readonly api: ContextApi | null;
  readonly hasGuide: boolean;
}) {
  const heading = useId();
  return (
    <section className="about" aria-labelledby={heading}>
      <About
        key={about.command.state === "set" ? about.command.key : about.command.state}
        heading={heading}
        unitId={unitId}
        about={about}
        api={api}
        chars={hasGuide ? LINE_CHARS.guided : LINE_CHARS.unguided}
      />
    </section>
  );
}
