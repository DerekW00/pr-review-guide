import {
  ASK_LIMITS,
  type AskRequest,
  type AskScope,
  type CiteView,
  type DayUsage,
  type Effort,
  type LineRange,
  type ModelError,
  type ModelView,
  type PartKey,
  type TokenUsage,
} from "@prg/core";
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useDraftActions, useSharedToday } from "./drafts.js";
import type { LiveApi } from "./live-stream.js";
import { hunkId, samePart } from "./parts.js";

export type AnswerPart =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "cite"; readonly cite: CiteView }
  | { readonly kind: "bad_cite"; readonly raw: string }
  | { readonly kind: "removed"; readonly reason: string };

export interface AskSentInfo {
  readonly hunks: number;
  readonly listedOnly: number;
  readonly chars: number;
  readonly model: string;
  readonly effort: Effort;
  readonly scope: AskScope;
  readonly turn: number;
  readonly host?: string;
}

export type AskTurnStatus = "streaming" | "complete" | "cut_off" | "stopped" | "error";

export interface AskTurn {
  readonly id: number;
  readonly question: string;
  readonly requestedScope: AskScope;
  readonly status: AskTurnStatus;
  readonly sent: AskSentInfo | null;
  readonly isHint: boolean;
  readonly parts: readonly AnswerPart[];
  readonly badCites: number;
  readonly model: string | null;
  readonly usage: TokenUsage | null;
  readonly error: ModelError | null;
}

export interface AskThread {
  readonly id: number;
  readonly part: PartKey;
  readonly path: string;
  readonly lines: LineRange;
  readonly requestedScope: AskScope;
  readonly scope: AskScope | null;
  readonly serverThreadId: string | null;
  readonly turns: readonly AskTurn[];
}

export type SkipPending = (agreed: string) => Promise<boolean | void> | boolean | void;

export interface UseAskOptions {
  readonly unitRef: string;
  readonly part: PartKey;
  readonly path: string;
  readonly lines: LineRange;
  readonly model: ModelView;
  readonly api: LiveApi;
  readonly onSkipPending?: SkipPending | undefined;
  readonly onAnnounce?: ((text: string) => void) | undefined;
}

export interface UseAskState {
  readonly question: string;
  readonly setQuestion: (value: string) => void;
  readonly scope: AskScope;
  readonly setScope: (scope: AskScope) => void;
  readonly threads: readonly AskThread[];
  readonly streaming: boolean;
  readonly skipping: boolean;
  readonly today: DayUsage;
  readonly continuesThread: boolean;
  readonly announcement: string;
  readonly ask: (overrideQuestion?: string) => Promise<void>;
  readonly stop: () => void;
  readonly skipPendingAndAskAgain: (questionText: string, agreed: string) => Promise<void>;
  readonly registerField?: ((element: HTMLTextAreaElement | null) => void) | undefined;
  readonly consumeFocus?: ((seq: number) => boolean) | undefined;
  readonly restoreFocusSeq?: number | undefined;
  readonly consumeRestoreFocus?: ((seq: number) => boolean) | undefined;
}

interface AskEntry {
  readonly open: boolean;
  readonly question: string;
  readonly scope: AskScope;
  readonly threads: readonly AskThread[];
  readonly streaming: boolean;
  readonly skipping: boolean;
  readonly focusSeq: number;
  readonly restoreFocusSeq: number;
}

const EMPTY_ENTRY: AskEntry = {
  open: false,
  question: "",
  scope: "hunk",
  threads: [],
  streaming: false,
  skipping: false,
  focusSeq: 0,
  restoreFocusSeq: 0,
};

function entryKeyOf(unitRef: string, hunk: string): string {
  return `${unitRef}\0${hunk}`;
}

function entryKey(unitRef: string, part: PartKey): string {
  return entryKeyOf(unitRef, hunkId(part));
}

