---
id: timeout-on-outbound-call
title: How long may this call wait, and what happens then?
glance: A call with no time limit holds a connection for as long as the other side stays silent.
version: 1
status: draft
wave: 1
license: CC-BY-4.0
apply: The dependency accepts the connection and never answers. What is held, and for how long?
points:
  - id: a
    text: The limit and its place.
  - id: b
    text: It is below the limit of the caller.
  - id: c
    text: What is released or returned when it fires.
sources:
  - title: gRPC guide to deadlines
    url: https://grpc.io/docs/guides/deadlines/
---

## Problem and solution

Test card. A silent dependency keeps a request open until something ends it.

Set a limit where the call is made:

```ts
await fetch(url, { signal: AbortSignal.timeout(2000) });
```

## Does not apply when

- The call stays in the process.
- The deadline of the caller is already passed in.

## Check in this diff

Where the limit is set, and why a limit was raised or removed.
