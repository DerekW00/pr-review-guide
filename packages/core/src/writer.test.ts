import { describe, expect, it } from "vitest";
import { GuideOrigin } from "./guide.js";
import { WriterChoice, WriterRequest } from "./writer.js";

const CHOICE = { provider: "codex", access: "plan", model: "model-a.1:high" } as const;

function accepted(value: unknown): boolean {
  return WriterChoice.safeParse(value).success;
}

describe("WriterChoice", () => {
  it("takes a provider, an access and a model", () => {
    expect(WriterChoice.parse(CHOICE)).toEqual(CHOICE);
  });

  it("needs a model for every provider but Claude", () => {
    expect(accepted({ ...CHOICE, provider: "claude", model: null })).toBe(true);
    expect(accepted({ ...CHOICE, model: null })).toBe(false);
    expect(accepted({ ...CHOICE, provider: "antigravity", model: null })).toBe(false);
  });

  it.each(["sk-canary", "--model", "", "a b", "a/b", "a\nb", "a".repeat(81)])("refuses the model %j", (model) => {
    expect(accepted({ ...CHOICE, model })).toBe(false);
  });

  it("refuses a field that could carry a key", () => {
    expect(accepted({ ...CHOICE, key: "canary" })).toBe(false);
    expect(WriterRequest.safeParse({ ref: "octo/widgets#1", choice: CHOICE, confirmed: true, key: "x" }).success).toBe(
      false,
    );
  });
});

describe("the origin of a stored guide", () => {
  const origin = { route: "cli", model: "model-a", at: "2026-12-23T10:00:00Z" } as const;

  it("names its writer, and an older guide without one still reads", () => {
    const named = { ...origin, provider: "codex", access: "plan" } as const;
    expect(GuideOrigin.parse(named)).toEqual(named);
    expect(GuideOrigin.parse(origin)).toEqual(origin);
  });
});
