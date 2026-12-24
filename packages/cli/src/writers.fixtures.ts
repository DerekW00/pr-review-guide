import type { Writer } from "./writer.js";

export const CLAUDE_PLAN: Writer = {
  choice: { provider: "claude", access: "plan", model: null },
  model: "claude-opus-5-6",
  askEffort: "low",
  guideEffort: "medium",
  goesTo: "Anthropic, through your Claude Code sign-in",
  paidBy: "your Claude Code sign-in",
};

export const CLAUDE_KEY: Writer = {
  ...CLAUDE_PLAN,
  choice: { provider: "claude", access: "key", model: null },
  goesTo: "Anthropic",
  paidBy: "the key in ANTHROPIC_API_KEY",
};
