import type { DayUsage } from "@prg/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export interface Draft {
  readonly words: string;
  readonly ticked: ReadonlySet<string>;
  readonly revealed: boolean;
}

export type DraftName = readonly (string | number)[];

type Change = (patch: Partial<Draft>) => void;

interface StoredDraft {
  readonly name: DraftName;
  readonly draft: Draft;
}

interface Drafts {
  readonly held: ReadonlyMap<string, StoredDraft>;
  readonly change: (key: string, name: DraftName, patch: Partial<Draft>) => void;
  readonly setWords: (name: DraftName, words: string) => void;
  readonly clearPrefix: (prefix: DraftName) => void;
}

interface TrackedToday {
  readonly fromProp: DayUsage;
  readonly current: DayUsage;
}

interface SharedToday {
  readonly tracked: TrackedToday | null;
  readonly record: (fromProp: DayUsage, next: DayUsage) => void;
}

const EMPTY: Draft = { words: "", ticked: new Set<string>(), revealed: false };

const DraftsContext = createContext<Drafts | null>(null);
const ScopeContext = createContext<DraftName>([]);
const TodayContext = createContext<SharedToday | null>(null);

function isNonEmpty(draft: Draft): boolean {
  return draft.words.trim() !== "" || draft.ticked.size > 0;
}

function startsWith(name: DraftName, prefix: DraftName): boolean {
  return prefix.every((part, index) => name[index] === part);
}

function sameDayUsage(a: DayUsage, b: DayUsage): boolean {
  return a.tokens === b.tokens && a.limit === b.limit;
}

function RootDraftsProvider({ children }: { children: ReactNode }) {
  const [held, setHeld] = useState<ReadonlyMap<string, StoredDraft>>(new Map<string, StoredDraft>());
  const [trackedToday, setTrackedToday] = useState<TrackedToday | null>(null);

  const change = useCallback((key: string, name: DraftName, patch: Partial<Draft>) => {
    setHeld((before) => {
      const next = new Map(before);
      const merged: Draft = { ...EMPTY, ...before.get(key)?.draft, ...patch };
      if (merged.words === "" && merged.ticked.size === 0 && !merged.revealed) next.delete(key);
      else next.set(key, { name, draft: merged });
      return next;
    });
  }, []);

  const setWords = useCallback(
    (name: DraftName, words: string) => {
      change(JSON.stringify(name), name, { words });
    },
    [change],
  );

  const clearPrefix = useCallback((prefix: DraftName) => {
    setHeld((before) => {
      let changed = false;
      const next = new Map(before);
      for (const [key, entry] of before.entries()) {
        if (startsWith(entry.name, prefix)) {
          next.delete(key);
          changed = true;
        }
      }
      return changed ? next : before;
    });
  }, []);

  const recordToday = useCallback((fromProp: DayUsage, next: DayUsage) => {
    setTrackedToday({ fromProp, current: next });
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

  const drafts = useMemo(() => ({ held, change, setWords, clearPrefix }), [held, change, setWords, clearPrefix]);
  const sharedToday = useMemo(() => ({ tracked: trackedToday, record: recordToday }), [trackedToday, recordToday]);
  return (
    <DraftsContext value={drafts}>
      <TodayContext value={sharedToday}>{children}</TodayContext>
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

export function useDraft(...name: DraftName): [Draft, Change] {
  const shared = useContext(DraftsContext);
  const scope = useContext(ScopeContext);
  const [own, setOwn] = useState(EMPTY);
  const fullName: DraftName = [...scope, ...name];
  const key = JSON.stringify(fullName);
  if (shared) {
    return [shared.held.get(key)?.draft ?? EMPTY, (patch) => shared.change(key, fullName, patch)];
  }
  return [own, (patch) => setOwn((before) => ({ ...before, ...patch }))];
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

export function useSharedToday(propToday: DayUsage): readonly [DayUsage, (next: DayUsage) => void] {
  const shared = useContext(TodayContext);
  const [local, setLocal] = useState<TrackedToday | null>(null);
  const tracked = shared ? shared.tracked : local;
  const today = tracked !== null && sameDayUsage(tracked.fromProp, propToday) ? tracked.current : propToday;
  const update = useCallback(
    (next: DayUsage) => {
      if (shared) shared.record(propToday, next);
      else setLocal({ fromProp: propToday, current: next });
    },
    [propToday, shared],
  );
  return [today, update];
}
