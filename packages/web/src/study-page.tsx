import { showBidi, type StudyAction, type StudyItemView, type StudyLine, type StudyView } from "@prg/core";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { messageOf, useAnnounce, useInShell } from "./app.js";
import { DraftScope, DraftsProvider, useClearDrafts, useHasDraftText } from "./drafts.js";
import type { StudyApi } from "./study-api.js";
import { cardHasSkip, isSettled, StudyItemBody } from "./study-item.js";

type Screen =
  | { readonly kind: "start" }
  | { readonly kind: "item"; readonly index: number; readonly item: StudyItemView | null }
  | { readonly kind: "end" };

type Session = NonNullable<StudyView["session"]>;
type FailurePlace = "load" | "start" | "item" | "footer";
type BusyAction = "load" | "start" | "show" | "item" | "skip" | "next" | "end";

interface Failure {
  readonly message: string;
  readonly place: FailurePlace;
}

const TEACHING_OFF = "Teaching is off in the settings, so there is nothing to study.";

function firstUnsettled(session: Session): number {
  return session.items.findIndex((item) => !isSettled(item.state));
}

function remainingCount(session: Session): number {
  return session.items.filter((item) => !isSettled(item.state)).length;
}

function Heading({ children }: { children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <h2 ref={heading} tabIndex={-1} className="study-item-heading">
      {children}
    </h2>
  );
}

function Line({ line: { title, place }, note }: { line: StudyLine; note: string }) {
  return (
    <li>
      <p className="title">{showBidi(title)}</p>
      <p className="study-list-place">{showBidi(place)}</p>
      <p className="study-list-note">{showBidi(note)}</p>
    </li>
  );
}

function ErrorNotice({
  message,
  busy,
  onRetry,
  onDismiss,
}: {
  readonly message: string;
  readonly busy: boolean;
  readonly onRetry?: () => void;
  readonly onDismiss: () => void;
}) {
  return (
    <div className="error-box">
      <p role="alert" className="error-text">
        {message}
      </p>
      <div className="error-actions">
        {onRetry && (
          <button
            type="button"
            className="btn btn-sm"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) onRetry();
            }}
          >
            Try again
          </button>
        )}
        <button type="button" className="btn btn-sm btn-ghost" onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    </div>
  );
}

