import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export interface Draft {
  readonly words: string;
  readonly ticked: ReadonlySet<string>;
  readonly revealed: boolean;
}

export type DraftName = readonly (string | number)[];

type Change = (patch: Partial<Draft>) => void;

interface Drafts {
  readonly held: ReadonlyMap<string, Draft>;
  readonly change: (key: string, patch: Partial<Draft>) => void;
}

const EMPTY: Draft = { words: "", ticked: new Set<string>(), revealed: false };

const DraftsContext = createContext<Drafts | null>(null);

export function DraftsProvider({ children }: { children: ReactNode }) {
  const [held, setHeld] = useState<ReadonlyMap<string, Draft>>(new Map<string, Draft>());
  const change = useCallback((key: string, patch: Partial<Draft>) => {
    setHeld((before) => new Map(before).set(key, { ...EMPTY, ...before.get(key), ...patch }));
  }, []);
  const drafts = useMemo(() => ({ held, change }), [held, change]);
  return <DraftsContext value={drafts}>{children}</DraftsContext>;
}

export function useDraft(...name: DraftName): [Draft, Change] {
  const shared = useContext(DraftsContext);
  const [own, setOwn] = useState(EMPTY);
  const key = JSON.stringify(name);
  if (shared) return [shared.held.get(key) ?? EMPTY, (patch) => shared.change(key, patch)];
  return [own, (patch) => setOwn((before) => ({ ...before, ...patch }))];
}
