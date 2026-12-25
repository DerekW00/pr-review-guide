import { EFFORTS, PROVIDER_NAMES, type Access, type AccessView, type ModelChoice } from "@prg/core";
import { createCliClient, planProblem } from "./cli-client.js";
import { createModelClient, keyAccess, type KeyPayer } from "./model-client.js";
import type { Destination, ProviderKit } from "./writer.js";

const KEPT_MS = 60_000;
const PLAN_ALIASES = ["opus", "sonnet", "haiku"] as const;

const PLAN: Destination = {
  goesTo: "Anthropic, through your Claude Code sign-in",
  paidBy: "your Claude Code sign-in",
};

const PAID_BY: Readonly<Record<KeyPayer, string>> = {
  ANTHROPIC_API_KEY: "the key in ANTHROPIC_API_KEY",
  ANTHROPIC_AUTH_TOKEN: "the token in ANTHROPIC_AUTH_TOKEN",
  ANTHROPIC_FEDERATION_RULE_ID: "the rule in ANTHROPIC_FEDERATION_RULE_ID",
  profile: "your Anthropic profile",
};
const NO_PAYER = "a Claude API key or an Anthropic profile";
const NO_KEY =
  "prg found no Claude API key. Start prg with ANTHROPIC_API_KEY set, or run `ant auth login`. Do it on the machine where prg runs.";
const NOT_USABLE: Readonly<Record<KeyPayer, string>> = {
  ANTHROPIC_API_KEY: "prg cannot send the value of ANTHROPIC_API_KEY as a key. Set it again, then start prg again.",
  ANTHROPIC_AUTH_TOKEN: "prg cannot send the value of ANTHROPIC_AUTH_TOKEN. Set it again, then start prg again.",
  ANTHROPIC_FEDERATION_RULE_ID: "prg cannot sign in with ANTHROPIC_FEDERATION_RULE_ID. Check the variables of the federation.",
  profile: "The sign-in of your Anthropic profile is missing or has expired. Run `ant auth login` on the machine where prg runs.",
};

interface KeptCheck {
  readonly at: number;
  readonly problem: Promise<string | null>;
}

function choiceOf(id: string | null, label: string): ModelChoice {
  return { id, label, efforts: EFFORTS };
}

export function createClaudeKit(configDir: string, now: () => number = Date.now): ProviderKit {
  let kept: KeptCheck | null = null;

  function planCheck(again: boolean): Promise<string | null> {
    if (!again && kept !== null && now() - kept.at < KEPT_MS) return kept.problem;
    const check: KeptCheck = { at: now(), problem: planProblem() };
    kept = check;
    check.problem.catch(() => {
      if (kept === check) kept = null;
    });
    return check.problem;
  }

  async function keySide(): Promise<Destination & { readonly why: string | null }> {
    const { payer, host, problem, usable } = await keyAccess();
    const missing = payer === null ? NO_KEY : usable ? null : NOT_USABLE[payer];
    return {
      goesTo: host ?? "Anthropic",
      paidBy: payer === null ? NO_PAYER : PAID_BY[payer],
      why: problem ?? missing,
    };
  }

  async function destination(access: Access): Promise<Destination> {
    if (access === "plan") return PLAN;
    const { goesTo, paidBy } = await keySide();
    return { goesTo, paidBy };
  }

  return {
    provider: "claude",
    name: PROVIDER_NAMES.claude,
    keptTool: null,
    destination,
    async access(access, { again, settings }): Promise<AccessView> {
      const isPlan = access === "plan";
      const { why, ...goes } = isPlan ? { ...PLAN, why: await planCheck(again) } : await keySide();
      if (why !== null) return { access, ...goes, ready: false, why };
      const aliases = isPlan ? PLAN_ALIASES.map((alias) => choiceOf(alias, alias)) : [];
      return { access, ...goes, ready: true, models: [choiceOf(null, settings.model.id), ...aliases] };
    },
    client(onUsage) {
      const clients = { plan: createCliClient(configDir, onUsage), key: createModelClient(configDir, onUsage) };
      return {
        call(request, signal) {
          const { provider, access } = request.source.writer.choice;
          if (provider !== "claude") throw new Error("a writer of another provider");
          return clients[access].call(request, signal);
        },
      };
    },
  };
}
