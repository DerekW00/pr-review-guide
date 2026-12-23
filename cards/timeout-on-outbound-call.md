---
id: "timeout-on-outbound-call"
title: "How long may this call wait, and what happens then?"
glance: "A call with no time limit holds a connection for as long as the other side stays silent."
version: 1
status: "draft"
wave: 1
license: "CC-BY-4.0"
apply: "The dependency accepts the connection and never answers. What is held, and for how long?"
points:
  - id: "a"
    text: "States the time limit and where it is set."
  - id: "b"
    text: "Shows that the limit is below the caller's limit."
  - id: "c"
    text: "Says what is released or returned when the limit is reached."
sources:
  - title: "gRPC docs: Deadlines"
    url: "https://grpc.io/docs/guides/deadlines/"
  - title: "gRPC docs: Core concepts"
    url: "https://grpc.io/docs/what-is-grpc/core-concepts/"
  - title: "Requests docs: Quickstart, Timeouts"
    url: "https://requests.readthedocs.io/en/latest/user/quickstart/#timeouts"
  - title: "MDN: AbortSignal.timeout()"
    url: "https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static"
---

## Problem and solution

A page calls a second service to get a shipping price. One day that service accepts connections but does not answer. Each request waits. Waiting requests keep their connections and memory. New requests arrive and wait too. Soon pages that never needed a shipping price are slow or fail.

Do not assume that the client has a safe limit. The gRPC deadline guide says that gRPC sets no deadline by default. The Python Requests library does not time out unless you set a value.

The decision has two parts. First, set a limit that is shorter than the time your own caller will wait. Second, choose the result when the limit is reached: an error, a saved value, or a page without that part.

```js
// Made-up example
try {
  const res = await fetch(priceUrl, { signal: AbortSignal.timeout(2000) });
  return await res.json();
} catch (err) {
  if (err.name !== "TimeoutError") throw err;
  return priceUnavailable();
}
```

The cost is that a short limit can stop a slow call that would have succeeded. Also, a timeout does not tell you that the other side did nothing. It may finish the work after you stop waiting. Check that a second attempt is safe before you add one.

## Does not apply when

- The call stays inside your process and does not wait on a network or another service.
- The caller's deadline is already passed into this call.

## Check in this diff

- The limit, and the place where it is set.
- What kind of limit it is. In Requests, `timeout` limits each silent wait for data from the server. It does not limit the whole download.
- Why a limit was raised or removed.
- What the code returns or releases when the limit is reached.
