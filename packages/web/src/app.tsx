import { keepOrder, moveUnit, rankUnits, showBidi, type QueueUnit, type QueueView } from "@prg/core";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { Api } from "./api.js";
import type { ContextApi } from "./context-api.js";
import { DraftScope, DraftsProvider } from "./drafts.js";
import { GuideRunsProvider } from "./generate-guide.js";
import { KEYS } from "./keys.js";
import type { LiveApi } from "./live-stream.js";
import { isStudy, readHash, STUDY_HASH } from "./location.js";
import { QueueScreen } from "./queue-screen.js";
import type { StudyApi } from "./study-api.js";
import { StudyPage } from "./study-page.js";
import { lettersArePaused, useTypingGuard } from "./typing-guard.js";
import { takesLetters } from "./typing-target.js";
import { UnitScreen } from "./unit-screen.js";
import { LiveSessionProvider } from "./use-ask.js";
import type { WritersApi } from "./writers-api.js";

const SERVER_STOPPED = "The prg server does not answer. Start it again with prg open.";

export function messageOf(error: unknown): string {
  if (error instanceof TypeError) return SERVER_STOPPED;
  return error instanceof Error ? error.message : String(error);
}

const ShellContext = createContext(false);
const AnnounceContext = createContext<((text: string) => void) | null>(null);
const WrapContext = createContext(false);

export function useInShell(): boolean {
  return useContext(ShellContext);
}

export function useAnnounce(): ((text: string) => void) | null {
  return useContext(AnnounceContext);
}

export function useWrapLines(): boolean {
  return useContext(WrapContext);
}

function onHashChange(changed: () => void): () => void {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
}

