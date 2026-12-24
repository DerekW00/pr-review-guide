import { bodyPreview, bodyView } from "./body-view.js";
import { CONTEXT_LIMITS, type AboutView, type CommandState, type FolderView } from "./context.js";
import type { ChangedFile, PrInfo } from "./types.js";

interface Group {
  common: readonly string[];
  files: number;
  newFiles: number;
}

function sharedStart(a: readonly string[], b: readonly string[]): readonly string[] {
  const differs = a.findIndex((segment, index) => segment !== b[index]);
  return differs < 0 ? a : a.slice(0, differs);
}

export function foldersOf(files: readonly ChangedFile[]): { readonly folders: readonly FolderView[]; readonly more: number } {
  const added = new Map<string, boolean>();
  for (const { path, status } of files) added.set(path, added.get(path) === true || status === "added");
  const groups = new Map<string, Group>();
  for (const [path, isNew] of added) {
    const directories = path.split("/").slice(0, -1);
    const key = directories.slice(0, 2).join("/");
    const group = groups.get(key) ?? { common: directories, files: 0, newFiles: 0 };
    group.common = sharedStart(group.common, directories);
    group.files++;
    if (isNew) group.newFiles++;
    groups.set(key, group);
  }
  const all = [...groups.values()]
    .map(({ common, files, newFiles }): FolderView => ({ path: common.join("/"), files, newFiles }))
    .sort((a, b) => b.files - a.files || a.path.localeCompare(b.path));
  const folders = all.slice(0, CONTEXT_LIMITS.folders);
  return { folders, more: all.length - folders.length };
}

export function aboutOf(prs: readonly PrInfo[], command: CommandState): AboutView {
  const chars = prs.length === 1 ? CONTEXT_LIMITS.preview : CONTEXT_LIMITS.stackPreview;
  const { folders, more } = foldersOf(prs.flatMap((pr) => pr.files));
  return {
    descriptions: prs.map(({ ref, author, body }) => {
      const full = bodyView(body);
      return { pr: ref.number, author, preview: full === null ? null : bodyPreview(full, chars), full };
    }),
    folders,
    moreFolders: more,
    command,
  };
}