function appendText(parts: readonly AnswerPart[], text: string): readonly AnswerPart[] {
  const last = parts.at(-1);
  if (last?.kind === "text") {
    return [...parts.slice(0, -1), { kind: "text", text: last.text + text }];
  }
  return [...parts, { kind: "text", text }];
}

export function threadsHaveAnswer(threads: readonly AskThread[]): boolean {
  return threads.some((thread) =>
    thread.turns.some(
      (turn) => turn.error?.code !== "model_refused" && (turn.sent !== null || turn.parts.length > 0),
    ),
  );
}

function continuedThread(threads: readonly AskThread[], part: PartKey, scope: AskScope): AskThread | null {
  const last = threads.at(-1);
  if (!last || last.serverThreadId === null) return null;
  return samePart(last.part, part) && last.requestedScope === scope && last.scope === scope ? last : null;
}

interface StreamTarget {
  readonly unitRef: string;
  readonly part: PartKey;
  readonly path: string;
  readonly lines: LineRange;
  readonly scope: AskScope;
  readonly askedText: string;
  readonly overrideQuestion: string | undefined;
  readonly api: LiveApi;
  readonly controller: AbortController;
  readonly threadId: number;
  readonly turnId: number;
  readonly serverThread: string | null;
  readonly isMounted: () => boolean;
  readonly getQuestion: () => string;
  readonly setQuestion: (value: string) => void;
  readonly onBeforeSent: () => void;
  readonly updateThread: (threadId: number, updater: (thread: AskThread) => AskThread) => void;
  readonly updateTurn: (threadId: number, turnId: number, updater: (turn: AskTurn) => AskTurn) => void;
  readonly onToday: (today: DayUsage) => void;
  readonly onAnnounce: (text: string) => void;
  readonly onFinish: (abortedWithoutTerminal: boolean) => void;
}

async function runAskStream(target: StreamTarget): Promise<void> {
  const {
    unitRef,
    part,
    scope,
    askedText,
    overrideQuestion,
    api,
    controller,
    threadId,
    turnId,
    serverThread,
    isMounted,
    getQuestion,
    setQuestion,
    onBeforeSent,
    updateThread,
    updateTurn,
    onToday,
    onAnnounce,
    onFinish,
  } = target;

  const request: AskRequest = {
    ref: unitRef,
    thread: serverThread,
    part,
    scope,
    question: askedText,
  };

  let sentThreadId: string | null = null;
  let terminal = false;

  try {
    for await (const frame of api.ask(request, controller.signal)) {
      if (!isMounted() || controller.signal.aborted) break;
      switch (frame.type) {
        case "sent":
          sentThreadId = frame.thread;
          onBeforeSent();
          if (overrideQuestion === undefined && getQuestion() === askedText) {
            setQuestion("");
          }
          updateThread(threadId, (thread) => ({
            ...thread,
            scope: frame.scope,
            turns: thread.turns.map((turn) =>
              turn.id === turnId
                ? {
                    ...turn,
                    sent: {
                      hunks: frame.hunks,
                      listedOnly: frame.listedOnly,
                      chars: frame.chars,
                      model: frame.model,
                      effort: frame.effort,
                      scope: frame.scope,
                      turn: frame.turn,
                      ...(frame.host === undefined ? {} : { host: frame.host }),
                    },
                    model: frame.model,
                  }
                : turn,
            ),
          }));
          break;
        case "hint":
          updateTurn(threadId, turnId, (turn) => ({ ...turn, isHint: true }));
          break;
        case "text":
          updateTurn(threadId, turnId, (turn) => ({
            ...turn,
            parts: appendText(turn.parts, frame.text),
          }));
          break;
        case "cite":
          updateTurn(threadId, turnId, (turn) => ({
            ...turn,
            parts: [...turn.parts, { kind: "cite", cite: frame.cite }],
          }));
          break;
        case "bad_cite":
          updateTurn(threadId, turnId, (turn) => ({
            ...turn,
            parts: [...turn.parts, { kind: "bad_cite", raw: frame.raw }],
            badCites: turn.badCites + 1,
          }));
          break;
        case "removed":
          updateTurn(threadId, turnId, (turn) => ({
            ...turn,
            parts: [...turn.parts, { kind: "removed", reason: frame.reason }],
          }));
          break;
        case "done":
          terminal = true;
          onToday(frame.today);
          updateThread(threadId, (thread) => ({
            ...thread,
            serverThreadId:
              frame.end === "complete" && sentThreadId !== null ? sentThreadId : thread.serverThreadId,
            turns: thread.turns.map((turn) =>
              turn.id === turnId
                ? { ...turn, status: frame.end, model: frame.model, usage: frame.usage }
                : turn,
            ),
          }));
          onAnnounce(frame.end === "cut_off" ? "Answer reached the length limit." : "Answer complete.");
          break;
        case "error": {
          terminal = true;
          const refused = frame.code === "model_refused";
          if (frame.today) onToday(frame.today);
          if (getQuestion() === "") {
            setQuestion(askedText);
          }
          const nextError: ModelError = {
            code: frame.code,
            error: frame.error,
            ...(frame.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: frame.retryAfterSeconds }),
            ...(frame.problems === undefined ? {} : { problems: frame.problems }),
          };
          updateThread(threadId, (thread) => ({
            ...thread,
            serverThreadId: frame.code === "thread_ended" ? null : thread.serverThreadId,
            turns: thread.turns.map((turn) =>
              turn.id === turnId
                ? {
                    ...turn,
                    status: "error",
                    parts: refused ? [] : turn.parts,
                    badCites: refused ? 0 : turn.badCites,
                    isHint: refused ? false : turn.isHint,
                    usage: frame.usage,
                    error: nextError,
                  }
                : turn,
            ),
          }));
          onAnnounce(frame.error);
          break;
        }
      }
    }
  } finally {
    const abortedWithoutTerminal = controller.signal.aborted && !terminal;
    if (isMounted() && abortedWithoutTerminal) {
      updateTurn(threadId, turnId, (turn) => ({ ...turn, status: "stopped" }));
      onAnnounce("Stopped, not part of the thread.");
    }
    onFinish(abortedWithoutTerminal);
  }
}