function KeysDialog({ onClose }: { readonly onClose: () => void }) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  return (
    <div
      className="keys-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="keys-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(event) => {
          if (event.key === "Tab") {
            event.preventDefault();
            closeRef.current?.focus();
          }
        }}
      >
        <div className="dialog-head">
          <h2 id={titleId}>Keyboard shortcuts</h2>
          <button ref={closeRef} type="button" className="btn btn-sm btn-quiet" onClick={onClose}>
            Close <kbd>Esc</kbd>
          </button>
        </div>
        <div className="dialog-body">
          <table className="key-table">
            <tbody>
              {KEYS.map(({ key, label }) => (
                <tr key={key}>
                  <td>
                    <kbd>{key}</kbd>
                  </td>
                  <td>{label}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="dialog-note">Keys are paused while typing in an answer or text field.</p>
        </div>
      </div>
    </div>
  );
}

interface QueueState {
  readonly view: QueueView | null;
  readonly loading: boolean;
  readonly tried: boolean;
  readonly error: string | null;
  readonly lastHidden: QueueUnit | null;
}

function isRanked(items: readonly QueueUnit[]): boolean {
  return rankUnits(items).every(({ id }, index) => id === items[index]?.id);
}

function QueueLoading({
  error,
  loading,
  tried,
  onRetry,
  onDismiss,
}: {
  readonly error: string | null;
  readonly loading: boolean;
  readonly tried: boolean;
  readonly onRetry: () => void;
  readonly onDismiss: () => void;
}) {
  return (
    <div className="queue-wrap">
      <header className="queue-head">
        <div className="queue-head-main">
          <h1>Queue</h1>
        </div>
      </header>
      {error !== null ? (
        <div className="error-box">
          <p role="alert" className="error-text">
            {error}
          </p>
          <div className="error-actions">
            <button
              type="button"
              className="btn btn-sm"
              aria-disabled={loading || undefined}
              onClick={() => {
                if (!loading) onRetry();
              }}
            >
              Try again
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={onDismiss}>
              Dismiss
            </button>
          </div>
        </div>
      ) : loading || !tried ? (
        <p className="loading-line">Loading…</p>
      ) : (
        <button type="button" className="btn" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function App({
  api,
  study = null,
  live = null,
  context = null,
  writers = null,
  now,
}: {
  api: Api | null;
  study?: StudyApi | null;
  live?: LiveApi | null;
  context?: ContextApi | null;
  writers?: WritersApi | null;
  now?: (() => number) | undefined;
}) {
  const hash = useSyncExternalStore(onHashChange, () => window.location.hash);
  const { unit } = readHash(hash);
  const onStudy = unit === null && study !== null && isStudy(hash);
  const onQueue = unit === null && !onStudy;

  const [queueState, setQueueState] = useState<QueueState>({
    view: null,
    loading: false,
    tried: false,
    error: null,
    lastHidden: null,
  });
  const queueSeq = useRef(0);
  const queueLoads = useRef(0);
  const queueLoaded = useRef(0);
  const rankNext = useRef(false);
  const studySeq = useRef(0);
  const mountedRef = useRef(true);
  const [studyLabel, setStudyLabel] = useState<string | null>(null);
  const [wrapLines, setWrapLines] = useState(true);
  const [keysOpen, setKeysOpen] = useState(false);
  const [status, setStatus] = useState("");
  const keysButtonRef = useRef<HTMLButtonElement>(null);
  const focusBeforeKeys = useRef<HTMLElement | null>(null);
  useTypingGuard();

  const announce = useCallback((text: string) => {
    setStatus("");
    queueMicrotask(() => setStatus(text));
  }, []);

  const loadQueue = useCallback(
    async (explicit = false) => {
      if (!api) return;
      const seq = ++queueSeq.current;
      if (explicit) rankNext.current = true;
      queueLoads.current += 1;
      setQueueState((before) => ({ ...before, loading: true, error: null }));
      try {
        const loaded = await api.queue();
        if (queueSeq.current !== seq) return;
        const ranked = rankNext.current;
        rankNext.current = false;
        setQueueState((before) => ({
          ...before,
          view: ranked || !before.view ? loaded : { ...loaded, items: keepOrder(before.view.items, loaded.items) },
          loading: false,
          tried: true,
        }));
        if (ranked) announce("Queue updated.");
      } catch (error) {
        if (queueSeq.current !== seq) return;
        rankNext.current = false;
        setQueueState((before) => ({ ...before, loading: false, tried: true, error: messageOf(error) }));
      } finally {
        queueLoads.current -= 1;
        queueLoaded.current += 1;
      }
    },
    [api, announce],
  );

  const hideUnit = useCallback(
    async (unit: QueueUnit, hidden: boolean) => {
      if (!api) return;
      const loadedBefore = queueLoaded.current;
      try {
        await api.hide({ prs: unit.prs.map(({ ref }) => `${ref.owner}/${ref.repo}#${ref.number}`), hidden });
      } catch (error) {
        setQueueState((before) => ({ ...before, error: messageOf(error) }));
        return;
      }
      setQueueState((before) => ({
        ...before,
        view: before.view && moveUnit(before.view, unit.id, hidden),
        lastHidden: hidden ? unit : null,
      }));
      announce(hidden ? `Hidden: ${unit.id}.` : `${unit.id} is in the queue again.`);
      if (queueLoads.current > 0 || queueLoaded.current !== loadedBefore) void loadQueue();
    },
    [api, announce, loadQueue],
  );

  useEffect(() => {
    if (!api || !onQueue) return;
    setQueueState((before) => ({ ...before, lastHidden: null }));
    void loadQueue();
  }, [api, onQueue, loadQueue]);

  const queueItems = queueState.view?.items;
  const orderChanged = useMemo(() => queueItems !== undefined && !isRanked(queueItems), [queueItems]);

  const showNewOrder = useCallback(() => {
    setQueueState((before) => ({
      ...before,
      view: before.view && { ...before.view, items: rankUnits(before.view.items) },
    }));
    announce("New order shown.");
  }, [announce]);

  useEffect(() => {
    if (onQueue && orderChanged) announce("The order changed.");
  }, [onQueue, orderChanged, announce]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const applyStudyDue = useCallback((due: number) => {
    studySeq.current += 1;
    setStudyLabel(`Study (${due} due)`);
  }, []);

  const refreshStudy = useCallback(() => {
    if (!api || !study) {
      studySeq.current += 1;
      setStudyLabel(null);
      return;
    }
    const seq = ++studySeq.current;
    study.view().then(
      ({ due }) => {
        if (mountedRef.current && studySeq.current === seq) setStudyLabel(`Study (${due} due)`);
      },
      () => {
        if (mountedRef.current && studySeq.current === seq) setStudyLabel((before) => before ?? "Study");
      },
    );
  }, [api, study]);

  useEffect(() => {
    refreshStudy();
  }, [onQueue, refreshStudy]);

  const unitApi = useMemo<Api | null>(() => {
    if (!api) return null;
    if (!study) return api;
    return {
      ...api,
      act: async (unitId, action) => {
        const next = await api.act(unitId, action);
        if (action.action === "close") refreshStudy();
        return next;
      },
    };
  }, [api, study, refreshStudy]);

  useEffect(() => {
    if (!api) document.title = "prg";
    else if (unit !== null) document.title = `${showBidi(unit)} — prg`;
    else if (onStudy) document.title = "Study — prg";
    else document.title = "Queue — prg";
  }, [api, unit, onStudy]);

  const closeKeys = useCallback(() => {
    setKeysOpen(false);
    const target = focusBeforeKeys.current ?? keysButtonRef.current;
    focusBeforeKeys.current = null;
    queueMicrotask(() => target?.focus());
  }, []);

  const toggleKeys = useCallback(() => {
    setKeysOpen((open) => {
      if (open) {
        const target = focusBeforeKeys.current ?? keysButtonRef.current;
        focusBeforeKeys.current = null;
        queueMicrotask(() => target?.focus());
        return false;
      }
      focusBeforeKeys.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      return true;
    });
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.isComposing) return;
      if (event.key === "Escape" && keysOpen) {
        event.preventDefault();
        closeKeys();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (takesLetters(event.target) || takesLetters(document.activeElement) || lettersArePaused()) return;
      if (event.key === "?") {
        event.preventDefault();
        toggleKeys();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [keysOpen, closeKeys, toggleKeys]);

  if (!api) {
    return (
      <div className="app-shell">
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {status}
        </div>
        <main className="app-main app-main-empty">
          <div className="empty-state">
            <p>Start the page with prg open</p>
          </div>
        </main>
      </div>
    );
  }

  const showWrap = unit !== null || onStudy;
  const mainKind = unit !== null ? "app-main-unit" : onStudy ? "app-main-study" : "app-main-queue";

  return (
    <DraftsProvider>
      <ShellContext value={true}>
        <AnnounceContext value={announce}>
          <LiveSessionProvider onAnnounce={announce}>
            <GuideRunsProvider>
            <WrapContext value={wrapLines}>
            <div className={`app-shell${wrapLines ? " is-wrap-lines" : ""}`}>
            <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
              {status}
            </div>
            <header className="topbar">
              <div className="topbar-left">
                <a className="brand" href="#">
                  prg
                </a>
                <nav aria-label="Primary">
                  <a className="nav-link" href="#" aria-current={onQueue ? "page" : undefined}>
                    Queue
                  </a>
                  {study && (
                    <span className="nav-study-slot">
                      {studyLabel !== null && (
                        <a className="nav-link" href={STUDY_HASH} aria-current={onStudy ? "page" : undefined}>
                          {studyLabel}
                        </a>
                      )}
                    </span>
                  )}
                </nav>
                {unit !== null && (
                  <>
                    <span className="nav-sep" aria-hidden="true">
                      /
                    </span>
                    <span className="nav-crumb">{showBidi(unit)}</span>
                  </>
                )}
              </div>
              <div className="topbar-right">
                {showWrap && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={wrapLines}
                    className="btn btn-sm wrap-switch"
                    onClick={() => setWrapLines((on) => !on)}
                  >
                    <span className="wrap-switch-dot" aria-hidden="true" />
                    Wrap lines
                  </button>
                )}
                <button
                  ref={keysButtonRef}
                  type="button"
                  className="btn btn-sm btn-ghost"
                  aria-label="Keyboard shortcuts"
                  aria-expanded={keysOpen}
                  onClick={toggleKeys}
                >
                  <kbd>?</kbd>
                </button>
              </div>
            </header>
            <main className={`app-main ${mainKind}`}>
              {unit !== null && unitApi !== null ? (
                <DraftScope scope={["unit", unit]}>
                  <UnitScreen key={unit} id={unit} api={unitApi} live={live} context={context} writers={writers} now={now} />
                </DraftScope>
              ) : onStudy && study ? (
                <StudyPage study={study} onDueChange={applyStudyDue} />
              ) : queueState.view ? (
                <QueueScreen
                  view={queueState.view}
                  refreshing={queueState.loading}
                  error={queueState.error}
                  lastHidden={queueState.lastHidden}
                  onHide={(unit, hidden) => void hideUnit(unit, hidden)}
                  orderChanged={orderChanged}
                  onShowOrder={showNewOrder}
                  onRefresh={() => void loadQueue(true)}
                  onDismissError={() => setQueueState((before) => ({ ...before, error: null }))}
                />
              ) : (
                <QueueLoading
                  error={queueState.error}
                  loading={queueState.loading}
                  tried={queueState.tried}
                  onRetry={() => void loadQueue(true)}
                  onDismiss={() => setQueueState((before) => ({ ...before, error: null }))}
                />
              )}
            </main>
            {keysOpen && <KeysDialog onClose={closeKeys} />}
          </div>
          </WrapContext>
          </GuideRunsProvider>
          </LiveSessionProvider>
        </AnnounceContext>
      </ShellContext>
    </DraftsProvider>
  );
}
