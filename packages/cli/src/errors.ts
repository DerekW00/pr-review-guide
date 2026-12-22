import { GhError } from "./gh.js";

export class UserError extends Error {
  override readonly name = "UserError";
}

export function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function ghFailure({ kind, message }: GhError): string {
  if (kind === "missing") return "gh is not installed or not on PATH";
  if (kind === "auth") return "gh is not logged in to GitHub. Run: gh auth login";
  const status = /HTTP \d{3}/.exec(message)?.[0];
  return status ? `gh request failed (${status})` : "gh request failed";
}

export function describeFailure(error: unknown): string | null {
  if (error instanceof GhError) return ghFailure(error);
  return error instanceof UserError ? error.message : null;
}
