---
id: "errors-swallowed-failure"
title: "When this fails, who finds out?"
glance: "A catch that only logs or returns a default makes a failed action look like a success."
version: 1
status: "draft"
wave: 1
license: "CC-BY-4.0"
apply: "This call fails for every request for one hour. What does the user see, and what tells the team?"
points:
  - id: "caller-receives"
    text: "What the caller receives after the catch."
  - id: "differs-from-success"
    text: "Whether that result differs from a real success."
  - id: "signal"
    text: "The signal that reaches a person, or that there is none."
sources:
  - title: "Yuan et al., Simple Testing Can Prevent Most Critical Failures (OSDI 2014)"
    url: "https://www.usenix.org/conference/osdi14/technical-sessions/presentation/yuan"
  - title: "MDN: Promise.prototype.catch()"
    url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/catch"
  - title: "Google SRE book: Monitoring Distributed Systems"
    url: "https://sre.google/sre-book/monitoring-distributed-systems/"
---

## Problem and solution

A user changes their delivery address and sees "Saved". The database write failed. The code caught the error, wrote a log line, and continued. Nobody reads that log. The team finds out days later, when parcels arrive at the old address.

```ts
async function saveAddress(userId: string, address: Address) {
  try {
    await db.addresses.update(userId, address);
  } catch (error) {
    logger.warn("address save failed", error);
  }
  return { saved: true };
}
```

A catch is a decision. If it does not throw or return, the code after it runs. So decide what the caller must receive. You can let the error continue upward, or return a result that says "failed". If a fallback is correct, make it visible, for example with a metric that has an alert.

The cost is real. The caller now has more to handle. The user may see an error where the screen looked fine before. If alerts come too often, people may start to ignore them.

A 2014 study of five distributed data systems examined 48 failures that hit all or most users. In 35% of them, the error handling had one of three simple faults. One of these was a handler that was empty or only logged.

## Does not apply when

- The failure is expected and has a designed fallback. For example, a cache miss leads to a read from the database.

## Check in this diff

- What does the caller get after the catch? Follow the value to the user or to the next job.
- Which kinds of error land in this catch? An expected error and a programming bug may need different results.
- In a `.catch()` on a promise, a handler that returns a plain value turns the failure into a fulfilled promise with that value. A handler with an empty body fulfills it with `undefined`.
