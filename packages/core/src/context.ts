import type { ChangedFile, PrInfo } from "./types.js";

export const CONTEXT_LIMITS = {
  body: 20_000,
  preview: 600,
  stackPreview: 200,
  folders: 12,
  sections: 8,
  items: 12,
  title: 80,
  source: 80,
  asOf: 80,
  text: 600,
  links: 4,
  label: 60,
  url: 300,
  notes: 6,
  note: 300,
  detail: 300,
  stdout: 262_144,
  stderr: 4096,
} as const;

export type BodyBlock =
  | { readonly kind: "heading"; readonly text: string }
  | { readonly kind: "item"; readonly text: string; readonly depth: 0 | 1 | 2 }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "code"; readonly text: string };

export interface BodyView {
  readonly blocks: readonly BodyBlock[];
  readonly left: { readonly comments: number; readonly images: number; readonly html: number };
  readonly cut: boolean;
}

export interface FolderView {
  readonly path: string;
  readonly files: number;
  readonly newFiles: number;
}

export interface DescriptionView {
  readonly pr: number;
  readonly author: string | null;
  readonly preview: BodyView | null;
  readonly full: BodyView | null;
}

export type CommandState =
  | { readonly state: "none" }
  | { readonly state: "refused"; readonly reason: "two_entries" | "other_repository" }
  | { readonly state: "set"; readonly name: string; readonly key: string };

export interface AboutView {
  readonly descriptions: readonly DescriptionView[];
  readonly folders: readonly FolderView[];
  readonly moreFolders: number;
  readonly command: CommandState;
}

export interface ContextLink {
  readonly label: string;
  readonly url: string;
  readonly host: string;
}

export interface ContextItem {
  readonly text: string;
  readonly links: readonly ContextLink[];
}

export interface ContextSection {
  readonly title: string;
  readonly source: string;
  readonly asOf?: string;
  readonly items: readonly ContextItem[];
}

export type CommandAnswer =
  | {
      readonly state: "ok";
      readonly key: string;
      readonly sections: readonly ContextSection[];
      readonly notes: readonly string[];
    }
  | {
      readonly state: "failed";
      readonly key: string;
      readonly reason: "not_found" | "timeout" | "exit" | "too_large" | "bad_output";
      readonly detail: string;
    };

export interface ContextInput {
  readonly version: 1;
  readonly repository: string;
  readonly unit: string;
  readonly prs: readonly ContextInputPr[];
}

export interface ContextInputPr {
  readonly number: number;
  readonly url: string;
  readonly title: string;
  readonly body: string | null;
  readonly author: string | null;
  readonly headBranch: string;
  readonly baseBranch: string;
  readonly headSha: string;
  readonly files: readonly ContextInputFile[];
}

export type ContextInputFile = Pick<ChangedFile, "path" | "previousPath" | "status" | "additions" | "deletions">;

export type ReplyRead =
  | { readonly ok: true; readonly sections: readonly ContextSection[]; readonly notes: readonly string[] }
  | { readonly ok: false; readonly detail: string };

export function bodyView(body: string | null): BodyView | null {
  throw new Error("not built");
}

export function bodyPreview(view: BodyView, chars: number): BodyView {
  throw new Error("not built");
}

export function foldersOf(files: readonly ChangedFile[]): { readonly folders: readonly FolderView[]; readonly more: number } {
  throw new Error("not built");
}

export function aboutOf(prs: readonly PrInfo[], command: CommandState): AboutView {
  throw new Error("not built");
}

export function readReply(stdout: string): ReplyRead {
  throw new Error("not built");
}
