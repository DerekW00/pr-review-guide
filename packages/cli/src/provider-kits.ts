import { createAgyKit } from "./agy-kit.js";
import { createClaudeKit } from "./claude-kit.js";
import { createCodexKit } from "./codex-kit.js";
import type { Kits } from "./writer.js";

export function providerKits(configDir: string): Kits {
  return [createClaudeKit(configDir), createCodexKit(configDir), createAgyKit(configDir)];
}
