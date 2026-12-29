const KEY = "prg-guide-stopped";
let fallbackStopped: readonly string[] = [];

export function readStopped(): readonly string[] {
  let text: string | null;
  try {
    text = window.sessionStorage.getItem(KEY);
  } catch {
    return fallbackStopped;
  }
  if (text === null) return [];
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value.filter((each) => typeof each === "string") : [];
  } catch {
    return [];
  }
}

export function keepStopped(run: string, stopped: boolean): void {
  const before = readStopped();
  if (before.includes(run) === stopped) return;
  const next = stopped ? [...before, run] : before.filter((each) => each !== run);
  try {
    if (next.length === 0) window.sessionStorage.removeItem(KEY);
    else window.sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    fallbackStopped = next;
  }
}