export function useAsk({
  unitRef,
  part,
  path,
  lines,
  model,
  api,
  onSkipPending,
  onAnnounce,
}: UseAskOptions): UseAskState {
  const draftActions = useDraftActions();
  const [today, recordToday] = useSharedToday(model.today);
  const [question, setQuestionState] = useState("");
  const [scope, setScope] = useState<AskScope>("hunk");
  const [threads, setThreads] = useState<readonly AskThread[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [announcement, setAnnouncementState] = useState("");
  const [restoreFocusSeq, setRestoreFocusSeq] = useState(0);

  const questionRef = useRef(question);
  const threadsRef = useRef(threads);
  const streamingRef = useRef(streaming);
  const skippingRef = useRef(skipping);
  const controllerRef = useRef<AbortController | null>(null);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const consumedFocusRef = useRef(0);
  const consumedRestoreRef = useRef(0);
  const restoreSeqRef = useRef(0);
  const nextIdRef = useRef(1);
  const mountedRef = useRef(true);

  threadsRef.current = threads;
  streamingRef.current = streaming;
  skippingRef.current = skipping;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, []);

  const announce = useCallback(
    (text: string) => {
      setAnnouncementState(text);
      onAnnounce?.(text);
    },
    [onAnnounce],
  );

  const setQuestion = useCallback(
    (value: string) => {
      questionRef.current = value;
      setQuestionState(value);
      draftActions?.setWords(["ask", unitRef, hunkId(part)], value);
    },
    [draftActions, part, unitRef],
  );

  const registerField = useCallback((element: HTMLTextAreaElement | null) => {
    fieldRef.current = element;
  }, []);

  const consumeFocus = useCallback((seq: number) => {
    if (seq <= consumedFocusRef.current) return false;
    consumedFocusRef.current = seq;
    return true;
  }, []);

  const consumeRestoreFocus = useCallback((seq: number) => {
    if (seq <= consumedRestoreRef.current) return false;
    consumedRestoreRef.current = seq;
    return true;
  }, []);

  const updateThreads = useCallback((updater: (current: readonly AskThread[]) => readonly AskThread[]) => {
    setThreads((current) => {
      const next = updater(current);
      threadsRef.current = next;
      return next;
    });
  }, []);

  const updateThread = useCallback(
    (threadId: number, updater: (thread: AskThread) => AskThread) => {
      updateThreads((current) => current.map((thread) => (thread.id === threadId ? updater(thread) : thread)));
    },
    [updateThreads],
  );

  const updateTurn = useCallback(
    (threadId: number, turnId: number, updater: (turn: AskTurn) => AskTurn) => {
      updateThread(threadId, (thread) => ({
        ...thread,
        turns: thread.turns.map((turn) => (turn.id === turnId ? updater(turn) : turn)),
      }));
    },
    [updateThread],
  );

  const ask = useCallback(
    async (overrideQuestion?: string) => {
      const askedText = overrideQuestion ?? questionRef.current;
      if (streamingRef.current || skippingRef.current) return;
      if (askedText.trim() === "" || askedText.length > ASK_LIMITS.question) return;

      const continued = continuedThread(threadsRef.current, part, scope);
      const continueThread = continued !== null;
      const threadId = continued?.id ?? nextIdRef.current++;
      const serverThread = continued?.serverThreadId ?? null;
      const turnId = nextIdRef.current++;

      const initialTurn: AskTurn = {
        id: turnId,
        question: askedText,
        requestedScope: scope,
        status: "streaming",
        sent: null,
        isHint: false,
        parts: [],
        badCites: 0,
        model: null,
        usage: null,
        error: null,
      };

      if (continueThread) {
        updateThread(threadId, (thread) => ({
          ...thread,
          turns: [...thread.turns, initialTurn],
        }));
      } else {
        const nextThread: AskThread = {
          id: threadId,
          part,
          path,
          lines,
          requestedScope: scope,
          scope: null,
          serverThreadId: null,
          turns: [initialTurn],
        };
        updateThreads((current) => [...current, nextThread]);
      }

      const controller = new AbortController();
      controllerRef.current = controller;
      streamingRef.current = true;
      setStreaming(true);
      announce("Asking the model…");

      await runAskStream({
        unitRef,
        part,
        path,
        lines,
        scope,
        askedText,
        overrideQuestion,
        api,
        controller,
        threadId,
        turnId,
        serverThread,
        isMounted: () => mountedRef.current,
        getQuestion: () => questionRef.current,
        setQuestion,
        onBeforeSent: () => {
          if (fieldRef.current !== null && document.activeElement === fieldRef.current) {
            setRestoreFocusSeq(++restoreSeqRef.current);
          }
        },
        updateThread,
        updateTurn,
        onToday: recordToday,
        onAnnounce: announce,
        onFinish: () => {
          if (controllerRef.current === controller) {
            controllerRef.current = null;
          }
          if (mountedRef.current) {
            streamingRef.current = false;
            setStreaming(false);
          }
        },
      });
    },
    [announce, api, lines, part, path, recordToday, scope, setQuestion, unitRef, updateThread, updateThreads, updateTurn],
  );

  const stop = useCallback(() => {
    controllerRef.current?.abort();
  }, []);

  const skipPendingAndAskAgain = useCallback(
    async (questionText: string, agreed: string) => {
      if (!onSkipPending || streamingRef.current || skippingRef.current) return;
      skippingRef.current = true;
      setSkipping(true);
      let ok = true;
      try {
        const result = await onSkipPending(agreed);
        if (result === false) ok = false;
      } catch (error) {
        ok = false;
        if (mountedRef.current) {
          announce(error instanceof Error ? error.message : String(error));
        }
      } finally {
        skippingRef.current = false;
        if (mountedRef.current) setSkipping(false);
      }
      if (ok && mountedRef.current) {
        await ask(questionText);
      }
    },
    [announce, ask, onSkipPending],
  );

  return {
    question,
    setQuestion,
    scope,
    setScope,
    threads,
    streaming,
    skipping,
    today,
    continuesThread: continuedThread(threads, part, scope) !== null,
    announcement,
    ask,
    stop,
    skipPendingAndAskAgain,
    registerField,
    consumeFocus,
    restoreFocusSeq,
    consumeRestoreFocus,
  };
}

