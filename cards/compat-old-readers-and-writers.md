---
id: compat-old-readers-and-writers
title: "Who uses this shape with code that this change does not update?"
glance: "Clients, other services, queued messages and stored rows keep the old shape."
version: 1
status: draft
wave: 2
license: CC-BY-4.0
apply: "A client built last month and a job queued yesterday both run after this deploy. What breaks?"
points:
  - id: a
    text: "Names the readers and writers that this change does not update, including stored data."
  - id: b
    text: "Says whether old code works with new data, and why."
  - id: c
    text: "Says whether new code works with old data, and why."
sources:
  - title: "Protocol Buffers: proto3 language guide, Updating A Message Type"
    url: "https://protobuf.dev/programming-guides/proto3/#updating"
  - title: "Protocol Buffers: ProtoJSON format, JSON wire safety"
    url: "https://protobuf.dev/programming-guides/json/"
  - title: "AIP-180: Backwards compatibility"
    url: "https://google.aip.dev/180"
---

## Problem and solution

A shape is the set of fields that code writes and other code reads. An API response, a queued message and a stored row each have one.

A team renames a field in a job message. They update the producer and the worker in one change. The tests pass. At deploy time, the queue still holds jobs with the old name. The new worker reads the new name and finds nothing. The jobs fail, or they run with an empty value.

One safe way is to change the shape in steps. First add the new field and keep the old one. Make readers accept both. Move the writers only after every reader is updated. Remove the old field only when no old reader or old data remains. The new field stays optional while old writers exist.

This worker accepts both names:

```ts
// Queued before the deploy: { "userId": "u1" }
type Job = { accountId?: string; userId?: string };

function accountOf(job: Job) {
  return job.accountId ?? job.userId;
}
```

The cost is time and extra code. You ship more than once, and someone must remember the last step.

The rules depend on the format. Protocol Buffers can ignore a new field in its binary format. Its JSON format can fail on a field that the reader does not know.

## Does not apply when

The shape is private to one deployable, and nothing stores or queues it.

## Check in this diff

- Is a field removed or renamed?
- Is a field newly required?
- Did the default value of a field change?
- Does anything outside this repository read or write this shape?
- Do old rows or old messages still hold the earlier form?
