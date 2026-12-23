import { showBidi, type StudyAction, type StudyItemView, type StudyLine, type StudyView } from "@prg/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { StudyApi } from "./study-api.js";
import { cardHasSkip, isSettled, StudyItemBody } from "./study-item.js";

type Screen =
  | { readonly kind: "start" }
  | { readonly kind: "item"; readonly index: number; readonly item: StudyItemView | null }
  | { readonly kind: "end" };

type Session = NonNullable<StudyView["session"]>;

const TEACHING_OFF = "Teaching is off in the settings, so there is nothing to study.";

function firstUnsettled(session: Session): number {
  return session.items.findIndex((item) => !isSettled(item.state));
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function Heading({ children }: { children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <h2 ref={heading} tabIndex={-1}>
      {children}
    </h2>
  );
}

function Line({ line: { title, place }, note }: { line: StudyLine; note: string }) {
  return (
    <li>
      <p className="title">{showBidi(title)}</p>
      <p>{showBidi(place)}</p>
      <p>{showBidi(note)}</p>
    </li>
  );
}

function Start({ view, busy, onStart }: { view: StudyView; busy: boolean; onStart: () => void }) {
  const { off, next, waiting } = view;
  if (off) return <p>{TEACHING_OFF}</p>;
  return (
    <>
      {next.length === 0 ? (
        <p>
          {waiting.length > 0 ? "No item can be shown now." : "Nothing is due, and no new card or case is left."}
        </p>
      ) : (
        <>
          <p>
            Up to {next.length} {next.length === 1 ? "item" : "items"}, about 10 minutes.
          </p>
          <ul className="queue">
            {next.map((line, index) => (
              <Line key={index} line={line} note={line.reason} />
            ))}
          </ul>
          <button type="button" disabled={busy} onClick={onStart}>
            Start the session
          </button>
        </>
      )}
      {waiting.map((text) => (
        <p key={text}>{showBidi(text)}</p>
      ))}
    </>
  );
}

function End({ view, busy, onStart }: { view: StudyView; busy: boolean; onStart: () => void }) {
  return (
    <>
      <Heading>What was done</Heading>
      <ul className="queue">
        {view.session?.items.map((line, index) => (
          <Line key={index} line={line} note={line.fact} />
        ))}
      </ul>
      <p>
        <a href="#">Back to the queue</a>
      </p>
      {view.next.length > 0 && (
        <button type="button" disabled={busy} onClick={onStart}>
          Start another session
        </button>
      )}
    </>
  );
}

export function StudyPage({ study }: { study: StudyApi }) {
  const [view, setView] = useState<StudyView | null>(null);
  const [screen, setScreen] = useState<Screen>({ kind: "start" });
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(action: StudyAction): Promise<StudyView | null> {
    setBusy(true);
    try {
      const reply = await study.act(action);
      setView(reply.view);
      setFailure(null);
      const { view, item } = reply;
      if (item && view.session?.over && !isSettled(item.state)) setScreen({ kind: "end" });
      else if (item) setScreen({ kind: "item", index: item.index, item });
      return reply.view;
    } catch (error) {
      setFailure(messageOf(error));
      return null;
    } finally {
      setBusy(false);
    }
  }

  function enter({ session }: StudyView) {
    const index = session ? firstUnsettled(session) : -1;
    if (!session || index < 0) {
      setScreen({ kind: "end" });
      return;
    }
    setScreen({ kind: "item", index, item: null });
    void act({ action: "show", session: session.id, item: index });
  }

  useEffect(() => {
    let shown = true;
    study.view().then(
      (loaded) => {
        if (!shown) return;
        setView(loaded);
        const { session, off } = loaded;
        if (session?.over) setScreen({ kind: "end" });
        else if (session && !off) enter(loaded);
      },
      (error: unknown) => shown && setFailure(messageOf(error)),
    );
    return () => {
      shown = false;
    };
  }, [study]);

  async function start() {
    const started = await act({ action: "start" });
    if (started) enter(started);
  }

  async function end(session: string) {
    if (await act({ action: "end", session })) setScreen({ kind: "end" });
  }

  function itemScreen(session: Session, index: number, item: StudyItemView | null) {
    const line = session.items[index];
    if (!line) return null;
    const at = { session: session.id, item: index };
    const took = async (action: StudyAction) => (await act(action)) !== null;
    const next = firstUnsettled(session);
    return (
      <div key={`${session.id}/${index}`}>
        <Heading>
          Item {index + 1} of {session.items.length}
        </Heading>
        <p>{showBidi(line.reason)}</p>
        {item === null && busy && <p>Loading…</p>}
        {item && (
          <StudyItemBody
            item={item}
            busy={busy}
            onCard={(step) => took({ action: "step", ...at, step })}
            onAnswer={(words) => took({ action: "answer_case", ...at, words })}
            onMark={(ticked) => took({ action: "mark_case", ...at, ticked })}
          />
        )}
        {item && isSettled(item.state) && <p>{showBidi(line.fact)}</p>}
        <div className="marks">
          {item === null && !busy && (
            <button type="button" onClick={() => void act({ action: "show", ...at })}>
              Try again
            </button>
          )}
          {item && !isSettled(item.state) && !cardHasSkip(item) && (
            <button type="button" disabled={busy} onClick={() => void act({ action: "skip_item", ...at })}>
              Skip this item
            </button>
          )}
          {item && isSettled(item.state) && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void (next < 0 ? end(session.id) : act({ action: "show", session: session.id, item: next }))
              }
            >
              {next < 0 ? "See what was done" : "Next item"}
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => void end(session.id)}>
            End the session
          </button>
        </div>
      </div>
    );
  }

  function body(view: StudyView) {
    if (screen.kind === "end") return <End view={view} busy={busy} onStart={() => void start()} />;
    if (screen.kind === "item" && view.session) return itemScreen(view.session, screen.index, screen.item);
    return <Start view={view} busy={busy} onStart={() => void start()} />;
  }

  return (
    <>
      <a href="#">Queue</a>
      <h1>Study</h1>
      <div className="bar">
        {failure !== null && (
          <p role="alert" className="failure">
            {failure}
          </p>
        )}
      </div>
      {view ? body(view) : failure === null && <p>Loading…</p>}
    </>
  );
}
