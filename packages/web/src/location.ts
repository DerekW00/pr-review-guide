const TOKEN_KEY = "prg-token";

export const STUDY_HASH = "#study";

function fieldsOf(hash: string): URLSearchParams {
  return new URLSearchParams(hash.replace(/^#/, ""));
}

export function isStudy(hash: string): boolean {
  return fieldsOf(hash).has("study");
}

export function readHash(hash: string): { token: string | null; unit: string | null } {
  const fields = fieldsOf(hash);
  return { token: fields.get("token"), unit: fields.get("unit") };
}

export function unitHash(id: string): string {
  return `#unit=${encodeURIComponent(id)}`;
}

let fallbackToken: string | null = null;

export function takeToken(win: Window): string | null {
  const { token, unit } = readHash(win.location.hash);
  if (token === null) {
    try {
      return win.sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return fallbackToken;
    }
  }
  try {
    win.sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    fallbackToken = token;
  }
  const { pathname, search, hash } = win.location;
  const screen = isStudy(hash) ? STUDY_HASH : "";
  win.history.replaceState(null, "", `${pathname}${search}${unit === null ? screen : unitHash(unit)}`);
  return token;
}