export interface UnitAskState extends UseAskState {
  readonly focusSeq: number;
}

export interface UnitAsks {
  readonly isOpen: (part: PartKey) => boolean;
  readonly hasAnswer: (part: PartKey) => boolean;
  readonly openAndFocus: (part: PartKey) => void;
  readonly setOpen: (part: PartKey, open: boolean) => void;
  readonly discardQuestion: (hunk: string) => void;
  readonly stateFor: (
    part: PartKey,
    path: string,
    lines: LineRange,
    onSkipPending?: SkipPending | undefined,
  ) => UnitAskState;
}

export interface UseUnitAsksOptions {
  readonly unitRef: string;
  readonly model: ModelView | undefined;
  readonly api: LiveApi | null;
  readonly onAnnounce: (text: string) => void;
}

interface LiveStore {
  readonly entries: ReadonlyMap<string, AskEntry>;
  readonly setOpen: (unitRef: string, part: PartKey, open: boolean) => void;
  readonly openAndFocus: (unitRef: string, part: PartKey) => void;
  readonly setQuestion: (unitRef: string, part: PartKey, value: string) => void;
  readonly discardQuestion: (unitRef: string, hunk: string) => void;
  readonly setScope: (unitRef: string, part: PartKey, scope: AskScope) => void;
  readonly registerField: (unitRef: string, part: PartKey, element: HTMLTextAreaElement | null) => void;
  readonly consumeFocus: (unitRef: string, part: PartKey, seq: number) => boolean;
  readonly consumeRestoreFocus: (unitRef: string, part: PartKey, seq: number) => boolean;
  readonly askFor: (
    unitRef: string,
    part: PartKey,
    path: string,
    lines: LineRange,
    api: LiveApi,
    onToday: (today: DayUsage) => void,
    fallbackAnnounce: (text: string) => void,
    overrideQuestion?: string,
  ) => Promise<void>;
  readonly stopFor: (unitRef: string, part: PartKey) => void;
  readonly skipPendingFor: (
    unitRef: string,
    part: PartKey,
    path: string,
    lines: LineRange,
    questionText: string,
    agreed: string,
    api: LiveApi | null,
    onToday: (today: DayUsage) => void,
    fallbackAnnounce: (text: string) => void,
    onSkipPending: SkipPending | undefined,
  ) => Promise<void>;
}

