const TOKEN_KEY = "prg-token";

export function readHash(hash: string): { token: string | null; unit: string | null } {
  const fields = new URLSearchParams(hash.replace(/^#/, ""));
  return { token: fields.get("token"), unit: fields.get("unit") };
}

export function unitHash(id: string): string {
  return `#unit=${encodeURIComponent(id)}`;
}

export function takeToken(win: Window): string | null {
  const { token, unit } = readHash(win.location.hash);
  if (token === null) return win.sessionStorage.getItem(TOKEN_KEY);
  win.sessionStorage.setItem(TOKEN_KEY, token);
  const { pathname, search } = win.location;
  win.history.replaceState(null, "", `${pathname}${search}${unit === null ? "" : unitHash(unit)}`);
  return token;
}