function Start({
  view,
  busy,
  starting,
  failure,
  onStart,
  onDismissFailure,
}: {
  readonly view: StudyView;
  readonly busy: boolean;
  readonly starting: boolean;
  readonly failure: Failure | null;
  readonly onStart: () => void;
  readonly onDismissFailure: () => void;
}) {
  const waitingHeading = useId();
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
          <p className="study-plan-summary">
            Up to {next.length} {next.length === 1 ? "item" : "items"}, about 10 minutes.
          </p>
          <ul className="queue study-list">
            {next.map((line, index) => (
              <Line key={index} line={line} note={line.reason} />
            ))}
          </ul>
          <div className="study-end-actions">
            <button
              type="button"
              className="btn btn-primary"
              aria-disabled={busy || undefined}
              onClick={() => {
                if (!busy) onStart();
              }}
            >
              {starting ? "Saving…" : "Start the session"}
            </button>
          </div>
          {failure?.place === "start" && (
            <ErrorNotice message={failure.message} busy={busy} onDismiss={onDismissFailure} />
          )}
        </>
      )}
      {waiting.length > 0 && (
        <section className="study-waiting" aria-labelledby={waitingHeading}>
          <h2 id={waitingHeading} className="study-section-title">
            Waiting
          </h2>
          <ul className="study-waiting-list">
            {waiting.map((text) => (
              <li key={text}>{showBidi(text)}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function End({
  view,
  busy,
  starting,
  failure,
  onStart,
  onDismissFailure,
}: {
  readonly view: StudyView;
  readonly busy: boolean;
  readonly starting: boolean;
  readonly failure: Failure | null;
  readonly onStart: () => void;
  readonly onDismissFailure: () => void;
}) {
  return (
    <>
      <Heading>What was done</Heading>
      <ul className="queue study-list">
        {view.session?.items.map((line, index) => (
          <Line key={index} line={line} note={line.fact} />
        ))}
      </ul>
      <div className="study-end-actions">
        <a className="btn" href="#">
          Back to the queue
        </a>
        {view.next.length > 0 && (
          <button
            type="button"
            className="btn btn-primary"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) onStart();
            }}
          >
            {starting ? "Saving…" : "Start another session"}
          </button>
        )}
      </div>
      {failure?.place === "start" && (
        <ErrorNotice message={failure.message} busy={busy} onDismiss={onDismissFailure} />
      )}
    </>
  );
}

function endWarning(remaining: number, hasDraft: boolean): string {
  if (remaining > 0 && hasDraft) {
    return `${remaining} ${remaining === 1 ? "item remains" : "items remain"} and you have unsaved text.`;
  }
  if (remaining > 0) return `${remaining} ${remaining === 1 ? "item remains" : "items remain"}.`;
  return "You have unsaved text.";
}

function announcementFor(action: StudyAction): string | null {
  switch (action.action) {
    case "skip_item":
      return "Skipped this item.";
    case "end":
      return "Ended the session.";
    case "answer_case":
      return "Saved: answer recorded.";
    case "mark_case":
      return "Saved: points recorded.";
    case "step":
      if (action.step.action === "answer_card") return "Saved: answer recorded.";
      if (action.step.action === "self_mark") return "Saved: points recorded.";
      if (action.step.action === "skip_card") return "Card skipped.";
      if (action.step.action === "card_not_applicable") return "Card marked not applicable.";
      if (action.step.action === "open_card") return "Opened the card.";
      return null;
    default:
      return null;
  }
}

function StudyPageInner({
  study,
  onDueChange,
}: {
  readonly study: StudyApi;
  readonly onDueChange?: ((due: number) => void) | undefined;
}) {
  const inShell = useInShell();
  const parentAnnounce = useAnnounce();
  const [ownStatus, setOwnStatus] = useState("");
  const [view, setView] = useState<StudyView | null>(null);
  const [screen, setScreen] = useState<Screen>({ kind: "start" });
  const [failure, setFailure] = useState<Failure | null>(null);
  const [loadDismissed, setLoadDismissed] = useState(false);
  const [busyAction, setBusyAction] = useState<BusyAction | null>("load");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmSkip, setConfirmSkip] = useState(false);

  const loadSeq = useRef(0);
  const factRef = useRef<HTMLParagraphElement>(null);
  const endBtnRef = useRef<HTMLButtonElement>(null);
  const confirmEndBtnRef = useRef<HTMLButtonElement>(null);
  const skipBtnRef = useRef<HTMLButtonElement>(null);
  const confirmSkipBtnRef = useRef<HTMLButtonElement>(null);
  const prevItemState = useRef<{ readonly key: string; readonly settled: boolean } | null>(null);
  const clearDrafts = useClearDrafts();

  const announce = useCallback(
    (text: string) => {
      if (parentAnnounce) {
        parentAnnounce(text);
        return;
      }
      setOwnStatus("");
      queueMicrotask(() => setOwnStatus(text));
    },
    [parentAnnounce],
  );

  const sessionId = view?.session?.id;
  const hasDraft = useHasDraftText(sessionId !== undefined ? ["study", sessionId] : ["study"]);
  const itemHasDraft = useHasDraftText(
    sessionId !== undefined && screen.kind === "item" ? ["study", sessionId, screen.index] : ["study"],
  );
  const busy = busyAction !== null;

  useEffect(() => {
    if (!inShell) document.title = "Study — prg";
  }, [inShell]);

  useEffect(() => {
    if (confirmEnd) confirmEndBtnRef.current?.focus();
  }, [confirmEnd]);

  useEffect(() => {
    if (confirmSkip) confirmSkipBtnRef.current?.focus();
  }, [confirmSkip]);

  const activeItemKey =
    screen.kind === "item" && view?.session ? `${view.session.id}/${screen.index}` : null;
  const activeSettled = screen.kind === "item" && screen.item !== null && isSettled(screen.item.state);

  useEffect(() => {
    if (activeItemKey === null || screen.kind !== "item" || screen.item === null) return;
    const prev = prevItemState.current;
    if (prev !== null && prev.key === activeItemKey && !prev.settled && activeSettled) {
      if (!document.activeElement?.closest(".card-text")) factRef.current?.focus();
    }
    prevItemState.current = { key: activeItemKey, settled: activeSettled };
  }, [activeItemKey, activeSettled, screen]);

  const act = useCallback(
    async (kind: BusyAction, action: StudyAction, failurePlace: FailurePlace): Promise<StudyView | null> => {
      setBusyAction(kind);
      try {
        const reply = await study.act(action);
        setView(reply.view);
        onDueChange?.(reply.view.due);
        setFailure(null);
        setConfirmEnd(false);
        setConfirmSkip(false);
        const { view: nextView, item } = reply;
        if (item && nextView.session?.over && !isSettled(item.state)) setScreen({ kind: "end" });
        else if (item) setScreen({ kind: "item", index: item.index, item });
        const spoken = announcementFor(action);
        if (spoken !== null) announce(spoken);
        return reply.view;
      } catch (error) {
        setFailure({ message: messageOf(error), place: failurePlace });
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [study, announce, onDueChange],
  );

  const enter = useCallback(
    ({ session }: StudyView) => {
      const index = session ? firstUnsettled(session) : -1;
      if (!session || index < 0) {
        setScreen({ kind: "end" });
        return;
      }
      setConfirmEnd(false);
      setConfirmSkip(false);
      setScreen({ kind: "item", index, item: null });
      void act("show", { action: "show", session: session.id, item: index }, "footer");
    },
    [act],
  );

  const loadView = useCallback(() => {
    const seq = ++loadSeq.current;
    setBusyAction("load");
    setFailure(null);
    setLoadDismissed(false);
    study.view().then(
      (loaded) => {
        if (loadSeq.current !== seq) return;
        setBusyAction(null);
        setView(loaded);
        onDueChange?.(loaded.due);
        const { session, off } = loaded;
        if (session?.over) setScreen({ kind: "end" });
        else if (session && !off) enter(loaded);
        else setScreen({ kind: "start" });
      },
      (error: unknown) => {
        if (loadSeq.current !== seq) return;
        setBusyAction(null);
        setFailure({ message: messageOf(error), place: "load" });
      },
    );
  }, [study, enter, onDueChange]);

  useEffect(() => {
    loadView();
    return () => {
      loadSeq.current++;
    };
  }, [loadView]);

  async function start() {
    const started = await act("start", { action: "start" }, "start");
    if (started) enter(started);
  }

  async function finishSession(session: string) {
    if (await act("end", { action: "end", session }, "footer")) {
      clearDrafts(["study", session]);
      setScreen({ kind: "end" });
    }
  }

  function requestEnd(session: Session) {
    if (busy) return;
    if (remainingCount(session) > 0 || hasDraft) {
      setConfirmSkip(false);
      setConfirmEnd(true);
      return;
    }
    void finishSession(session.id);
  }

  function cancelEnd() {
    if (busy) return;
    setConfirmEnd(false);
    queueMicrotask(() => endBtnRef.current?.focus());
  }

  async function skipItem(session: string, index: number, clear: boolean) {
    const next = await act("skip", { action: "skip_item", session, item: index }, "footer");
    if (next && clear) clearDrafts(["study", session, index]);
  }

  function requestSkip(session: string, index: number) {
    if (busy) return;
    if (itemHasDraft) {
      setConfirmEnd(false);
      setConfirmSkip(true);
      return;
    }
    void skipItem(session, index, false);
  }

  function cancelSkip() {
    if (busy) return;
    setConfirmSkip(false);
    queueMicrotask(() => skipBtnRef.current?.focus());
  }

  function itemScreen(session: Session, index: number, item: StudyItemView | null) {
    const line = session.items[index];
    if (!line) return null;
    const at = { session: session.id, item: index };
    const took = async (action: StudyAction) => (await act("item", action, "item")) !== null;
    const next = firstUnsettled(session);
    const remaining = remainingCount(session);
    const settled = item !== null && isSettled(item.state);

    return (
      <DraftScope scope={["study", session.id, index]}>
        <div key={`${session.id}/${index}`}>
          <Heading>
            Item {index + 1} of {session.items.length}
          </Heading>
          <p className="study-reason">{showBidi(line.reason)}</p>
          {item === null && busy && <p className="loading-line">Loading…</p>}
          {item && (
            <StudyItemBody
              item={item}
              busy={busy}
              onCard={(step) => took({ action: "step", ...at, step })}
              onAnswer={(words) => took({ action: "answer_case", ...at, words })}
              onMark={(ticked) => took({ action: "mark_case", ...at, ticked })}
            />
          )}
          {failure?.place === "item" && (
            <ErrorNotice message={failure.message} busy={busy} onDismiss={() => setFailure(null)} />
          )}
          {settled && (
            <p ref={factRef} tabIndex={-1} className="study-fact">
              {showBidi(line.fact)}
            </p>
          )}
          <div className="study-footer">
            <div className="study-item-actions">
              {item === null && !busy && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => void act("show", { action: "show", ...at }, "footer")}
                >
                  Try again
                </button>
              )}
              {item && !settled && !cardHasSkip(item) && (
                confirmSkip ? (
                  <div className="study-skip-confirm">
                    <p>Skip and discard your text?</p>
                    <button
                      ref={confirmSkipBtnRef}
                      type="button"
                      className="btn btn-sm"
                      aria-disabled={busy || undefined}
                      onClick={() => {
                        if (!busy) void skipItem(session.id, index, true);
                      }}
                    >
                      {busyAction === "skip" ? "Saving…" : "Skip and discard"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      aria-disabled={busy || undefined}
                      onClick={cancelSkip}
                    >
                      Keep writing
                    </button>
                  </div>
                ) : (
                  <button
                    ref={skipBtnRef}
                    type="button"
                    className="btn"
                    aria-disabled={busy || undefined}
                    onClick={() => requestSkip(session.id, index)}
                  >
                    {busyAction === "skip" ? "Saving…" : "Skip this item"}
                  </button>
                )
              )}
              {settled && (
                <button
                  type="button"
                  className="btn btn-primary"
                  aria-disabled={busy || undefined}
                  onClick={() => {
                    if (busy) return;
                    if (next < 0) void finishSession(session.id);
                    else void act("next", { action: "show", session: session.id, item: next }, "footer");
                  }}
                >
                  {busyAction === "next" || (next < 0 && busyAction === "end")
                    ? "Saving…"
                    : next < 0
                      ? "See what was done"
                      : "Next item"}
                </button>
              )}
            </div>
            <div className="study-session-actions">
              {confirmEnd ? (
                <div className="study-end-confirm">
                  <p>{endWarning(remaining, hasDraft)}</p>
                  <button
                    ref={confirmEndBtnRef}
                    type="button"
                    className="btn btn-sm"
                    aria-disabled={busy || undefined}
                    onClick={() => {
                      if (!busy) void finishSession(session.id);
                    }}
                  >
                    {busyAction === "end" ? "Saving…" : "End the session now"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    aria-disabled={busy || undefined}
                    onClick={cancelEnd}
                  >
                    Keep studying
                  </button>
                </div>
              ) : (
                <button
                  ref={endBtnRef}
                  type="button"
                  className="btn btn-quiet"
                  aria-disabled={busy || undefined}
                  onClick={() => requestEnd(session)}
                >
                  {busyAction === "end" ? "Saving…" : "End the session"}
                </button>
              )}
            </div>
          </div>
          {failure?.place === "footer" && (
            <ErrorNotice message={failure.message} busy={busy} onDismiss={() => setFailure(null)} />
          )}
        </div>
      </DraftScope>
    );
  }

  function body(loaded: StudyView) {
    if (screen.kind === "end") {
      return (
        <End
          view={loaded}
          busy={busy}
          starting={busyAction === "start"}
          failure={failure}
          onStart={() => void start()}
          onDismissFailure={() => setFailure(null)}
        />
      );
    }
    if (screen.kind === "item" && loaded.session) return itemScreen(loaded.session, screen.index, screen.item);
    return (
      <Start
        view={loaded}
        busy={busy}
        starting={busyAction === "start"}
        failure={failure}
        onStart={() => void start()}
        onDismissFailure={() => setFailure(null)}
      />
    );
  }

  return (
    <div className="study-wrap">
      {!parentAnnounce && (
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {ownStatus}
        </div>
      )}
      {!inShell && (
        <a className="study-back-link" href="#">
          Queue
        </a>
      )}
      <header className="study-head">
        <h1>Study</h1>
      </header>
      {view ? (
        body(view)
      ) : failure?.place === "load" ? (
        <ErrorNotice
          message={failure.message}
          busy={busy}
          onRetry={loadView}
          onDismiss={() => {
            setFailure(null);
            setLoadDismissed(true);
          }}
        />
      ) : loadDismissed ? (
        <button type="button" className="btn" onClick={loadView}>
          Try again
        </button>
      ) : (
        <p className="loading-line">Loading…</p>
      )}
    </div>
  );
}

export function StudyPage({
  study,
  onDueChange,
}: {
  study: StudyApi;
  onDueChange?: ((due: number) => void) | undefined;
}) {
  return (
    <DraftsProvider>
      <StudyPageInner study={study} onDueChange={onDueChange} />
    </DraftsProvider>
  );
}