const LiveSessionContext = createContext<LiveStore | null>(null);

function useLiveStore(onAnnounce: ((text: string) => void) | null, active: boolean): LiveStore {
  const draftActions = useDraftActions();
  const [entries, setEntries] = useState<ReadonlyMap<string, AskEntry>>(new Map<string, AskEntry>());

  const entriesRef = useRef(entries);
  const controllersRef = useRef<Map<string, AbortController>>(new Map());
  const fieldsRef = useRef<Map<string, HTMLTextAreaElement | null>>(new Map());
  const consumedFocusRef = useRef<Map<string, number>>(new Map());
  const consumedRestoreRef = useRef<Map<string, number>>(new Map());
  const nextIdRef = useRef(1);
  const focusSeqRef = useRef(0);
  const restoreSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const announceRef = useRef(onAnnounce);
  const draftActionsRef = useRef(draftActions);

  announceRef.current = onAnnounce;
  draftActionsRef.current = draftActions;

  useEffect(() => {
    if (!active) return;
    mountedRef.current = true;
    const controllers = controllersRef.current;
    return () => {
      mountedRef.current = false;
      for (const controller of controllers.values()) {
        controller.abort();
      }
      controllers.clear();
    };
  }, [active]);

  const updateEntry = useCallback((key: string, updater: (entry: AskEntry) => AskEntry) => {
    const current = entriesRef.current.get(key) ?? EMPTY_ENTRY;
    const updated = updater(current);
    if (updated === current) return;
    const next = new Map(entriesRef.current);
    next.set(key, updated);
    entriesRef.current = next;
    setEntries(next);
  }, []);

  const setOpen = useCallback(
    (unitRef: string, part: PartKey, open: boolean) => {
      updateEntry(entryKey(unitRef, part), (entry) => (entry.open === open ? entry : { ...entry, open }));
    },
    [updateEntry],
  );

  const openAndFocus = useCallback(
    (unitRef: string, part: PartKey) => {
      const key = entryKey(unitRef, part);
      const seq = ++focusSeqRef.current;
      updateEntry(key, (entry) => ({ ...entry, open: true, focusSeq: seq }));
    },
    [updateEntry],
  );

  const setQuestion = useCallback(
    (unitRef: string, part: PartKey, value: string) => {
      const key = entryKey(unitRef, part);
      updateEntry(key, (entry) => (entry.question === value ? entry : { ...entry, question: value }));
      draftActionsRef.current?.setWords(["ask", unitRef, hunkId(part)], value);
    },
    [updateEntry],
  );

  const discardQuestion = useCallback(
    (unitRef: string, hunk: string) => {
      const key = entryKeyOf(unitRef, hunk);
      if (entriesRef.current.has(key)) updateEntry(key, (entry) => ({ ...entry, question: "" }));
      draftActionsRef.current?.setWords(["ask", unitRef, hunk], "");
    },
    [updateEntry],
  );

  const setScope = useCallback(
    (unitRef: string, part: PartKey, scope: AskScope) => {
      updateEntry(entryKey(unitRef, part), (entry) => (entry.scope === scope ? entry : { ...entry, scope }));
    },
    [updateEntry],
  );

  const registerField = useCallback((unitRef: string, part: PartKey, element: HTMLTextAreaElement | null) => {
    const key = entryKey(unitRef, part);
    if (element === null) fieldsRef.current.delete(key);
    else fieldsRef.current.set(key, element);
  }, []);

  const consumeFocus = useCallback((unitRef: string, part: PartKey, seq: number) => {
    const key = entryKey(unitRef, part);
    const seen = consumedFocusRef.current.get(key) ?? 0;
    if (seq <= seen) return false;
    consumedFocusRef.current.set(key, seq);
    return true;
  }, []);

  const consumeRestoreFocus = useCallback((unitRef: string, part: PartKey, seq: number) => {
    const key = entryKey(unitRef, part);
    const seen = consumedRestoreRef.current.get(key) ?? 0;
    if (seq <= seen) return false;
    consumedRestoreRef.current.set(key, seq);
    return true;
  }, []);

  const askFor = useCallback(
    async (
      unitRef: string,
      part: PartKey,
      path: string,
      lines: LineRange,
      api: LiveApi,
      onToday: (today: DayUsage) => void,
      fallbackAnnounce: (text: string) => void,
      overrideQuestion?: string,
    ) => {
      const key = entryKey(unitRef, part);
      const current = entriesRef.current.get(key) ?? EMPTY_ENTRY;
      const askedText = overrideQuestion ?? current.question;
      if (current.streaming || current.skipping) return;
      if (askedText.trim() === "" || askedText.length > ASK_LIMITS.question) return;

      const scope = current.scope;
      const continued = continuedThread(current.threads, part, scope);
      const continueThread = continued !== null;
      const threadId = continued?.id ?? nextIdRef.current++;
      const serverThread = continued?.serverThreadId ?? null;
      const turnId = nextIdRef.current++;

      const initialTurn: AskTurn = {
        id: turnId,
        question: askedText,
        requestedScope: scope,
        status: "streaming",
        sent: null,
        isHint: false,
        parts: [],
        badCites: 0,
        model: null,
        usage: null,
        error: null,
      };

      updateEntry(key, (entry) => ({
        ...entry,
        open: true,
        streaming: true,
        threads: continueThread
          ? entry.threads.map((thread) =>
              thread.id === threadId ? { ...thread, turns: [...thread.turns, initialTurn] } : thread,
            )
          : [
              ...entry.threads,
              {
                id: threadId,
                part,
                path,
                lines,
                requestedScope: scope,
                scope: null,
                serverThreadId: null,
                turns: [initialTurn],
              },
            ],
      }));

      const speak = (text: string) => {
        if (announceRef.current) announceRef.current(text);
        else fallbackAnnounce(text);
      };

      const controller = new AbortController();
      controllersRef.current.set(key, controller);
      speak("Asking the model…");

      const updateThread = (tid: number, updater: (thread: AskThread) => AskThread) => {
        updateEntry(key, (entry) => ({
          ...entry,
          threads: entry.threads.map((thread) => (thread.id === tid ? updater(thread) : thread)),
        }));
      };

      const updateTurn = (tid: number, turn: number, updater: (t: AskTurn) => AskTurn) => {
        updateThread(tid, (thread) => ({
          ...thread,
          turns: thread.turns.map((each) => (each.id === turn ? updater(each) : each)),
        }));
      };

      await runAskStream({
        unitRef,
        part,
        path,
        lines,
        scope,
        askedText,
        overrideQuestion,
        api,
        controller,
        threadId,
        turnId,
        serverThread,
        isMounted: () => mountedRef.current,
        getQuestion: () => (entriesRef.current.get(key) ?? EMPTY_ENTRY).question,
        setQuestion: (value) => setQuestion(unitRef, part, value),
        onBeforeSent: () => {
          const field = fieldsRef.current.get(key) ?? null;
          if (field !== null && document.activeElement === field) {
            const seq = ++restoreSeqRef.current;
            updateEntry(key, (entry) => ({ ...entry, restoreFocusSeq: seq }));
          }
        },
        updateThread,
        updateTurn,
        onToday,
        onAnnounce: speak,
        onFinish: () => {
          if (controllersRef.current.get(key) === controller) {
            controllersRef.current.delete(key);
          }
          if (mountedRef.current) {
            updateEntry(key, (entry) => ({ ...entry, streaming: false }));
          }
        },
      });
    },
    [setQuestion, updateEntry],
  );

  const stopFor = useCallback((unitRef: string, part: PartKey) => {
    controllersRef.current.get(entryKey(unitRef, part))?.abort();
  }, []);

  const skipPendingFor = useCallback(
    async (
      unitRef: string,
      part: PartKey,
      path: string,
      lines: LineRange,
      questionText: string,
      agreed: string,
      api: LiveApi | null,
      onToday: (today: DayUsage) => void,
      fallbackAnnounce: (text: string) => void,
      onSkipPending: SkipPending | undefined,
    ) => {
      const key = entryKey(unitRef, part);
      const current = entriesRef.current.get(key) ?? EMPTY_ENTRY;
      if (!onSkipPending || current.streaming || current.skipping) return;
      updateEntry(key, (entry) => ({ ...entry, skipping: true }));
      let ok = true;
      try {
        const result = await onSkipPending(agreed);
        if (result === false) ok = false;
      } catch (error) {
        ok = false;
        if (mountedRef.current) {
          const msg = error instanceof Error ? error.message : String(error);
          if (announceRef.current) announceRef.current(msg);
          else fallbackAnnounce(msg);
        }
      } finally {
        if (mountedRef.current) {
          updateEntry(key, (entry) => ({ ...entry, skipping: false }));
        }
      }
      if (ok && api && mountedRef.current) {
        await askFor(unitRef, part, path, lines, api, onToday, fallbackAnnounce, questionText);
      }
    },
    [askFor, updateEntry],
  );

  return useMemo(
    () => ({
      entries,
      setOpen,
      openAndFocus,
      setQuestion,
      discardQuestion,
      setScope,
      registerField,
      consumeFocus,
      consumeRestoreFocus,
      askFor,
      stopFor,
      skipPendingFor,
    }),
    [
      askFor,
      consumeFocus,
      consumeRestoreFocus,
      discardQuestion,
      entries,
      openAndFocus,
      registerField,
      setOpen,
      setQuestion,
      setScope,
      skipPendingFor,
      stopFor,
    ],
  );
}

