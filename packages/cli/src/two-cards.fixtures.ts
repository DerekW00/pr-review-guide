import type { PrInfo } from "@prg/core";

export const SECOND_CARD = "timeout-on-outbound-call";

export function withSecondCard<Pr extends PrInfo>(pr: Pr): Pr {
  const { number } = pr.ref;
  const path = `src/limits/device-${number}.ts`;
  const patch = [
    "@@ -1,2 +1,3 @@",
    ` export const DEVICE_PAGE_${number} = 20;`,
    `+export const deviceCall${number} = { timeoutMs: ${number}00 };`,
    " ",
  ].join("\n");
  const file = { path, previousPath: null, status: "modified", patch, additions: 1, deletions: 0 } as const;
  return { ...pr, files: [...pr.files, file] };
}
