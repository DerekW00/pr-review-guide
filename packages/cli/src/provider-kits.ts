import type { Access } from "@prg/core";
import { createCliClient } from "./cli-client.js";
import { createModelClient, modelHost } from "./model-client.js";
import type { Destination, ProviderKit } from "./writer.js";

const NOT_CHECKED = "prg cannot check this writer yet. The writer of the settings file still works.";

async function claudeDestination(access: Access): Promise<Destination> {
  return access === "plan"
    ? { goesTo: "Anthropic, through your Claude Code sign-in", paidBy: "your Claude Code sign-in" }
    : { goesTo: (await modelHost()) ?? "Anthropic", paidBy: "your Claude API key or profile" };
}

function claudeKit(configDir: string): ProviderKit {
  return {
    provider: "claude",
    name: "Claude",
    keptTool: null,
    destination: claudeDestination,
    access: async (access) => ({ access, ...(await claudeDestination(access)), ready: false, why: NOT_CHECKED }),
    client(onUsage) {
      const clients = { plan: createCliClient(configDir, onUsage), key: createModelClient(configDir, onUsage) };
      return { call: (request, signal) => clients[request.source.writer.choice.access].call(request, signal) };
    },
  };
}

export function providerKits(configDir: string): readonly ProviderKit[] {
  return [claudeKit(configDir)];
}
