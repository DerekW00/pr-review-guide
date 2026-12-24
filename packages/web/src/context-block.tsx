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
const SECTIONS_OPEN = 2;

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
        <li key={index} data-depth={block.depth}>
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

function Description({
  description: { pr, author, preview, full },
  inStack,
}: {
  readonly description: DescriptionView;
  readonly inStack: boolean;
}) {
  const [all, setAll] = useState(false);
  const labelId = useId();
  const content = useId();
  const short = preview ?? full;
  const whole = full ?? preview;
  if (short === null || whole === null) {
    return (
      <p className="about-line">
        {inStack && <span className="mono">#{pr} </span>}
        <span>This pull request has no description.</span>
      </p>
    );
  }
  const view = all ? whole : short;
  const more = !sameText(short, whole);
  const left = leftOut(whole.left);
  const openedBy = author === null ? "" : `, opened by ${showBidi(author)}`;
  return (
    <div className="about-description">
      <p id={labelId} className="about-label">
        {`Description of #${pr}${openedBy}. A person, an agent or a bot may have written it. prg did not check it against the code.`}
      </p>
      <div id={content} className="about-body">
        <Blocks blocks={view.blocks} />
      </div>
      {left !== null && <p className="about-label">{left}</p>}
      {whole.cut && (all || !more) && <p className="about-label">The rest of the description is not shown.</p>}
      {more && (
        <button
          type="button"
          className="btn btn-sm btn-quiet"
          aria-expanded={all}
          aria-controls={content}
          aria-describedby={labelId}
          onClick={() => setAll((open) => !open)}
        >
          {all ? "Show less" : "Show all"}
        </button>
      )}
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
  open,
}: {
  readonly section: ContextSection;
  readonly name: string;
  readonly open: boolean;
}) {
  return (
    <details className="about-section" open={open}>
      <summary>
        {showBidi(title)}
        {asOf !== undefined && <span className="meta"> as of {showBidi(asOf)}</span>}
      </summary>
      <p className="about-label">
        {`From your context command ${showBidi(name)} · ${showBidi(source)}. prg did not write or check it. It may include model text.`}
      </p>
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
  closed,
}: {
  readonly sections: readonly ContextSection[];
  readonly notes: readonly string[];
  readonly name: string;
  readonly closed: boolean;
}) {
  const content = (
    <>
      {sections.length === 0 && (
        <p className="about-line">Your context command {showBidi(name)} returned no sections.</p>
      )}
      {sections.map((section, index) => (
        <Section key={index} section={section} name={name} open={index < SECTIONS_OPEN} />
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
        prg does not send the description or this output to a model. It cannot see what your command does.
      </p>
    </>
  );
  if (!closed) return content;
  return (
    <details className="about-section">
      <summary>Context is ready ({count(sections.length, "section")})</summary>
      {content}
    </details>
  );
}

type Result =
  | { readonly kind: "answer"; readonly answer: CommandAnswer; readonly scrolled: boolean }
  | { readonly kind: "refused"; readonly message: string };

function Command({
  unitId,
  name,
  commandKey,
  api,
}: {
  readonly unitId: string;
  readonly name: string;
  readonly commandKey: string;
  readonly api: ContextApi;
}) {
  const [running, setRunning] = useState(true);
  const [result, setResult] = useState<Result | null>(null);
  const request = useRef<AbortController | null>(null);
  const region = useRef<HTMLDivElement>(null);
  const retried = useRef(false);

  const ask = useCallback(
    (again: boolean) => {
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
        (answer) => settle({ kind: "answer", answer, scrolled: window.scrollY > 0 }),
        (error: unknown) => settle({ kind: "refused", message: messageOf(error) }),
      );
    },
    [api, unitId],
  );

  useEffect(() => {
    ask(false);
    return () => request.current?.abort();
  }, [ask]);

  useLayoutEffect(() => {
    if (running || !retried.current) return;
    retried.current = false;
    if (document.activeElement === document.body) region.current?.focus();
  }, [running]);

  const asking = `Asking ${showBidi(name)}…`;

  function content() {
    if (result === null) return <p className="loading-line">{asking}</p>;
    if (result.kind === "answer" && result.answer.key !== commandKey) {
      return <p className="about-line">The unit changed while {showBidi(name)} ran. Reload the page.</p>;
    }
    if (result.kind === "answer" && result.answer.state === "ok") {
      const { sections, notes } = result.answer;
      return <Answered sections={sections} notes={notes} name={name} closed={result.scrolled} />;
    }
    const why =
      result.kind === "refused"
        ? showBidi(result.message)
        : result.answer.state === "failed"
          ? `${FAILED[result.answer.reason]}. ${showBidi(result.answer.detail)}`
          : "";
    return (
      <div className="about-failed">
        <p className="about-line">
          {running ? asking : `Your context command ${showBidi(name)} did not answer: ${why}`}
        </p>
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
      </div>
    );
  }

  return (
    <div ref={region} tabIndex={-1}>
      {content()}
    </div>
  );
}

export function ContextBlock({
  unitId,
  about: { descriptions, folders, moreFolders, command },
  api,
}: {
  readonly unitId: string;
  readonly about: AboutView;
  readonly api: ContextApi | null;
}) {
  const heading = useId();
  return (
    <section className="about" aria-labelledby={heading}>
      <h2 id={heading}>About this change</h2>
      {descriptions.map((description) => (
        <Description key={description.pr} description={description} inStack={descriptions.length > 1} />
      ))}
      <Folders folders={folders} more={moreFolders} />
      {command.state === "refused" && <p className="about-line">{REFUSED[command.reason]}</p>}
      {command.state === "set" && api !== null && (
        <Command key={command.key} unitId={unitId} name={command.name} commandKey={command.key} api={api} />
      )}
    </section>
  );
}