export function LiveSessionProvider({
  onAnnounce,
  children,
}: {
  readonly onAnnounce: (text: string) => void;
  readonly children: ReactNode;
}) {
  const store = useLiveStore(onAnnounce, true);
  return createElement(LiveSessionContext, { value: store }, children);
}

export function useUnitAsks({ unitRef, model, api, onAnnounce }: UseUnitAsksOptions): UnitAsks {
  const sharedStore = useContext(LiveSessionContext);
  const localStore = useLiveStore(onAnnounce, sharedStore === null);
  const store = sharedStore ?? localStore;
  const [today, recordToday] = useSharedToday(model?.today);

  const isOpen = useCallback(
    (part: PartKey) => (store.entries.get(entryKey(unitRef, part)) ?? EMPTY_ENTRY).open,
    [store.entries, unitRef],
  );

  const hasAnswer = useCallback(
    (part: PartKey) => threadsHaveAnswer((store.entries.get(entryKey(unitRef, part)) ?? EMPTY_ENTRY).threads),
    [store.entries, unitRef],
  );

  const setOpen = useCallback(
    (part: PartKey, open: boolean) => {
      store.setOpen(unitRef, part, open);
    },
    [store, unitRef],
  );

  const openAndFocus = useCallback(
    (part: PartKey) => {
      store.openAndFocus(unitRef, part);
    },
    [store, unitRef],
  );

  const stateFor = useCallback(
    (
      part: PartKey,
      path: string,
      lines: LineRange,
      onSkipPending?: SkipPending | undefined,
    ): UnitAskState => {
      const entry = store.entries.get(entryKey(unitRef, part)) ?? EMPTY_ENTRY;
      return {
        question: entry.question,
        setQuestion: (value) => store.setQuestion(unitRef, part, value),
        scope: entry.scope,
        setScope: (scope) => store.setScope(unitRef, part, scope),
        threads: entry.threads,
        streaming: entry.streaming,
        skipping: entry.skipping,
        today,
        continuesThread: continuedThread(entry.threads, part, entry.scope) !== null,
        announcement: "",
        ask: (overrideQuestion) => {
          if (!api || !model) return Promise.resolve();
          return store.askFor(unitRef, part, path, lines, api, recordToday, onAnnounce, overrideQuestion);
        },
        stop: () => store.stopFor(unitRef, part),
        skipPendingAndAskAgain: (questionText, agreed) =>
          store.skipPendingFor(
            unitRef,
            part,
            path,
            lines,
            questionText,
            agreed,
            api,
            recordToday,
            onAnnounce,
            onSkipPending,
          ),
        focusSeq: entry.focusSeq,
        registerField: (element) => store.registerField(unitRef, part, element),
        consumeFocus: (seq) => store.consumeFocus(unitRef, part, seq),
        restoreFocusSeq: entry.restoreFocusSeq,
        consumeRestoreFocus: (seq) => store.consumeRestoreFocus(unitRef, part, seq),
      };
    },
    [api, model, onAnnounce, recordToday, store, today, unitRef],
  );

  const discardQuestion = useCallback(
    (hunk: string) => {
      store.discardQuestion(unitRef, hunk);
    },
    [store, unitRef],
  );

  return { isOpen, hasAnswer, openAndFocus, setOpen, discardQuestion, stateFor };
}
