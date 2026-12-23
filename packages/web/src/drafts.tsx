import type { DayUsage } from "@prg/core";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { localDay, mergeUsage, type UsageOfDay } from "./day-usage.js";

export interface Draft {
  readonly words: string;
  readonly ticked: ReadonlySet<string>;
  readonly revealed: boolean;
}

export type DraftName = readonly (string | number)[];

type Change = (patch: Partial<Draft>) => void;

export interface DraftHandle {
  readonly key: string;
  readonly read: () => string;
  readonly clearIf: (words: string) => void;
}

interface StoredDraft {
  readonly name: DraftName;
  readonly draft: Draft;
}

interface Drafts {
  readonly held: ReadonlyMap<string, StoredDraft>;
  readonly read: (key: string) => string;
  readonly change: (key: string, name: DraftName, patch: Partial<Draft>) => void;
  readonly setWords: (name: DraftName, words: string) => void;
  readonly clearPrefix: (prefix: DraftName) => void;
}

interface UsageToday {
  readonly known: UsageOfDay | null;
  readonly record: (usage: DayUsage) => void;
}

const NO_USAGE: DayUsage = { tokens: 0, limit: 0 };
const EMPTY: Draft = { words: "", ticked: new Set<string>(), revealed: false };

const DraftsContext = createContext<Drafts | null>(null);
const ScopeContext = createContext<DraftName>([]);
const TodayContext = createContext<UsageToday | null>(null);

function isNonEmpty(draft: Draft): boolean {
  return draft.words.trim() !== "" || draft.ticked.size > 0;
}

function startsWith(name: DraftName, prefix: DraftName): boolean {
  return prefix.every((part, index) => name[index] === part);
}

function RootDraftsProvider({ children }: { children: ReactNode }) {
  const [held, setHeld] = useState<ReadonlyMap<string, StoredDraft>>(new Map<string, StoredDraft>());
  const heldRef = useRef(held);
  const usageToday = useUsageOfToday();

  const change = useCallback((key: string, name: DraftName, patch: Partial<Draft>) => {
    const next = new Map(heldRef.current);
    const merged: Draft = { ...EMPTY, ...next.get(key)?.draft, ...patch };
    if (merged.words === "" && merged.ticked.size === 0 && !merged.revealed) next.delete(key);
    else next.set(key, { name, draft: merged });
    heldRef.current = next;
    setHeld(next);
  }, []);

  const read = useCallback((key: string) => heldRef.current.get(key)?.draft.words ?? "", []);

  const setWords = useCallback(
    (name: DraftName, words: string) => {
      change(JSON.stringify(name), name, { words });
    },
    [change],
  );

  const clearPrefix = useCallback((prefix: DraftName) => {
    const next = new Map([...heldRef.current].filter(([, entry]) => !startsWith(entry.name, prefix)));
    if (next.size === heldRef.current.size) return;
    heldRef.current = next;
    setHeld(next);
  }, []);

  const hasDraft = useMemo(() => {
    for (const entry of held.values()) {
      if (isNonEmpty(entry.draft)) return true;
    }
    return false;
  }, [held]);

  useEffect(() => {
    if (!hasDraft) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasDraft]);

  const drafts = useMemo(
    () => ({ held, read, change, setWords, clearPrefix }),
    [held, read, change, setWords, clearPrefix],
  );
  return (
    <DraftsContext value={drafts}>
      <TodayContext value={usageToday}>{children}</TodayContext>
    </DraftsContext>
  );
}

export function DraftsProvider({ children }: { children: ReactNode }) {
  const parent = useContext(DraftsContext);
  if (parent) return <>{children}</>;
  return <RootDraftsProvider>{children}</RootDraftsProvider>;
}

export function DraftScope({ scope, children }: { readonly scope: DraftName; readonly children: ReactNode }) {
  const parent = useContext(ScopeContext);
  const full = useMemo(() => [...parent, ...scope], [parent, scope]);
  return <ScopeContext value={full}>{children}</ScopeContext>;
}

export function useDraft(...name: DraftName): [Draft, Change, DraftHandle] {
  const shared = useContext(DraftsContext);
  const scope = useContext(ScopeContext);
  const [own, setOwn] = useState(EMPTY);
  const ownRef = useRef(own);
  const fullName: DraftName = [...scope, ...name];
  const key = JSON.stringify(fullName);
  if (shared) {
    const change: Change = (patch) => shared.change(key, fullName, patch);
    return [shared.held.get(key)?.draft ?? EMPTY, change, handleOf(key, () => shared.read(key), change)];
  }
  const change: Change = (patch) => {
    ownRef.current = { ...ownRef.current, ...patch };
    setOwn(ownRef.current);
  };
  return [own, change, handleOf(key, () => ownRef.current.words, change)];
}

function handleOf(key: string, read: () => string, change: Change): DraftHandle {
  return {
    key,
    read,
    clearIf: (words) => {
      if (read() === words) change({ words: "" });
    },
  };
}

export interface HeldWords {
  readonly key: string;
  readonly name: DraftName;
  readonly words: string;
  readonly clear: () => void;
}

export function useHeldWords(unitRef: string): readonly HeldWords[] {
  const shared = useContext(DraftsContext);
  const scope = useContext(ScopeContext);
  if (!shared) return [];
  return [...shared.held].flatMap(([key, { name, draft }]): HeldWords[] => {
    if (draft.words.trim() === "") return [];
    const aboutModel = name[0] === "ask";
    if (!startsWith(name, aboutModel ? ["ask", unitRef] : scope)) return [];
    return [{ key, name: aboutModel ? name : name.slice(scope.length), words: draft.words, clear: () => shared.change(key, name, { words: "" }) }];
  });
}

export function useDraftActions(): Pick<Drafts, "setWords" | "clearPrefix"> | null {
  const shared = useContext(DraftsContext);
  return useMemo(
    () => (shared ? { setWords: shared.setWords, clearPrefix: shared.clearPrefix } : null),
    [shared],
  );
}

export function useClearDrafts(): (prefix: DraftName) => void {
  const shared = useContext(DraftsContext);
  return useCallback(
    (prefix: DraftName) => {
      shared?.clearPrefix(prefix);
    },
    [shared],
  );
}

export function useHasDraftText(prefix: DraftName = []): boolean {
  const shared = useContext(DraftsContext);
  if (!shared) return false;
  for (const entry of shared.held.values()) {
    if (entry.draft.words.trim() !== "" && startsWith(entry.name, prefix)) return true;
  }
  return false;
}

function useUsageOfToday(): UsageToday {
  const [known, setKnown] = useState<UsageOfDay | null>(null);
  const seenRef = useRef(new WeakSet<DayUsage>());
  const record = useCallback((usage: DayUsage) => {
    if (seenRef.current.has(usage)) return;
    seenRef.current.add(usage);
    setKnown((before) => mergeUsage(before, usage, localDay()));
  }, []);
  return useMemo(() => ({ known, record }), [known, record]);
}

export function useSharedToday(fromView: DayUsage | undefined): readonly [DayUsage, (usage: DayUsage) => void] {
  const shared = useContext(TodayContext);
  const own = useUsageOfToday();
  const { known, record } = shared ?? own;
  useLayoutEffect(() => {
    if (fromView) record(fromView);
  }, [fromView, record]);
  return [known?.usage ?? fromView ?? NO_USAGE, record];
}
