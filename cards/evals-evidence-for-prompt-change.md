---
id: evals-evidence-for-prompt-change
title: "What shows that this prompt or tool-schema change did not make other cases worse?"
glance: "A prompt edit changes behavior on every input, and no compiler sees it."
version: 1
status: draft
wave: 2
license: CC-BY-4.0
apply: "This edit fixes the reported case. Name one kind of input that worked before and may fail now."
points:
  - id: a
    text: "A set of cases, and a comparison of results before and after the change."
  - id: b
    text: "The set includes earlier cases that worked, not only the reported failure."
  - id: c
    text: "Each case runs more than once where the output can differ between runs."
sources:
  - title: "Anthropic Engineering: Demystifying evals for AI agents"
    url: "https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents"
  - title: "OpenAI API docs: Evaluation best practices"
    url: "https://developers.openai.com/api/docs/guides/evaluation-best-practices"
  - title: "Ma, Yang, Kästner: (Why) Is My Prompt Getting Worse? Rethinking Regression Testing for Evolving LLM APIs"
    url: "https://arxiv.org/html/2311.11123v2"
  - title: "Claude API docs: Define tools"
    url: "https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools"
---

## Problem and solution

A support assistant answers some refund questions badly. An engineer adds one line to the prompt: "Always offer the refund steps." The reported question now gets a good answer. The engineer ships the change. Later, users who ask only about delivery dates also get refund steps. Nobody tried those questions again.

A prompt is input to a model. So are tool names, tool descriptions and input schemas. A small edit can change answers a lot, and a fix for one case can break another. Without a set of test cases, you may first learn this from users.

The decision is to keep a set of example inputs, each with a way to judge the result. Run the set before the change and after it. Do not compare only one total score, because it can hide cases that got worse. Look at each case, or at each group of similar cases. Include inputs where the new behavior must not happen. The same input can give different output, so one passing run is weak evidence.

The cost is real. Someone must write the cases, decide how to judge them and keep them current. Every run takes time and model calls.

```ts
for (const c of [reportedRefund, deliveryDate, cancelOrder]) {
  const before = await runTimes(oldPrompt, c.input, trials);
  const after = await runTimes(newPrompt, c.input, trials);
  report(c.name, passRate(before, c.check), passRate(after, c.check));
}
```

## Does not apply when

- The changed text never reaches a model. An example is a label that only a person reads in a command line tool.

## Check in this diff

- Which cases ran before and after the change? Is the result written where a reviewer can see it?
- Do the cases include inputs that already worked?
- If a tool name, description or schema changed, which callers or handlers still expect the old shape?
