---
id: rollout-how-to-stop
title: "How do we stop this without a deploy, and what runs when it is off?"
glance: "A change that reaches everyone at once can only be stopped by another release."
version: 1
status: draft
wave: 2
license: CC-BY-4.0
apply: "Ten minutes after release this path fails for every user. What is the fastest action that stops it?"
points:
  - id: a
    text: "Names the stop action and how long it takes."
  - id: b
    text: "Names the default of the switch and where it is set."
  - id: c
    text: "Says whether a test still runs the off path."
sources:
  - title: "OpenFeature specification: Flag Evaluation API"
    url: "https://openfeature.dev/specification/sections/flag-evaluation"
  - title: "Google, Site Reliability Engineering: Reliable Product Launches at Scale"
    url: "https://sre.google/sre-book/reliable-product-launches/"
  - title: "Pete Hodgson: Feature Toggles (aka Feature Flags)"
    url: "https://martinfowler.com/articles/feature-toggles.html"
---

## Problem and solution

A team replaces the code that builds an order summary. Every user gets the new code at the same moment. Some old orders lack a value that the new code expects, and the page fails for those users. The team has no switch. To stop the failure, they revert and release again. Users see the failure while the team builds and ships.

A feature flag is a switch that the running system reads. It chooses the old path or the new path. You can turn the new path off without a new release, if the flag value can change while the system runs.

```ts
const useNew = await flags.getBooleanValue("new-summary", false);
return useNew ? newSummary(order) : oldSummary(order);
```

Here `flags` is an OpenFeature client, and the second argument is the default. The client returns it when the evaluation fails. So choose a default that is safe in that case. Usually that is the old path.

The cost is two paths. You must test both. Delete a temporary flag and its unused path after the rollout, or flags collect. A flag does not undo what the new path already wrote or sent.

## Does not apply when

- No behavior changes.
- The change is a schema step. The card about old code on a new schema covers it.

## Check in this diff

- Is there a switch around the new path?
- What is its default, and where is it set?
- Can someone change it without a release?
- Does a test still run the path with the switch off?
