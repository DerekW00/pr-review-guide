---
id: "retry-which-errors"
title: "Which failures may this code try again?"
glance: "A retry helps only when the failure can pass by itself. Otherwise it adds load and delay."
version: 1
status: "draft"
wave: 1
license: "CC-BY-4.0"
apply: "The dependency answers every call with 'invalid request'. How many calls does one user action cause?"
points:
  - id: "separates-failures"
    text: "The code separates failures that can pass from permanent ones."
  - id: "permanent-fails-at-once"
    text: "A permanent failure fails at once."
  - id: "bound"
    text: "There is a bound on attempts or on total time."
sources:
  - title: "RFC 9110: HTTP Semantics (status codes and idempotent methods)"
    url: "https://www.rfc-editor.org/rfc/rfc9110"
  - title: "RFC 6585: Additional HTTP Status Codes (429 Too Many Requests)"
    url: "https://www.rfc-editor.org/rfc/rfc6585#section-4"
  - title: "Stoica et al., If At First You Don't Succeed, Try, Try, Again...? (SOSP 2024)"
    url: "https://bastoica.github.io/files/papers/2024_sosp_wasabi.pdf"
  - title: "Google SRE book: Addressing Cascading Failures"
    url: "https://sre.google/sre-book/addressing-cascading-failures/"
---

## Problem and solution

A service checks each address with another service. The code retries every error. One day a form sends a field that the other service rejects. Each attempt gets the same rejection. The user waits through all of them, then sees an error. If three layers each make four attempts, one click can become 64 calls at the bottom.

So name the failures that may pass by themselves, and retry only those. In HTTP, 503 reports a temporary condition, and 429 reports too many requests. Both can tell the client how long to wait. A 400 reports a problem in the request, so sending it again unchanged is unlikely to help. Also limit the attempts or the total time.

```ts
const RETRYABLE = new Set([429, 503]);
async function lookup(url: string) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url);
    if (res.ok) return res.json();
    if (!RETRYABLE.has(res.status) || attempt === 3) {
      throw new Error(`lookup failed: ${res.status}`);
    }
    await sleep(attempt * 200);
  }
}
```

The cost: someone must keep this list correct. A temporary error that is not on the list fails on the first try. This short example does not retry network errors and ignores the wait time that the server sends.

## Does not apply when

- Another layer already retries this call. Then the choice of errors is made there, and a second retry multiplies the calls.
- The work is not safe to repeat. Answer that question first (see the card `idempotency-repeat-is-safe`).

## Check in this diff

- Which errors or status codes reach the retry? Look for a catch that retries everything.
- What ends the retry: a count, a deadline, or nothing?
- Does the client library already retry? Count the attempts across all layers.
- Can the request run twice? A method is idempotent when a repeat has the same intended effect as one request. `POST` is not. For such a method, HTTP advises against an automatic retry. The exception: the client knows that a repeat is safe, or that the first request was not applied.
