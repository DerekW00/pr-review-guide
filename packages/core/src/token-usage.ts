import type { TokenUsage } from "./model.js";

export function tokenTotal({ input, cacheRead, cacheWrite, output }: TokenUsage): number {
  return input + cacheRead + cacheWrite + (output ?? 0);
}
